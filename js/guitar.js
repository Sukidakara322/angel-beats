/* ------------------------------------------------------------------
 * Sound Pad — Electric guitar
 *
 * Two parts, like the real thing:
 *
 * 1. The STRING (per note) — a physical "plucked string" model
 *    (Karplus–Strong): a short burst of noise (the pick) circulates in a
 *    tuned delay loop with a gentle filter, so it rings at the note's
 *    pitch and decays like a string. On top of that:
 *      • pick position  — comb filter on the pluck (where you pick)
 *      • pickup position — comb filter on the output (neck = warm,
 *        bridge = bright/thin)
 *      • palm mute       — very short decay + darker loop filter
 *    Each note is computed once in JS (a few ms) and cached (3 slightly
 *    different takes per note, so repeated notes don't sound robotic).
 *
 * 2. The AMP (one per track, shared by all notes) — so chords distort
 *    together, like a real amp:
 *      input → clean/drive stage (switchable distortion) → bass/mid/
 *      treble → speaker cabinet → volume → track channel
 *
 * Chords are strummed: notes starting together are spread a few ms
 * apart (down / up / alternating), low strings first on a down-strum.
 * Playing the same pitch again cuts the previous one (same string).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

/** Sound controls for guitar tracks (rendered by ParamPanel). */
SoundPad.GUITAR_PARAMS = [
  { group: "Amp", id: "dist", label: "Distortion", type: "toggle" },
  { group: "Amp", id: "drive", label: "Drive", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Amp", id: "bass", label: "Bass", type: "range", min: -12, max: 12, step: 0.5, unit: "dB" },
  { group: "Amp", id: "mid", label: "Mid", type: "range", min: -12, max: 12, step: 0.5, unit: "dB" },
  { group: "Amp", id: "treble", label: "Treble", type: "range", min: -12, max: 12, step: 0.5, unit: "dB" },
  { group: "Amp", id: "level", label: "Volume", type: "range", min: 0, max: 1.5, step: 0.01, unit: "%" },
  // Options = "Built-in" + every impulse response in samples/ir/cab (filled in by SoundPad.refreshCabOptions).
  { group: "Amp", id: "cab", label: "Cabinet", type: "dropdown", options: [["builtin", "Built-in"]] },
  { group: "Guitar", id: "pickup", label: "Pickup", type: "select", options: [["neck", "Neck"], ["middle", "Middle"], ["bridge", "Bridge"]] },
  { group: "Guitar", id: "bright", label: "Pick attack", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Guitar", id: "sustain", label: "Sustain", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Playing", id: "mute", label: "Palm mute", type: "toggle" },
  { group: "Playing", id: "strum", label: "Strum speed", type: "range", min: 0, max: 40, step: 1, unit: "ms" },
  { group: "Playing", id: "strumDir", label: "Strum", type: "select", options: [["down", "Down"], ["up", "Up"], ["alt", "Alternate"]] },
];

SoundPad.GUITAR_DEFAULTS = {
  dist: false, drive: 0.3, bass: 0, mid: 0, treble: 0, level: 1, cab: "builtin",
  pickup: "middle", bright: 0.55, sustain: 0.6,
  mute: false, strum: 12, strumDir: "down",
};

SoundPad.GUITAR_PRESETS = [
  { id: "clean", name: "Clean Guitar", category: "Guitar",
    params: { dist: false, drive: 0.25, bass: 1, mid: 0, treble: 2, pickup: "middle", bright: 0.55, sustain: 0.6, strum: 12 } },
  { id: "funk", name: "Funk Guitar", category: "Guitar",
    params: { dist: false, drive: 0.15, bass: -2, mid: -1, treble: 5, pickup: "bridge", bright: 0.8, sustain: 0.3, strum: 8 } },
  { id: "jazz", name: "Jazz Guitar", category: "Guitar",
    params: { dist: false, drive: 0.1, bass: 3, mid: 1, treble: -5, pickup: "neck", bright: 0.3, sustain: 0.55, strum: 16 } },
  { id: "crunch", name: "Crunch Guitar", category: "Guitar",
    params: { dist: true, drive: 0.42, bass: 2, mid: 2, treble: 1, pickup: "bridge", bright: 0.6, sustain: 0.7, strum: 10 } },
  { id: "rock-lead", name: "Rock Lead", category: "Guitar",
    params: { dist: true, drive: 0.75, bass: 0, mid: 4, treble: 1, pickup: "neck", bright: 0.65, sustain: 0.95, strum: 0 } },
  { id: "metal", name: "Metal Rhythm", category: "Guitar",
    params: { dist: true, drive: 0.95, bass: 4, mid: -5, treble: 3, pickup: "bridge", bright: 0.75, sustain: 0.7, mute: true, strum: 6, level: 1.3 } },
  // More amps / styles (level measured against the ones above).
  { id: "grunge-gtr", name: "Grunge Rhythm", category: "Guitar",
    params: { level: 1.01, dist: true, drive: 0.6, bass: 3, mid: 3, treble: -1, pickup: "neck", bright: 0.55, sustain: 0.8, strum: 10 } },
  { id: "modern-metal", name: "Modern Metal", category: "Guitar",
    params: { dist: true, drive: 1, bass: 2, mid: -7, treble: 5, pickup: "bridge", bright: 0.85, sustain: 0.6, mute: true, strum: 4, level: 1.31 } },
  { id: "thrash", name: "Thrash Rhythm", category: "Guitar",
    params: { dist: true, drive: 0.9, bass: 1, mid: -3, treble: 4, pickup: "bridge", bright: 0.8, sustain: 0.6, mute: true, strum: 5, level: 1.26 } },
  { id: "doom", name: "Doom / Stoner", category: "Guitar",
    params: { level: 1.17, dist: true, drive: 0.95, bass: 6, mid: 1, treble: -4, pickup: "neck", bright: 0.45, sustain: 1, strum: 14 } },
  { id: "punk", name: "Punk Rhythm", category: "Guitar",
    params: { level: 0.94, dist: true, drive: 0.7, bass: 2, mid: 2, treble: 3, pickup: "bridge", bright: 0.7, sustain: 0.6, strum: 6 } },
  { id: "blues", name: "Blues Drive", category: "Guitar",
    params: { level: 1.02, dist: true, drive: 0.35, bass: 1, mid: 4, treble: 0, pickup: "neck", bright: 0.55, sustain: 0.85, strum: 12 } },
  { id: "solo-lead", name: "Solo Lead", category: "Guitar",
    params: { level: 0.93, dist: true, drive: 0.9, bass: -1, mid: 5, treble: 2, pickup: "neck", bright: 0.7, sustain: 1, strum: 0 } },
  { id: "country", name: "Country Twang", category: "Guitar",
    params: { level: 0.78, dist: false, drive: 0.2, bass: -2, mid: 1, treble: 6, pickup: "bridge", bright: 0.9, sustain: 0.45, strum: 8 } },
  { id: "indie-clean", name: "Indie Clean", category: "Guitar",
    params: { level: 0.87, dist: false, drive: 0.3, bass: 0, mid: 2, treble: 3, pickup: "middle", bright: 0.6, sustain: 0.7, strum: 14 } },
  { id: "bright-strum", name: "Bright Strum", category: "Guitar",
    params: { level: 1.11, dist: false, drive: 0.1, bass: 2, mid: -2, treble: 5, pickup: "neck", bright: 0.85, sustain: 0.55, strum: 18, strumDir: "alt" } },
];

/** Put the cabinet impulse responses found in samples/ir/cab into every amp's "Cabinet" control. */
SoundPad.refreshCabOptions = () => {
  const opts = [["builtin", "Built-in"], ...SoundPad.Samples.cabIRs().map((f) => [f, SoundPad.Samples.label(f)])];
  [SoundPad.GUITAR_PARAMS, SoundPad.BASS_GUITAR_PARAMS].forEach((schema) => {
    const cab = schema && schema.find((s) => s.id === "cab");
    if (cab) cab.options = opts;
  });
};

SoundPad.guitarPreset = (id) =>
  SoundPad.GUITAR_PRESETS.find((p) => p.id === id) || SoundPad.GUITAR_PRESETS[0];

/** Preset params + the track's own tweaks (+ defaults for anything missing). */
SoundPad.guitarParams = (presetId, overrides) => ({
  ...SoundPad.GUITAR_DEFAULTS,
  ...SoundPad.guitarPreset(presetId).params,
  ...(overrides || {}),
});

SoundPad.Guitar = class Guitar {
  constructor(engine, channel, presetId, overrides) {
    this.engine = engine;
    this.channel = channel || null;
    this.cache = new Map();        // note buffers (LRU)
    this.takes = 0;                // round-robin counter for note variations
    this.voices = new Map();       // midi → { src, gain } (same pitch cuts the previous note)
    this.curves = {};
    this.amp = null;               // amp nodes, built on first use
    this.altUp = false;            // alternate-strum state
    this.liveDur = 1.2;            // how long a note rings when played live from the keyboard
    this.cacheMax = 72;            // max cached note buffers
    this.presetId = presetId;
    this.overrides = overrides || {};
    this.p = this._params(presetId, this.overrides);
  }

  get ctx() { return this.engine.ctx; }

  /** Preset + tweaks → effective params (subclasses use their own presets). */
  _params(presetId, overrides) { return SoundPad.guitarParams(presetId, overrides); }

  /** The params that shape the STRING (everything else is the amp). */
  _stringOptions(p) {
    return { pickup: p.pickup, bright: p.bright, sustain: p.sustain, mute: p.mute };
  }

  setPreset(id) {
    this.presetId = id;
    this.overrides = {};
    this._paramsChanged();
  }

  /** The track's tweaks on top of its preset (live — works while playing). */
  setParams(overrides) {
    this.overrides = overrides || {};
    this._paramsChanged();
  }

  _paramsChanged() {
    this.p = this._params(this.presetId, this.overrides);
    if (this.amp) this._applyAmp();
  }

  // --- Playing ---------------------------------------------------------

  /** Instrument contract: one note. */
  trigger(midi, time, durSec, vel = SoundPad.DEFAULT_VEL, art = null) {
    this._pluck(midi, time, durSec, vel, art);
  }

  /** Several notes starting together → a strum. */
  triggerChord(notes, time) {
    const p = this.p;
    let dir = p.strumDir;
    if (dir === "alt") { dir = this.altUp ? "up" : "down"; this.altUp = !this.altUp; }
    const sorted = notes.slice().sort((a, b) => (dir === "up" ? b.key - a.key : a.key - b.key));
    const gap = p.strum / 1000;
    sorted.forEach((n, i) => {
      const jitter = gap ? (Math.random() - 0.5) * gap * 0.3 : 0;   // human timing
      const t = time + i * gap + Math.max(0, jitter);
      this._pluck(n.key, t, Math.max(0.05, n.dur - i * gap), n.vel * (1 - i * 0.03), n.art);
    });
  }

  /** One plucked note; `art` = its articulations (palm mute, bend, vibrato, slide — js/perform.js). */
  _pluck(midi, time, dur, vel, art = null) {
    const ctx = this.ctx;
    const buffer = this._noteBuffer(midi, vel, art && art.pm);

    // Same pitch again → the previous note on that "string" stops.
    const prev = this.voices.get(midi);
    if (prev) {
      prev.gain.gain.setTargetAtTime(0, time, 0.008);
      try { prev.src.stop(time + 0.06); } catch { /* already stopped */ }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = SoundPad.velToGain(vel);
    // Note off = the fretting hand lets go: a quick (not clicky) fade.
    const end = time + Math.max(0.04, dur);
    g.gain.setValueAtTime(g.gain.value, end);
    g.gain.setTargetAtTime(0, end, 0.03);
    src.connect(g).connect(this._ampIn());
    SoundPad.Perform.articulate(ctx, src, time, Math.max(0.04, dur), art);
    src.start(time);
    // (After a slide down the string plays slower, so its buffer lasts longer.)
    src.stop(art && art.path ? end + 0.25 : Math.min(time + buffer.duration, end + 0.25));
    const voice = { src, gain: g };
    this.voices.set(midi, voice);
    src.onended = () => { if (this.voices.get(midi) === voice) this.voices.delete(midi); };
  }

  // --- The string (Karplus–Strong) --------------------------------------

  /** Cached note buffer for the current string settings (3 takes per note); `pm` = palm-muted note. */
  _noteBuffer(midi, vel, pm = false) {
    const p = this.p;
    const take = this.takes++ % 3;
    const velBucket = Math.round(vel * 3);
    const sr = this.ctx.sampleRate;
    const opts = this._stringOptions(pm ? { ...p, mute: true } : p);
    const key = [midi, velBucket, take, sr, ...Object.values(opts)].join("|");
    let buf = this.cache.get(key);
    if (buf) {
      this.cache.delete(key);       // refresh LRU position
      this.cache.set(key, buf);
      return buf;
    }
    const data = SoundPad.Guitar.renderString({
      freq: SoundPad.midiToFreq(midi), sr, vel: velBucket / 3, ...opts,
    });
    buf = this.ctx.createBuffer(1, data.length, sr);
    buf.getChannelData(0).set(data);
    this.cache.set(key, buf);
    if (this.cache.size > this.cacheMax) this.cache.delete(this.cache.keys().next().value);
    return buf;
  }

  /**
   * Render one plucked note into a Float32Array.
   * Pure function (no audio context) — easy to test and reuse.
   */
  static renderString({
    freq, sr, vel = 0.8, pickup = "middle", bright = 0.55, sustain = 0.6, mute = false,
    pickPos = 0.13,     // where the string is picked (fraction of its length from the bridge)
    pickups = null,     // pickup positions (fractions); several = pickups mixed together
    res = null,         // pickup resonance [freq, Q]
    loopLp = 0,         // extra top-end damping inside the string (Hz; thick bass strings)
    ring = 1,           // ring-time multiplier
    maxLen = 7,         // longest note buffer (s)
    shape = "noise",    // "noise": a burst of noise (guitar) · "pluck": the string pulled into a
                        //   triangle at the pick point → strong fundamental (bass)
    grit = 0,           // "pluck": pick-scrape noise on top of the triangle
    soften = 0,         // "pluck": rounds the attack (Hz of a low-pass on the pluck; 0 = off)
  }) {
    const P = sr / freq;                                   // period in samples
    // Ring time (to -60 dB): longer for low strings, much shorter when palm-muted.
    const t60 = mute
      ? 0.2 + sustain * 0.35
      : (0.8 + sustain * 7) * Math.pow(110 / freq, 0.45) * ring;
    const len = Math.ceil(sr * (Math.min(maxLen, t60 * 0.85) + 0.05));
    const out = new Float32Array(len);

    // Loop filter: weighted 2-tap average. s → 1 = less damping (brighter ring).
    const s = mute ? 0.5 : 0.5 + 0.42 * (0.35 + 0.65 * bright) * (0.6 + 0.4 * sustain);
    // Optional one-pole low-pass inside the loop: palm mute (thuddy, short) or a
    // thick string whose highs die quickly. Its delay is compensated so it stays in tune.
    const mc = mute ? 0.35 : loopLp ? 1 - Math.exp((-2 * Math.PI * loopLp) / sr) : 0;
    let lpDelay = 0;
    if (mc) {
      const w = (2 * Math.PI * freq) / sr, a = 1 - mc;
      lpDelay = Math.atan2(a * Math.sin(w), 1 - a * Math.cos(w)) / w;
    }
    const D = P - (1 - s) - lpDelay;                       // compensate the filters' delay → in tune
    const g = Math.pow(0.001, 1 / (t60 * freq));           // per-period loss for the chosen ring time

    // Excitation: one period of noise, darker for soft picking / low brightness,
    // then a comb at the pick position (picking near the bridge = brighter).
    const n = Math.max(2, Math.round(P));
    const exc = new Float32Array(n);
    const c = Math.min(0.97, 0.15 + 0.8 * bright * (0.55 + 0.45 * vel)) * (mute ? 0.55 : 1);
    if (shape === "pluck") {
      // Triangle with its apex at the pick point: harmonics fall off like a real pluck
      // (the pick-position notches are built in). Mean removed so no DC circulates.
      const apex = Math.min(n - 1, Math.max(1, Math.round(n * pickPos)));
      let mean = 0;
      for (let i = 0; i < n; i++) { exc[i] = i < apex ? i / apex : (n - i) / (n - apex); mean += exc[i]; }
      mean /= n;
      const cs = soften ? 1 - Math.exp((-2 * Math.PI * soften) / sr) : 1;
      let nz = 0, lp = 0;
      for (let i = 0; i < n; i++) {
        nz += c * ((Math.random() * 2 - 1) - nz);
        lp += cs * (exc[i] - mean + grit * nz - lp);
        exc[i] = lp;
      }
    } else {
      let lp = 0;
      for (let i = 0; i < n; i++) {
        lp += c * ((Math.random() * 2 - 1) - lp);
        exc[i] = lp;
      }
      const pick = Math.max(1, Math.round(P * pickPos));
      for (let i = n - 1; i >= pick; i--) exc[i] -= exc[i - pick];
    }

    // The string loop (fractional delay with linear interpolation → accurate tuning).
    const read = (t) => {
      if (t < 0) return 0;
      const i0 = Math.floor(t), f = t - i0;
      return out[i0] * (1 - f) + (i0 + 1 < len ? out[i0 + 1] : 0) * f;
    };
    let mlp = 0;
    for (let i = 0; i < len; i++) {
      let fb = g * (s * read(i - D) + (1 - s) * read(i - D - 1));
      if (mc) { mlp += mc * (fb - mlp); fb = mlp; }
      out[i] = (i < n ? exc[i] : 0) + fb;
    }

    // Pickup position: comb on the output (which harmonics the pickup "sees");
    // several pickups = their outputs mixed (e.g. both pickups on a bass).
    const pos = pickups || [{ neck: 0.27, middle: 0.17, bridge: 0.09 }[pickup] || 0.17];
    const ks = pos.map((x) => Math.max(1, Math.round(P * x)));
    if (ks.length === 1) {
      const k = ks[0];
      for (let i = len - 1; i >= k; i--) out[i] -= out[i - k];
      for (let i = k - 1; i >= 0; i--) out[i] = 0.5 * out[i];
    } else {
      const src = out.slice();
      for (let i = 0; i < len; i++) {
        let acc = 0;
        for (const k of ks) acc += i >= k ? src[i] - src[i - k] : 0.5 * src[i];
        out[i] = acc / ks.length;
      }
    }

    // …and the pickup's own electrical resonance: a resonant low-pass that sits
    // low for the neck pickup (warm) and high for the bridge pickup (bright).
    const r = res || { neck: [2300, 1.1], middle: [3400, 1.3], bridge: [5200, 1.6] }[pickup] || [3400, 1.3];
    SoundPad.Guitar._lowpass(out, sr, r[0], r[1]);

    // Normalise: same loudness across the neck (RMS of the first ~60 ms).
    const win = Math.min(len, Math.round(sr * 0.06));
    let sum = 0;
    for (let i = 0; i < win; i++) sum += out[i] * out[i];
    const rms = Math.sqrt(sum / win) || 1;
    const norm = 0.22 / rms;
    for (let i = 0; i < len; i++) out[i] *= norm;
    // Tiny fade-out at the very end so the buffer never stops with a click.
    const fade = Math.min(len, Math.round(sr * 0.02));
    for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
    return out;
  }

  /** In-place 2-pole resonant low-pass (RBJ biquad) over a Float32Array. */
  static _lowpass(x, sr, freq, q) {
    const w = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
    const alpha = Math.sin(w) / (2 * q), cos = Math.cos(w);
    const a0 = 1 + alpha;
    const b0 = (1 - cos) / 2 / a0, b1 = (1 - cos) / a0, b2 = b0;
    const a1 = (-2 * cos) / a0, a2 = (1 - alpha) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = y;
      x[i] = y;
    }
  }

  // --- The amp ----------------------------------------------------------

  _ampIn() {
    if (!this.amp) this._buildAmp();
    return this.amp.input;
  }

  _buildAmp() {
    const ctx = this.ctx;
    const dest = this.channel ? this.channel.input : this.engine.master;
    const biquad = (type, freq, q = 0.7, gain = 0) => {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = gain;
      return f;
    };
    const a = {};
    a.input = ctx.createGain();

    // Clean channel: a touch of warmth that breaks up a little when pushed.
    a.cleanShaper = ctx.createWaveShaper();
    a.cleanShaper.oversample = "2x";
    a.cleanMix = ctx.createGain();

    // Drive channel: tighten lows → mid hump (like a TS pedal) → hard clip → tame fizz.
    a.tight = biquad("highpass", 110, 0.7);
    a.hump = biquad("peaking", 720, 0.9, 5);
    a.distShaper = ctx.createWaveShaper();
    a.distShaper.oversample = "4x";
    a.fizz = biquad("lowpass", 6500, 0.6);
    a.distMix = ctx.createGain();

    // Tone stack.
    a.bass = biquad("lowshelf", 120);
    a.mid = biquad("peaking", 800, 0.8);
    a.treble = biquad("highshelf", 3000);

    // Speaker cabinet (4x12-ish): low cut, a little thump and presence, steep top roll-off.
    a.cabHp = biquad("highpass", 75, 0.7);
    a.cabThump = biquad("peaking", 110, 1, 2.5);
    a.cabPresence = biquad("peaking", 2400, 1.2, 3);
    a.cabLp1 = biquad("lowpass", 5000, 0.9);
    a.cabLp2 = biquad("lowpass", 6500, 0.5);

    a.level = ctx.createGain();

    a.input.connect(a.cleanShaper).connect(a.cleanMix).connect(a.bass);
    a.input.connect(a.tight).connect(a.hump).connect(a.distShaper).connect(a.fizz).connect(a.distMix).connect(a.bass);
    a.bass.connect(a.mid).connect(a.treble);
    a.cabHp.connect(a.cabThump).connect(a.cabPresence).connect(a.cabLp1).connect(a.cabLp2);
    this._wireCab(a, a.treble, a.cabHp, a.cabLp2);
    a.level.connect(dest);

    this.amp = a;
    this._applyAmp(true);
  }

  /**
   * The speaker cabinet: the built-in filter model (first … last) or a real
   * impulse response (a recording of a cabinet + mic) through a convolver.
   * Both are wired; the "Cabinet" control crossfades between them.
   */
  _wireCab(a, from, first, last) {
    const ctx = this.ctx;
    a.cabBuiltin = ctx.createGain();
    a.cabConv = ctx.createConvolver();
    a.cabIr = ctx.createGain();
    a.cabIr.gain.value = 0;
    a.cabPath = null;
    from.connect(first);
    last.connect(a.cabBuiltin).connect(a.level);
    from.connect(a.cabConv).connect(a.cabIr).connect(a.level);
  }

  /** The chosen impulse response's path, or null for the built-in cabinet. */
  _cabPath() {
    const c = this.p.cab;
    return c && c !== "builtin" ? c : null;
  }

  _applyCab(set) {
    const a = this.amp, path = this._cabPath(), rate = this.ctx.sampleRate;
    const buf = path ? SoundPad.Samples.get(path, rate) : null;        // a convolver needs the context's rate
    if (path && !buf) {
      // Not decoded yet: keep the built-in cabinet until it is, then switch.
      SoundPad.Samples.load(path, rate).then(() => { if (this.amp && this._cabPath() === path) this._applyAmp(); }).catch(() => {});
    }
    if (buf && a.cabPath !== path) {
      a.cabConv.normalize = false;           // levelled by _irTrim instead (must be set before the buffer)
      a.cabConv.buffer = buf;
      a.cabPath = path;
      a.cabTrim = this._irTrim(buf, path);
    }
    set(a.cabBuiltin.gain, buf ? 0 : 1);
    set(a.cabIr.gain, buf ? a.cabTrim : 0);
  }

  /**
   * Gain that gives an impulse response the same average level as the built-in
   * cabinet across the guitar's band (100 Hz – 5 kHz, log-spaced), so switching
   * cabinets changes the tone, not the volume. IR files come at any level.
   */
  _irTrim(buf, path) {
    const cache = (SoundPad.Guitar._irTrims = SoundPad.Guitar._irTrims || new Map());
    const key = `${this.constructor.name}|${buf.sampleRate}|${path}`;
    if (cache.has(key)) return cache.get(key);
    const a = this.amp, N = 48;
    const freqs = new Float32Array(N);
    for (let i = 0; i < N; i++) freqs[i] = 100 * Math.pow(50, i / (N - 1));
    // Built-in cabinet: product of its filters' responses.
    const mag = new Float32Array(N).fill(1), m = new Float32Array(N), ph = new Float32Array(N);
    [a.cabHp, a.cabThump, a.cabPresence, a.cabLp1, a.cabLp2].filter(Boolean).forEach((f) => {
      f.getFrequencyResponse(freqs, m, ph);
      for (let i = 0; i < N; i++) mag[i] *= m[i];
    });
    // The IR: a direct DFT at the same frequencies (first 0.5 s is plenty for a cabinet).
    const h = buf.getChannelData(0), len = Math.min(h.length, Math.round(buf.sampleRate * 0.5));
    let pb = 0, pi = 0;
    for (let i = 0; i < N; i++) {
      const w = (2 * Math.PI * freqs[i]) / buf.sampleRate;
      let re = 0, im = 0;
      for (let n = 0; n < len; n++) { re += h[n] * Math.cos(w * n); im -= h[n] * Math.sin(w * n); }
      pi += re * re + im * im;
      pb += mag[i] * mag[i];
    }
    const trim = pi > 0 ? Math.min(100, Math.sqrt(pb / pi)) : 1;
    cache.set(key, trim);
    return trim;
  }

  /** The WAV export waits for the cabinet impulse response to be decoded. */
  async ready() {
    const path = this._cabPath();
    if (path && this.ctx) await SoundPad.Samples.load(path, this.ctx.sampleRate).catch(() => {});
  }

  /** Soft-clip curve with a little asymmetry (even harmonics, like a tube). */
  _curve(drive, bias) {
    const key = `${drive.toFixed(1)}|${bias}`;
    if (!this.curves[key]) {
      const n = 4096, c = new Float32Array(n);
      const off = Math.tanh(bias);
      let max = 0;
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        c[i] = Math.tanh(drive * x + bias) - off;
        max = Math.max(max, Math.abs(c[i]));
      }
      for (let i = 0; i < n; i++) c[i] /= max;
      this.curves[key] = c;
    }
    return this.curves[key];
  }

  _applyAmp(immediate = false) {
    const a = this.amp, p = this.p;
    const t = this.ctx.currentTime;
    const set = (param, v) => (immediate ? (param.value = v) : param.setTargetAtTime(v, t, 0.02));

    // Distortion switch = crossfade between the two channels.
    set(a.cleanMix.gain, p.dist ? 0 : 1);
    set(a.distMix.gain, p.dist ? 0.44 : 0);           // ≈ same loudness as clean, so the switch doesn't jump
    a.cleanShaper.curve = this._curve(1 + p.drive * 2.5, 0.05);
    a.distShaper.curve = this._curve(4 + p.drive * p.drive * 140, 0.2);
    set(a.tight.frequency, p.mute ? 170 : 110);          // palm mute = tighter low end

    set(a.bass.gain, p.bass);
    set(a.mid.gain, p.mid);
    set(a.treble.gain, p.treble);
    set(a.cabLp1.frequency, p.dist ? 5000 : 6800);        // clean amps sound a bit more open

    // Output trim −4 dB: measured on a standard phrase, the guitars were 5–6 dB louder than the
    // synths / drums at the same fader — now a mix at 0 dB faders starts out balanced.
    set(a.level.gain, p.level * (p.dist ? 1 : 1.1) * 0.63);
    this._applyCab(set);
  }
};

SoundPad.Instruments.register("guitar", {
  label: "Guitar",
  editor: "PianoRollView",
  presets: SoundPad.GUITAR_PRESETS,
  defaultPreset: "clean",
  params: SoundPad.GUITAR_PARAMS,
  effectiveParams: (track) => SoundPad.guitarParams(track.preset, track.params),
  doubleable: true,
  create: (engine, channel, preset, overrides) => new SoundPad.Guitar(engine, channel, preset, overrides),
  // Guitar range (A1 for drop tunings … F#6); keyboard starts at the low E string.
  editorOptions: () => ({ low: 33, high: 90, base: 40 }),
});
