/* ------------------------------------------------------------------
 * Sound Pad — Loudness (LUFS, ITU-R BS.1770)
 *
 * Streaming services turn songs down to about −14 LUFS; loud rock / metal
 * masters sit around −9…−7 LUFS. The meter shows where the mix is:
 *
 *   momentary  — last 400 ms
 *   short-term — last 3 s (the number to watch while mixing)
 *   integrated — the whole playback since ▶ (gated, like the standard)
 *
 * K-weighting = a high shelf (+4 dB above ~1.5 kHz, the ear's presence
 * boost) and a high-pass at 38 Hz, then mean square per channel, summed.
 *
 *   new SoundPad.LoudnessMeter(ctx, node)   live, polled by the mixer
 *   SoundPad.Loudness.integrated(buffer)    exact, for a rendered song
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Loudness = {
  SHELF: { f: 1500, gain: 4, q: Math.SQRT1_2 },
  HP: { f: 38, q: 0.5 },

  lufs(meanSquare) {
    return meanSquare > 0 ? -0.691 + 10 * Math.log10(meanSquare) : -Infinity;
  },

  /** RBJ biquad coefficients (normalized) for the K-weighting stages at `sr`. */
  _coeffs(sr) {
    const s = this.SHELF, h = this.HP;
    const A = Math.pow(10, s.gain / 40), w = (2 * Math.PI * s.f) / sr, cs = Math.cos(w);
    const al = Math.sin(w) / (2 * s.q), sq = 2 * Math.sqrt(A) * al;
    const shelf = {
      b0: A * ((A + 1) + (A - 1) * cs + sq), b1: -2 * A * ((A - 1) + (A + 1) * cs), b2: A * ((A + 1) + (A - 1) * cs - sq),
      a0: (A + 1) - (A - 1) * cs + sq, a1: 2 * ((A - 1) - (A + 1) * cs), a2: (A + 1) - (A - 1) * cs - sq,
    };
    const w2 = (2 * Math.PI * h.f) / sr, c2 = Math.cos(w2), al2 = Math.sin(w2) / (2 * h.q);
    const hp = { b0: (1 + c2) / 2, b1: -(1 + c2), b2: (1 + c2) / 2, a0: 1 + al2, a1: -2 * c2, a2: 1 - al2 };
    return [shelf, hp].map((c) => ({ b0: c.b0 / c.a0, b1: c.b1 / c.a0, b2: c.b2 / c.a0, a1: c.a1 / c.a0, a2: c.a2 / c.a0 }));
  },

  /** K-weighted copy of one channel. */
  _kWeight(data, sr) {
    let x = data;
    for (const c of this._coeffs(sr)) {
      const y = new Float32Array(x.length);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < x.length; i++) {
        const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
        x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
        y[i] = v;
      }
      x = y;
    }
    return x;
  },

  /**
   * True peak (linear) of an AudioBuffer: the highest point of the waveform
   * including between the samples (4× oversampled, BS.1770 style — the same
   * interpolation the master limiter uses). In dBTP: 20·log10(result).
   */
  truePeak(buffer, frames = buffer.length) {
    const OS = 4, L = 8, taps = [];
    for (let p = 1; p < OS; p++) {
      const h = new Float32Array(2 * L);
      let sum = 0;
      for (let k = 0; k < 2 * L; k++) {
        const x = k - L + 1 - p / OS;
        h[k] = (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.42 + 0.5 * Math.cos((Math.PI * x) / L) + 0.08 * Math.cos((2 * Math.PI * x) / L));
        sum += h[k];
      }
      for (let k = 0; k < 2 * L; k++) h[k] /= sum;
      taps.push(h);
    }
    let pk = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      const n = Math.min(frames, d.length);
      for (let i = 0; i < n; i++) {
        const a = Math.abs(d[i]);
        if (a > pk) pk = a;
        // Between samples the curve can only top a peak near one: skip the quiet stretches.
        if (a < pk * 0.5 && Math.abs(d[i + 1] || 0) < pk * 0.5) continue;
        if (i < L - 1 || i + L >= n) continue;
        for (const h of taps) {
          let s = 0;
          for (let k = 0; k < 2 * L; k++) s += h[k] * d[i - L + 1 + k];
          if (s < 0) s = -s;
          if (s > pk) pk = s;
        }
      }
    }
    return pk;
  },

  /**
   * Integrated loudness of an AudioBuffer (first `frames` frames):
   * 400 ms blocks every 100 ms, absolute gate −70 LUFS, relative gate −10 LU.
   * → { lufs, peakDb, lra? }
   */
  integrated(buffer, frames = buffer.length) {
    const sr = buffer.sampleRate;
    const chans = [...Array(buffer.numberOfChannels)].map((_, c) => this._kWeight(buffer.getChannelData(c).subarray(0, frames), sr));
    const block = Math.round(sr * 0.4), hop = Math.round(sr * 0.1);
    // Prefix sums of squares → any block's mean square in O(1).
    const sums = chans.map((d) => {
      const s = new Float64Array(d.length + 1);
      for (let i = 0; i < d.length; i++) s[i + 1] = s[i] + d[i] * d[i];
      return s;
    });
    const zs = [];
    for (let start = 0; start + block <= frames; start += hop) {
      let z = 0;
      for (const s of sums) z += (s[start + block] - s[start]) / block;
      zs.push(z);
    }
    const mean = (arr) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
    const abs = zs.filter((z) => this.lufs(z) > -70);
    if (!abs.length) return { lufs: -Infinity };
    const rel = this.lufs(mean(abs)) - 10;
    const gated = abs.filter((z) => this.lufs(z) > rel);
    return { lufs: this.lufs(mean(gated)) };
  },
};

