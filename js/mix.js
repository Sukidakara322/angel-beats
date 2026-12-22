/* ------------------------------------------------------------------
 * Sound Pad — Mixing: the per-track channel strip + shared effect buses
 *
 * Channel (one per track) — what every instrument plays into:
 *
 *   input → drive → gate / transients → low cut → EQ (low shelf, 2 bells, high shelf)
 *         → high cut → compressor → de-esser → sweep filters → chorus (dry + 2 voices)
 *         → duck (sidechain) → stereo width → fader → pan → master (or its group bus)
 *                                 └→ reverb send → Reverb bus ┐
 *                                 └→ delay send  → Delay bus  ┴→ master
 *
 * All values come from the track (track.volume, track.pan, track.fx), so
 * the same Channel works live and in the offline WAV render. Every effect
 * at its default value is transparent.
 *
 * Sidechain: a track ducks when its source track plays a note (for a drum
 * source: a kick). Note-triggered rather than audio-detected, so it is
 * sample-exact and identical in the export.
 *
 * Nodes are created lazily on first use (the AudioContext only exists
 * after the first user gesture).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Mix = {
  /** Linear gain ↔ dB for faders (0 gain ↔ the bottom of the fader). */
  FADER_MIN_DB: -60,
  toDb(g) { return g > 0 ? Math.max(this.FADER_MIN_DB, 20 * Math.log10(g)) : this.FADER_MIN_DB; },
  toGain(db) { return db <= this.FADER_MIN_DB + 0.05 ? 0 : Math.pow(10, db / 20); },

  /**
   * Saturation curve: tanh with a little asymmetry (even harmonics = warmth).
   * A WaveShaper only reads −1…1, so it covers real inputs up to ±SAT_RANGE:
   * the signal goes in scaled by 1/SAT_RANGE (slope 1 near zero overall).
   */
  SAT_RANGE: 8,
  /** Butterworth Q for a BiquadFilter low / high-pass (Web Audio gives their Q in dB): two in a row = Linkwitz–Riley. */
  BUTTERWORTH_Q: -3.0103,
  satCurve() {
    if (this._sat) return this._sat;
    const n = 8192, c = new Float32Array(n), R = this.SAT_RANGE;
    for (let i = 0; i < n; i++) {
      const x = ((i / (n - 1)) * 2 - 1) * R;
      const t = Math.tanh(x);
      c[i] = Math.tanh(x + 0.08 * t * t);
    }
    const mid = c[Math.floor(n / 2)];                 // remove the DC the asymmetry adds at rest
    for (let i = 0; i < n; i++) c[i] -= mid;
    return (this._sat = c);
  },

  /**
   * The make-up gain a DynamicsCompressorNode adds ON ITS OWN (linear): the Web
   * Audio compressor boosts its output by (1 / gain at 0 dBFS)^0.6. Computed the
   * way Chromium does (soft knee solved for the ratio's slope), so a channel can
   * divide it out and its Threshold / Ratio / Make-up mean exactly what they say.
   */
  autoMakeup(threshold, knee, ratio) {
    if (threshold >= 0 || ratio <= 1) return 1;
    const key = `${threshold}|${knee}|${ratio}`;
    this._mk = this._mk || new Map();
    if (this._mk.has(key)) return this._mk.get(key);
    const lin = (db) => Math.pow(10, db / 20), dB = (x) => 20 * Math.log10(x);
    const lt = lin(threshold), kneeDb = threshold + knee, kt = lin(kneeDb), slope = 1 / ratio;
    const curve = (x, k) => (x < lt ? x : lt + (1 - Math.exp(-k * (x - lt))) / k);
    const slopeAt = (x, k) => {
      if (x < lt) return 1;
      const x2 = x * 1.001;
      return (dB(curve(x2, k)) - dB(curve(x, k))) / (dB(x2) - dB(x));
    };
    let minK = 0.1, maxK = 10000, k = 5;
    for (let i = 0; i < 15; i++) {
      if (slopeAt(kt, k) < slope) maxK = k; else minK = k;
      k = Math.sqrt(minK * maxK);
    }
    const yKneeDb = dB(curve(kt, k));
    const full = 1 < kt ? curve(1, k) : lin(yKneeDb + slope * (0 - kneeDb));
    const m = Math.pow(1 / full, 0.6);
    this._mk.set(key, m);
    return m;
  },

  /**
   * A synthetic room: stereo noise with an exponential decay (−60 dB at
   * `seconds`) that gets darker as it fades, plus a short pre-delay.
   */
  makeImpulse(ctx, seconds) {
    const sr = ctx.sampleRate;
    const pre = Math.round(sr * 0.012);
    const len = pre + Math.round(sr * seconds);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = pre; i < len; i++) {
        const x = (i - pre) / (len - pre);                  // 0 → 1 over the tail
        const env = Math.pow(0.001, x);                     // −60 dB at the end
        const a = 0.75 - 0.65 * x;                          // high end dies first
        lp += a * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * env;
      }
    }
    return buf;
  },
};

