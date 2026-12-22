/* ------------------------------------------------------------------
 * Sound Pad — Audio Engine
 * The shared audio backbone: one AudioContext, a master bus, a shared
 * noise buffer, and a look-ahead step scheduler (the classic "two clocks"
 * pattern) that keeps timing tight regardless of UI jank.
 *
 * It is instrument-agnostic. It just calls `onStep(stepIndex, time)` for
 * every 16th-note, looping over `loopSteps`. The Player decides what that
 * step means (a step inside a part, or a position in the song).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Engine = class Engine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;

    // Transport
    this.bpm = 120;
    this.loopSteps = 32;           // 16th notes before the transport wraps
    this.isPlaying = false;
    this.currentStep = 0;          // next step to be scheduled
    this.nextNoteTime = 0;         // audio-clock time of that next step
    this.startTime = 0;            // audio-clock time of step 0 (for quantizing)

    // Scheduler tuning
    this.lookaheadMs = 25;         // how often the scheduler wakes up
    this.scheduleAheadSec = 0.1;   // how far ahead we schedule audio

    this._timer = null;
    this.groups = new Map();       // bus id → Channel (group buses; tracks route into them)
    this.onStep = null;            // (stepIndex, time) => info, set by app
    this.drawQueue = [];           // {step, time, info} pushed for UI playhead

    // Audio health (see _watch): the app shows a warning + "Restart audio".
    this.onProblem = null;         // (kind, message) => void, set by app
    this._watchTimer = null;
  }

  /** Must be called from a user gesture (browsers block audio otherwise). */
  async init() {
    // Setting up is async (worklet modules load first): every caller waits for the SAME setup,
    // so nothing plays into a master chain that isn't built yet.
    if (this._initing) return this._initing;
    if (this.ctx) {
      if (this.ctx.state !== "running") await this.ctx.resume().catch(() => {});
      return;
    }
    this._initing = (async () => {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      await Engine.loadWorklets(ctx);
      this.ctx = ctx;
      this._buildGraph();
      if (ctx.state === "suspended") await ctx.resume().catch(() => {});
      this._lastClock = { t: ctx.currentTime, at: performance.now() };
      this._watchTimer = setInterval(() => this._watch(), 500);
    })();
    try { await this._initing; } finally { this._initing = null; }
  }

  /**
   * Load the AudioWorklet modules (the look-ahead limiter) into a context.
   * Returns false where worklets aren't available (page opened as a file):
   * the master then falls back to a compressor-based limiter.
   */
  static async loadWorklets(ctx) {
    if (!ctx.audioWorklet || location.protocol === "file:") return (ctx._spWorklets = false);
    try {
      await ctx.audioWorklet.addModule("js/limiter-worklet.js");
      await ctx.audioWorklet.addModule("js/dynamics-worklet.js");
      await ctx.audioWorklet.addModule("js/reverb-worklet.js");
      return (ctx._spWorklets = true);
    } catch (err) {
      console.warn("[Sound Pad audio] limiter worklet unavailable, using the fallback:", err);
      return (ctx._spWorklets = false);
    }
  }

  /**
   * The master section (shared by live playback and the offline export):
   *
   *   master (sum of all channels + effect returns) → master fader
   *     → glue compressor (+ make-up) → loudness drive → look-ahead true-peak limiter (ceiling −1.2 dBTP)
   *     → soft clipper (safety only: the limiter already keeps peaks under it)
   *     → live: monitor volume (the transport's Volume slider) → speakers
   *     → offline: straight to the render (the monitor knob isn't part of the song)
   * The master meter taps the limiter's output; the loudness meter (LUFS) taps the final output.
   */
  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.masterFader = ctx.createGain();

    // Glue: a slow, gentle bus compressor that makes the tracks sit together (0 = off).
    this.glue = ctx.createDynamicsCompressor();
    this.glue.knee.value = 10;
    this.glue.attack.value = 0.03;
    this.glue.release.value = 0.25;
    this.glueMakeup = ctx.createGain();
    // Loudness: how hard the mix is pushed into the limiter.
    this.drive = ctx.createGain();
    // Headroom: every instrument peaks near 0 dBFS on its own, so the sum is trimmed before the
    // master chain — the limiter then only catches peaks unless you push Loudness on purpose.
    this.headroom = ctx.createGain();
    this.headroom.gain.value = Math.pow(10, Engine.HEADROOM_DB / 20);
    // Master-volume automation (song fades) — 1 unless a lane moves it.
    this.autoMaster = ctx.createGain();
    this.master.connect(this.headroom).connect(this.autoMaster).connect(this.masterFader)
      .connect(this.glue).connect(this.glueMakeup);
    // Multiband compressor (mix.multiband 0…1): lows / mids / highs (crossovers 200 Hz, 3 kHz,
    // Linkwitz–Riley) each get their own compressor — tames a boomy low end without ducking the
    // vocals or cymbals. At 0 the band path is switched out entirely (straight wire).
    // Butterworth sections (Web Audio's low / high-pass Q is in dB: −3.01 dB, not 0.707 — that peaked
    // +0.7 dB per filter and summed the bands to +7 dB bumps at 200 Hz and 3 kHz).
    const LR = (type, f) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = SoundPad.Mix.BUTTERWORTH_Q; return b; };
    this.mbDry = ctx.createGain();
    this.mbWet = ctx.createGain();
    this.mbOut = ctx.createGain();
    this.glueMakeup.connect(this.mbDry).connect(this.mbOut);
    this.mbBands = [
      { chain: [LR("lowpass", 200), LR("lowpass", 200)], attack: 0.03, release: 0.3 },
      { chain: [LR("highpass", 200), LR("highpass", 200), LR("lowpass", 3000), LR("lowpass", 3000)], attack: 0.01, release: 0.2 },
      { chain: [LR("highpass", 3000), LR("highpass", 3000)], attack: 0.003, release: 0.1 },
    ].map((b) => {
      const comp = ctx.createDynamicsCompressor();
      comp.knee.value = 6;
      comp.attack.value = b.attack;
      comp.release.value = b.release;
      const makeup = ctx.createGain();
      let node = this.glueMakeup;
      b.chain.forEach((f) => { node.connect(f); node = f; });
      node.connect(comp).connect(makeup).connect(this.mbWet);
      return { comp, makeup };
    });
    this.mbWet.connect(this.mbOut);
    this.mbOut.connect(this.drive);

    this.gainReduction = 1;            // limiter gain right now (1 = not limiting), for the meter
    this.truePeak = 0;                 // output true peak (linear) over the last ~50 ms
    this.truePeakMax = 0;              // highest output true peak since the last resetMeters() (▶)
    this._grHistory = [];              // limiter gain, ~20 readings a second
    if (ctx._spWorklets) {
      this.limiter = new AudioWorkletNode(ctx, "soundpad-limiter", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        channelCount: 2, channelCountMode: "explicit",
      });
      this.limiter.port.onmessage = (e) => {
        const d = e.data;
        this.gainReduction = d.gr;
        this.truePeak = d.tp;
        if (d.tp > this.truePeakMax) this.truePeakMax = d.tp;
        this._grHistory.push(d.gr);
        if (this._grHistory.length > 60) this._grHistory.shift();      // the last ~3 s
      };
    } else {
      // Fallback (no worklets): a fast, hard compressor — lets brief peaks through to the clipper.
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -3;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.25;
    }
    this.drive.connect(this.limiter);

    // The compressor alone lets fast peaks through (+2 dBFS measured with 4 tracks at 0 dB),
    // which hard-clips the sound card and the WAV. A soft clipper after it is transparent up
    // to about −2 dBFS and rounds anything hotter off smoothly, never past ≈ −0.2 dBFS.
    // (A WaveShaper only reads inputs in −1…1, so the signal is scaled down ×¼ going in and
    // the curve maps that back to real levels: it covers inputs up to ±4, i.e. +12 dBFS.)
    this.clipIn = ctx.createGain();
    this.clipIn.gain.value = 0.25;
    this.clipper = ctx.createWaveShaper();
    this.clipper.curve = Engine.softClipCurve();
    // No oversampling: its anti-alias filter rings past the ceiling (+0.3 dBFS measured with 4x).
    // The clipper only shapes brief peaks above −2 dBFS, so aliasing stays negligible.
    this.clipper.oversample = "none";
    if (ctx._spWorklets) {
      // The look-ahead limiter already holds every (true) peak under −1 dBTP: the clipper passes audio untouched.
      this.clipIn.gain.value = 1;
      this.clipper.curve = null;
    }
    this.limiter.connect(this.clipIn).connect(this.clipper);

    if (this.offline) {
      this.clipper.connect(ctx.destination);
    } else {
      this.monitor = ctx.createGain();
      this.monitor.gain.value = this._pendingVolume ?? 0.9;
      // A/B against a reference track (js/reference.js): the mix or the reference reaches the speakers.
      this.abMix = ctx.createGain();
      this.abRef = ctx.createGain();
      this.abRef.gain.value = 0;
      this.clipper.connect(this.abMix).connect(this.monitor);
      this.abRef.connect(this.monitor);
      this.monitor.connect(ctx.destination);
      // A tap on the output: the master meter, and the check that the signal is still valid (see _watch).
      this._tap = ctx.createAnalyser();
      this._tap.fftSize = 2048;
      this._tapBuf = new Float32Array(this._tap.fftSize);
      this.limiter.connect(this._tap);
      this.loudness = new SoundPad.LoudnessMeter(ctx, this.clipper);
    }

    this.buses = new SoundPad.FxBuses(this);
    this._buildNoiseBuffer();
    this.applyMix(true);
  }

  /** Output ceiling: linear below KNEE, then a tanh shoulder that never exceeds CEIL. Input pre-scaled ×¼. */
  static softClipCurve() {
    if (Engine._clipCurve) return Engine._clipCurve;
    const n = 8192, KNEE = 0.8, CEIL = 0.977, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = ((i / (n - 1)) * 2 - 1) * 4;                // back to real level (±4)
      const a = Math.abs(x);
      const y = a <= KNEE ? a : KNEE + (CEIL - KNEE) * Math.tanh((a - KNEE) / (CEIL - KNEE));
      c[i] = Math.sign(x) * y;
    }
    return (Engine._clipCurve = c);
  }

  /** An engine that renders into an OfflineAudioContext (WAV export): no clock, no monitor, no meters. */
  async initOffline(ctx, mix) {
    this.offline = true;
    this.ctx = ctx;
    this.mix = mix;
    await Engine.loadWorklets(ctx);
    this._buildGraph();
  }

  /** Use these mix settings (the project's `mix`) for the master fader + buses. */
  setMix(mix) {
    this.mix = mix;
    this.applyMix();
  }

  /** Push the current mix settings into the graph (after a mixer edit). */
  applyMix(immediate = false) {
    if (!this.ctx || !this.buses) return;
    const mix = { ...SoundPad.Project.MIX_DEFAULTS, ...(this.mix || {}) };
    const t = this.ctx.currentTime;
    const set = (param, v) => (immediate ? (param.value = v) : param.setTargetAtTime(v, t, 0.02));
    set(this.masterFader.gain, mix.master);
    // Glue 0…1: threshold 0 → −20 dB, ratio 1.5 → 4, make-up ≈ half the expected reduction.
    const g = Math.min(1, Math.max(0, mix.glue || 0));
    set(this.glue.threshold, -20 * g);
    set(this.glue.ratio, g > 0 ? 1.5 + 2.5 * g : 1);
    set(this.glueMakeup.gain, Math.pow(10, (5 * g) / 20));
    set(this.drive.gain, Math.pow(10, Math.min(12, Math.max(0, mix.loudness || 0)) / 20));
    // Multiband 0…1: thresholds 0 → −24 dB, ratio 1.5 → 4, make-up ≈ half the reduction.
    const mb = Math.min(1, Math.max(0, mix.multiband || 0));
    set(this.mbDry.gain, mb > 0 ? 0 : 1);
    set(this.mbWet.gain, mb > 0 ? 1 : 0);
    this.mbBands.forEach((b) => {
      set(b.comp.threshold, -24 * mb);
      set(b.comp.ratio, 1.5 + 2.5 * mb);
      set(b.makeup.gain, Math.pow(10, (5 * mb) / 20));
    });
    this.buses.apply(mix, this.bpm, immediate);
  }

  /** Start the "since ▶" readings over (true-peak max, limiting history). */
  resetMeters() {
    this.truePeakMax = 0;
    this._grHistory = [];
  }

  /**
   * How hard the limiter has been working over the last ~3 s while playing:
   * the AVERAGE gain reduction in dB (not the momentary peaks a transient causes).
   */
  limitingDb() {
    const h = this._grHistory || [];
    if (h.length < 10) return 0;
    const avg = h.reduce((a, g) => a - 20 * Math.log10(Math.max(1e-4, g)), 0) / h.length;
    return avg;
  }

  /** Master output level right now (linear peak), for the mixer's master meter. */
  masterPeak() {
    if (!this._tap) return 0;
    this._tap.getFloatTimeDomainData(this._tapBuf);
    let pk = 0;
    for (let i = 0; i < this._tapBuf.length; i++) pk = Math.max(pk, Math.abs(this._tapBuf[i]));
    return pk;
  }

  /**
   * Throw the audio context away and start a new one (the app then rebuilds
   * every track's instrument on it). The cure for a dead output: a stalled
   * audio device, or an invalid (NaN) signal stuck in the limiter.
   */
  async restart() {
    this.stop();
    clearInterval(this._watchTimer);
    this._watchTimer = null;
    this._reported = new Set();
    this._suspendedKey = null;
    const old = this.ctx;
    this.ctx = this.master = this.masterFader = this.limiter = this.clipIn = this.clipper = this.monitor = this._tap = this.buses = this.noiseBuffer = null;
    this.glue = this.glueMakeup = this.drive = this.loudness = this.headroom = this.autoMaster = null;
    if (old) await old.close().catch(() => {});
    await this.init();
  }

  /** Tell the app about a problem — once per `key` (e.g. once per failing track) until a restart. */
  _report(kind, message, key = kind + message) {
    this._reported = this._reported || new Set();
    if (this._reported.has(key)) return;
    this._reported.add(key);
    if (kind === "suspended") this._suspendedKey = key;
    console.error(`[Sound Pad audio] ${kind}: ${message}`);
    if (this.onProblem) this.onProblem(kind, message);
  }

  /**
   * Audio health check, twice a second:
   *  • context suspended/interrupted (device change, OS) → try to resume
   *  • clock not moving although "running" → the output device stalled
   *  • NaN/Infinity in the output → a bad signal latched the limiter (silence)
   */
  _watch() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === "closed") return;
    if (ctx.state !== "running") {
      ctx.resume().catch(() => {});
      if (this.isPlaying) this._report("suspended", `the browser paused audio output (state: ${ctx.state})`);
      return;
    }
    const now = performance.now();
    if (ctx.currentTime !== this._lastClock.t) this._lastClock = { t: ctx.currentTime, at: now };
    else if (now - this._lastClock.at > 1500 && !document.hidden) {
      this._report("stalled", "the audio device stopped responding");
      return;
    }
    this._tap.getFloatTimeDomainData(this._tapBuf);
    for (let i = 0; i < this._tapBuf.length; i += 8) {
      if (!Number.isFinite(this._tapBuf[i])) { this._report("invalid", "an invalid signal (NaN) reached the output"); return; }
    }
    if (this._suspendedKey) {             // resumed on its own: all clear
      this._reported.delete(this._suspendedKey);
      this._suspendedKey = null;
      if (this.onProblem) this.onProblem(null);
    }
  }

  /** Monitor volume (the transport slider): only what you hear, not part of the mix or the export. */
  setVolume(v) {
    this._pendingVolume = v;
    if (this.monitor) this.monitor.gain.value = v;
  }

  setBpm(bpm) {
    this.bpm = Math.min(240, Math.max(40, bpm | 0));
    this.applyMix();                 // the delay is tempo-synced
  }

  setLoopSteps(n) {
    this.loopSteps = Math.max(1, n | 0);
    this.currentStep %= this.loopSteps;
  }

  /** Seconds per 16th-note step at the base tempo. */
  secondsPerStep() {
    return (60 / this.bpm) / 4;
  }

  /** How long transport step `step` lasts: the player's tempo map if set, else the base tempo. */
  stepDuration(step) {
    return this.stepDur ? this.stepDur(step) : this.secondsPerStep();
  }

  /**
   * Run `fn` when the audio clock reaches `time`: a timer live; in an offline
   * render the rendering suspends at that moment (exact to 128 samples).
   */
  atTime(time, fn) {
    const ctx = this.ctx;
    if (!this.offline) {
      setTimeout(fn, Math.max(0, (time - ctx.currentTime) * 1000));
      return;
    }
    const q = Math.max(1, Math.round((time * ctx.sampleRate) / 128));     // render quantum index
    this._suspends = this._suspends || new Map();
    if (this._suspends.has(q)) { this._suspends.get(q).push(fn); return; }
    const list = [fn];
    this._suspends.set(q, list);
    ctx.suspend((q * 128) / ctx.sampleRate).then(() => {
      list.forEach((f) => { try { f(); } catch (err) { console.error(err); } });
      ctx.resume();
    }).catch(() => list.forEach((f) => f()));
  }

  start() {
    if (this.isPlaying) return;
    this.currentStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.06; // small lead-in
    this.startTime = this.nextNoteTime;
    this.isPlaying = true;
    this._timer = setInterval(() => this._scheduler(), this.lookaheadMs);
  }

  stop() {
    this.isPlaying = false;
    clearInterval(this._timer);
    this._timer = null;
    this.drawQueue.length = 0;
  }

  /** Look-ahead: schedule every step that falls inside the near future. */
  _scheduler() {
    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadSec) {
      // onStep may return position info for the UI (and may change loopSteps).
      // An error must never stop the clock: without this, the same step would
      // be retried (and fail) forever and the whole app would go silent.
      let info = null;
      try {
        info = this.onStep ? this.onStep(this.currentStep, this.nextNoteTime) : null;
      } catch (err) {
        this._report("error", err && err.message ? err.message : String(err));
      }
      this.drawQueue.push({ step: this.currentStep, time: this.nextNoteTime, info });
      this.nextNoteTime += this.stepDuration(this.currentStep);
      this.currentStep = (this.currentStep + 1) % this.loopSteps;
    }
  }

  /**
   * Snap a real-time moment (e.g. a live pad hit) to the nearest step index
   * within the loop. Used so recorded hits land cleanly on the grid.
   * Counts back from the next step the scheduler will play, so it stays
   * right even if the tempo or the loop length changed while playing.
   */
  quantizeToStep(atTime) {
    const back = Math.round((this.nextNoteTime - atTime) / this.secondsPerStep());
    let step = (this.currentStep - back) % this.loopSteps;
    if (step < 0) step += this.loopSteps;
    return step;
  }

  /** One second of white noise, reused by snare / hats / clap. */
  _buildNoiseBuffer() {
    const len = this.ctx.sampleRate; // 1s
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  /** Helper: a one-shot noise source node ready to connect/start. */
  noiseSource() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    return src;
  }
};

/** Trim on the summed mix before the master chain (see _buildGraph). */
// −9 dB: measured, a mix of drums + bass + chords + lead at 0 dB faders then lands near −14 LUFS
// (the streaming level) with the limiter only catching the odd peak; Loudness gets it louder on purpose.
SoundPad.Engine.HEADROOM_DB = -9;

// The per-track Channel (EQ, compressor, chorus, sidechain, fader, pan, sends)
// and the shared Reverb / Delay buses live in js/mix.js.