/** Live loudness of a node's output (polled by the mixer's master strip). */
SoundPad.LoudnessMeter = class LoudnessMeter {
  constructor(ctx, node) {
    this.ctx = ctx;
    const shelf = ctx.createBiquadFilter();
    shelf.type = "highshelf";
    shelf.frequency.value = SoundPad.Loudness.SHELF.f;
    shelf.gain.value = SoundPad.Loudness.SHELF.gain;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = SoundPad.Loudness.HP.f;
    hp.Q.value = 0.5;
    const split = ctx.createChannelSplitter(2);
    node.connect(shelf).connect(hp).connect(split);
    this.an = [0, 1].map((ch) => {
      const a = ctx.createAnalyser();
      a.fftSize = 32768;                 // ≥ 400 ms at 48 kHz
      split.connect(a, ch);
      return a;
    });
    this.buf = new Float32Array(32768);
    this.reset();
  }

  /** Start the integrated measurement over (on ▶). */
  reset() {
    this.history = [];                   // [{ t, z }] momentary values, for short-term
    this.blocks = [];                    // momentary z every 100 ms while sound plays (integrated)
    this._lastBlock = 0;
  }

  /** → { momentary, shortTerm, integrated } in LUFS (−Infinity = silence). Call ~every frame. */
  read() {
    const L = SoundPad.Loudness, sr = this.ctx.sampleRate, now = this.ctx.currentTime;
    const n = Math.min(this.buf.length, Math.round(sr * 0.4));
    let z = 0;
    for (const a of this.an) {
      a.getFloatTimeDomainData(this.buf);
      let s = 0;
      for (let i = this.buf.length - n; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
      z += s / n;
    }
    this.history.push({ t: now, z });
    while (this.history.length && this.history[0].t < now - 3) this.history.shift();
    const st = this.history.reduce((a, h) => a + h.z, 0) / this.history.length;
    if (now - this._lastBlock >= 0.1) {
      this._lastBlock = now;
      if (L.lufs(z) > -70) this.blocks.push(z);
    }
    let integrated = -Infinity;
    if (this.blocks.length) {
      const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
      const rel = L.lufs(mean(this.blocks)) - 10;
      const gated = this.blocks.filter((b) => L.lufs(b) > rel);
      if (gated.length) integrated = L.lufs(mean(gated));
    }
    return { momentary: L.lufs(z), shortTerm: L.lufs(st), integrated };
  }
};