/* ------------------------------------------------------------------ */

SoundPad.Channel = class Channel {
  /** @param track the project track (read live: volume, pan, fx) — or omit for a plain unity channel */
  constructor(engine, track) {
    this.engine = engine;
    this.track = track || { volume: 1, pan: 0, fx: {} };
    this.n = null;
  }

  /** The node instruments connect their voices to. */
  get input() {
    if (!this.n) this._build();
    return this.n.input;
  }

  /** All nodes (built on first use) — for automation. */
  nodes() {
    if (!this.n) this._build();
    return this.n;
  }

  /** Where this channel's output goes: its group bus (track.bus), or the master. */
  output() {
    const id = this.track.bus;
    const bus = id && this.engine.groups && this.engine.groups.get(id);
    return bus && bus !== this ? bus.input : this.engine.master;
  }

  /** Re-connect the output after the track's bus changed. */
  reroute() {
    const n = this.n;
    if (!n) return;
    const dest = this.output();
    if (dest === n.dest) return;
    try { n.pan.disconnect(n.dest); } catch { /* not connected */ }
    n.pan.connect(dest);
    n.dest = dest;
  }

  get fx() {
    return { ...SoundPad.Project.TRACK_FX_DEFAULTS, ...(this.track.fx || {}) };
  }

  _build() {
    const ctx = this.engine.ctx, n = { lfos: [] };
    const bq = (type, freq, q = 0.707) => {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      return f;
    };
    n.input = ctx.createGain();
    // Drive (saturation): a parallel tanh stage blended in — 0 = only the clean path.
    n.satDry = ctx.createGain();
    n.satPre = ctx.createGain();
    n.sat = ctx.createWaveShaper();
    n.sat.curve = SoundPad.Mix.satCurve();
    n.sat.oversample = "2x";
    n.satWet = ctx.createGain();
    n.satOut = ctx.createGain();
    n.input.connect(n.satDry).connect(n.satOut);
    n.input.connect(n.satPre).connect(n.sat).connect(n.satWet).connect(n.satOut);
    // Gate + transient shaper (an AudioWorklet; skipped where worklets aren't available).
    n.shaper = ctx._spWorklets
      ? new AudioWorkletNode(ctx, "soundpad-shaper", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit" })
      : null;
    // Parametric EQ: low cut, low shelf, two bells, high shelf, high cut (all flat at their defaults).
    n.lowCut = bq("highpass", 20);
    n.eqLow = bq("lowshelf", 120);
    n.eqMid = bq("peaking", 1000, 0.9);
    n.eqMid2 = bq("peaking", 3000, 1.2);
    n.eqHigh = bq("highshelf", 6000);
    n.highCut = bq("lowpass", 20000);
    n.comp = ctx.createDynamicsCompressor();
    n.comp.knee.value = 6;
    n.makeup = ctx.createGain();
    (n.shaper ? n.satOut.connect(n.shaper) : n.satOut).connect(n.lowCut).connect(n.eqLow).connect(n.eqMid).connect(n.eqMid2)
      .connect(n.eqHigh).connect(n.highCut).connect(n.comp).connect(n.makeup);

    // De-esser: the band above deEssFreq (Linkwitz–Riley split) gets its own fast compressor;
    // off = a straight wire (no crossover in the path at all).
    // Q of a Web Audio low / high-pass is in dB: −3.01 dB = Butterworth (a plain 0.707 would peak +0.7 dB
    // per filter, and the two bands would sum to a +7 dB bump at the crossover).
    const lr = (type, f) => bq(type, f, SoundPad.Mix.BUTTERWORTH_Q);
    n.deDry = ctx.createGain();
    n.deWet = ctx.createGain();
    n.deOut = ctx.createGain();
    n.deLo = [lr("lowpass", 6500), lr("lowpass", 6500)];
    n.deHi = [lr("highpass", 6500), lr("highpass", 6500)];
    n.deComp = ctx.createDynamicsCompressor();
    n.deComp.knee.value = 3;
    n.deComp.ratio.value = 8;
    n.deComp.attack.value = 0.001;
    n.deComp.release.value = 0.06;
    n.deTrim = ctx.createGain();          // cancels the compressor's own make-up (it must only ever turn the highs down)
    n.makeup.connect(n.deDry).connect(n.deOut);
    n.makeup.connect(n.deLo[0]).connect(n.deLo[1]).connect(n.deWet);
    n.makeup.connect(n.deHi[0]).connect(n.deHi[1]).connect(n.deComp).connect(n.deTrim).connect(n.deWet);
    n.deWet.connect(n.deOut);

    // Automation sweep filters (fully open unless a lane moves them — see js/automation.js).
    n.autoHp = bq("highpass", 20);
    n.autoLp = bq("lowpass", 20000);
    n.deOut.connect(n.autoHp).connect(n.autoLp);

    // Chorus: the dry signal + two slowly wobbling short delays panned apart (width).
    n.dry = ctx.createGain();
    n.wet = ctx.createGain();
    n.duck = ctx.createGain();
    n.autoLp.connect(n.dry).connect(n.duck);
    [[0.011, 0.53, -0.75], [0.017, 0.71, 0.75]].forEach(([base, rate, pan]) => {
      const d = ctx.createDelay(0.05);
      d.delayTime.value = base;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const depth = ctx.createGain();
      depth.gain.value = 0.0025;
      lfo.connect(depth).connect(d.delayTime);
      lfo.start();
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      n.autoLp.connect(d).connect(p).connect(n.wet);
      n.lfos.push(lfo);
    });
    n.wet.connect(n.duck);

    // Stereo width (mid / side): L' = L·a + R·b, R' = R·a + L·b with a = (1 + w) / 2, b = (1 − w) / 2.
    // w = 1 → unchanged, 0 → mono, 2 → the side signal doubled. Mono sources are spread to both sides first.
    n.wIn = ctx.createGain();
    n.wIn.channelCount = 2;
    n.wIn.channelCountMode = "explicit";
    n.wIn.channelInterpretation = "speakers";
    const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
    n.wA = [ctx.createGain(), ctx.createGain()];        // L→L, R→R
    n.wB = [ctx.createGain(), ctx.createGain()];        // R→L, L→R
    n.duck.connect(n.wIn).connect(split);
    split.connect(n.wA[0], 0).connect(merge, 0, 0);
    split.connect(n.wB[0], 1).connect(merge, 0, 0);
    split.connect(n.wA[1], 1).connect(merge, 0, 1);
    split.connect(n.wB[1], 0).connect(merge, 0, 1);

    n.fader = ctx.createGain();
    n.autoGain = ctx.createGain();        // automation volume (1 = no change); before the sends, like the fader
    n.pan = ctx.createStereoPanner();
    n.dest = this.output();
    merge.connect(n.autoGain).connect(n.fader).connect(n.pan).connect(n.dest);

    // Post-fader sends to the shared buses.
    n.sendRev = ctx.createGain();
    n.sendDly = ctx.createGain();
    n.fader.connect(n.sendRev).connect(this.engine.buses.reverbIn);
    n.fader.connect(n.sendDly).connect(this.engine.buses.delayIn);

    if (!this.engine.offline) {            // level meter for the mixer
      n.meter = ctx.createAnalyser();
      n.meter.fftSize = 1024;
      n.pan.connect(n.meter);
      this._mbuf = new Float32Array(n.meter.fftSize);
    }
    this.n = n;
    this.update(true);
  }

  /** Apply the track's current volume / pan / effects (smoothly unless `immediate`). */
  update(immediate = false) {
    const n = this.n;
    if (!n) return;
    const f = this.fx, tr = this.track, t = this.engine.ctx.currentTime;
    const set = (param, v) => (immediate ? (param.value = v) : param.setTargetAtTime(v, t, 0.015));
    // Drive: push harder into the curve, pull the level back so louder ≠ "better".
    const d = Math.min(1, Math.max(0, f.drive || 0));
    set(n.satDry.gain, 1 - d);
    set(n.satPre.gain, (1 + 14 * d) / SoundPad.Mix.SAT_RANGE);
    set(n.satWet.gain, d / (1 + 4 * d));
    if (n.shaper) {
      const pm = n.shaper.parameters;
      set(pm.get("gate"), f.gate <= -80 ? -100 : f.gate);
      set(pm.get("attack"), f.tAttack || 0);
      set(pm.get("sustain"), f.tSustain || 0);
    }
    set(n.lowCut.frequency, f.lowCut);
    set(n.highCut.frequency, Math.min(f.highCut, this.engine.ctx.sampleRate * 0.45));
    set(n.eqLow.gain, f.eqLow);
    set(n.eqLow.frequency, f.eqLowFreq);
    set(n.eqMid.gain, f.eqMid);
    set(n.eqMid.frequency, f.eqMidFreq);
    set(n.eqMid.Q, f.eqMidQ);
    set(n.eqMid2.gain, f.eqMid2);
    set(n.eqMid2.frequency, f.eqMid2Freq);
    set(n.eqMid2.Q, f.eqMid2Q);
    set(n.eqHigh.gain, f.eqHigh);
    set(n.eqHigh.frequency, f.eqHighFreq);
    // Compressor: threshold 0 dB = off (nothing gets over it), then ratio / attack / release / make-up.
    const on = f.compThresh < 0;
    const th = on ? Math.max(-100, f.compThresh) : 0, ratio = on ? Math.min(20, Math.max(1, f.compRatio)) : 1;
    set(n.comp.threshold, th);
    set(n.comp.ratio, ratio);
    set(n.comp.attack, Math.min(1, Math.max(0, f.compAttack / 1000)));
    set(n.comp.release, Math.min(1, Math.max(0.01, f.compRelease / 1000)));
    set(n.makeup.gain, Math.pow(10, (on ? f.compMakeup : 0) / 20) / SoundPad.Mix.autoMakeup(th, 6, ratio));
    // De-esser: amount 0…1 → threshold 0 … −50 dB on the band above the frequency.
    const de = Math.min(1, Math.max(0, f.deEss || 0));
    set(n.deDry.gain, de > 0 ? 0 : 1);
    set(n.deWet.gain, de > 0 ? 1 : 0);
    set(n.deComp.threshold, -50 * de);
    set(n.deTrim.gain, 1 / SoundPad.Mix.autoMakeup(-50 * de, 3, 8));
    [...n.deLo, ...n.deHi].forEach((b) => set(b.frequency, f.deEssFreq));
    // Width.
    const w = Math.min(2, Math.max(0, f.width ?? 1));
    n.wA.forEach((g) => set(g.gain, (1 + w) / 2));
    n.wB.forEach((g) => set(g.gain, (1 - w) / 2));
    set(n.dry.gain, 1 - 0.35 * f.chorus);
    set(n.wet.gain, 0.6 * f.chorus);
    // A bus has no notes to skip, so its mute is a silent fader.
    set(n.fader.gain, tr.type === "bus" && tr.mute ? 0 : tr.volume ?? 1);
    // Automated params are driven by the automation lane (js/automation.js) — leave them alone.
    const auto = this.automated;
    if (!auto || !auto.has("pan")) set(n.pan.pan, tr.pan ?? 0);
    if (!auto || !auto.has("reverb")) set(n.sendRev.gain, f.reverb);
    if (!auto || !auto.has("delay")) set(n.sendDly.gain, f.delay);
  }

  /** Sidechain: dip to (1 − amount) at `time`, then recover over `releaseSec`. */
  duck(time, amount, releaseSec) {
    if (!this.n) this._build();
    const g = this.n.duck.gain;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(time);
    else g.cancelScheduledValues(time);
    g.setTargetAtTime(1 - amount, time, 0.003);
    g.setTargetAtTime(1, time + 0.02, Math.max(0.01, releaseSec / 4));
  }

  /** Peak level (linear) right now, for the meter. 0 if nothing has played yet. */
  peak() {
    if (!this.n || !this.n.meter) return 0;
    this.n.meter.getFloatTimeDomainData(this._mbuf);
    let pk = 0;
    for (let i = 0; i < this._mbuf.length; i++) pk = Math.max(pk, Math.abs(this._mbuf[i]));
    return pk;
  }

  dispose() {
    const n = this.n;
    if (!n) return;
    n.lfos.forEach((l) => { try { l.stop(); } catch { /* already stopped */ } });
    [n.pan, n.sendRev, n.sendDly, n.satOut].forEach((x) => x.disconnect());
    if (n.shaper) n.shaper.disconnect();          // lets the worklet stop processing
    this.n = null;
  }
};

/* ------------------------------------------------------------------
 * The shared effect buses: Reverb and (tempo-synced) Delay. Tracks feed
 * them through their send knobs; their returns go into the master.
 * ------------------------------------------------------------------ */
SoundPad.FxBuses = class FxBuses {
  constructor(engine) {
    const ctx = engine.ctx;
    this.engine = engine;
    this.ctx = ctx;

    // Reverb: in → pre-delay → [convolver (synthetic room / IR file) | algorithmic] → low cut → high cut → return.
    this.reverbIn = ctx.createGain();
    this.reverbPre = ctx.createDelay(0.5);
    this.reverb = ctx.createConvolver();
    this.convGain = ctx.createGain();
    this.algoGain = ctx.createGain();
    this.algoGain.gain.value = 0;
    this.reverbLow = ctx.createBiquadFilter();
    this.reverbLow.type = "highpass";
    this.reverbLow.frequency.value = 20;
    this.reverbHigh = ctx.createBiquadFilter();
    this.reverbHigh.type = "lowpass";
    this.reverbHigh.frequency.value = 20000;
    this.reverbReturn = ctx.createGain();
    this.reverbIn.connect(this.reverbPre);
    this.reverbPre.connect(this.reverb).connect(this.convGain).connect(this.reverbLow);
    this.algo = ctx._spWorklets
      ? new AudioWorkletNode(ctx, "soundpad-reverb", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit" })
      : null;
    if (this.algo) this.reverbPre.connect(this.algo).connect(this.algoGain).connect(this.reverbLow);
    this.reverbLow.connect(this.reverbHigh).connect(this.reverbReturn).connect(engine.master);

    // Delay with a darkening feedback loop (each repeat a little duller).
    this.delayIn = ctx.createGain();
    this.delay = ctx.createDelay(4);
    this.delayTone = ctx.createBiquadFilter();
    this.delayTone.type = "lowpass";
    this.delayTone.frequency.value = 3500;
    this.delayFb = ctx.createGain();
    this.delayReturn = ctx.createGain();
    this.delayIn.connect(this.delay).connect(this.delayTone);
    this.delayTone.connect(this.delayFb).connect(this.delay);
    this.delayTone.connect(this.delayReturn).connect(engine.master);

    if (!engine.offline) {
      this.reverbMeter = ctx.createAnalyser();
      this.delayMeter = ctx.createAnalyser();
      this.reverbReturn.connect(this.reverbMeter);
      this.delayReturn.connect(this.delayMeter);
    }
    this.irSeconds = null;
  }

  /** Apply the project's mix settings (`immediate` for a fresh graph / offline render). */
  apply(mix, bpm, immediate = false) {
    const t = this.ctx.currentTime;
    const set = (param, v) => (immediate ? (param.value = v) : param.setTargetAtTime(v, t, 0.02));
    set(this.reverbReturn.gain, mix.reverbReturn);
    set(this.reverbPre.delayTime, Math.min(0.5, Math.max(0, (mix.reverbPre ?? 12) / 1000)));
    set(this.reverbLow.frequency, mix.reverbLowCut ?? 20);
    set(this.reverbHigh.frequency, Math.min(mix.reverbHighCut ?? 20000, this.ctx.sampleRate * 0.45));

    // Algorithmic reverb ("algo:hall" / "algo:plate" / "algo:room"): the worklet, live controls.
    const algo = /^algo:/.test(mix.reverbIr || "") && this.algo ? mix.reverbIr.slice(5) : null;
    set(this.algoGain.gain, algo ? (SoundPad.FxBuses.ALGO[algo] || SoundPad.FxBuses.ALGO.hall).gain : 0);
    set(this.convGain.gain, algo ? 0 : 1);
    if (algo) {
      const ty = SoundPad.FxBuses.ALGO[algo] || SoundPad.FxBuses.ALGO.hall;
      const pm = this.algo.parameters;
      set(pm.get("decay"), Math.max(0.2, mix.reverbSize));
      set(pm.get("size"), ty.size);
      set(pm.get("diffuse"), ty.diffuse);
      set(pm.get("damp"), Math.min(0.95, Math.max(0, mix.reverbDamp ?? 0.35)));
      return;
    }
    set(this.delayReturn.gain, mix.delayReturn);
    set(this.delayFb.gain, Math.min(0.9, mix.delayFeedback));
    set(this.delay.delayTime, Math.min(4, (SoundPad.Project.delayBeats(mix.delayTime) * 60) / bpm));

    // A real room (impulse response file from samples/ir/reverb) when one is picked and decoded.
    const irPath = /^algo:/.test(mix.reverbIr || "") ? "" : mix.reverbIr || "";
    const irBuf = irPath ? SoundPad.Samples.get(irPath, this.ctx.sampleRate) : null;
    if (irPath && !irBuf) {
      SoundPad.Samples.load(irPath, this.ctx.sampleRate).then(() => this.engine.ctx === this.ctx && this.engine.applyMix()).catch(() => {});
    }
    if (irBuf) {
      if (this.irSeconds !== irPath) {
        clearTimeout(this._irTimer);
        this.irSeconds = irPath;
        this.reverb.buffer = irBuf;
      }
      return;
    }
    // Synthetic room: a new one only when the size really changed (debounced while a slider drags).
    if (mix.reverbSize !== this.irSeconds) {
      clearTimeout(this._irTimer);
      const build = () => {
        this.irSeconds = mix.reverbSize;
        this.reverb.buffer = SoundPad.Mix.makeImpulse(this.ctx, mix.reverbSize);
      };
      if (immediate || this.irSeconds === null || typeof this.irSeconds === "string") build();
      else this._irTimer = setTimeout(build, 150);
    }
  }
};

/** The algorithmic reverb's room types (delay scale + diffusion) and its output level. */
// gain: measured, each type's tail carries the same energy as the synthetic room at the same decay.
SoundPad.FxBuses.ALGO = {
  room: { size: 0.6, diffuse: 0.45, gain: 0.73, label: "Algorithmic room" },
  hall: { size: 1.3, diffuse: 0.55, gain: 0.5, label: "Algorithmic hall" },
  plate: { size: 0.9, diffuse: 0.72, gain: 0.316, label: "Algorithmic plate" },
};
