/* ------------------------------------------------------------------
 * Sound Pad — look-ahead TRUE-PEAK brickwall limiter (AudioWorklet)
 *
 * The master's last stage. Peaks are detected on the 4× oversampled signal
 * (the waveform between the samples, what a DAC or an MP3 / AAC decoder
 * rebuilds): a mix whose samples stop at −1 dBFS can still swing above
 * that between them ("inter-sample peaks", measured +0.3 dB on dense synths).
 * Streaming services ask for ≤ −1 dBTP.
 *
 *   tp[c]   = max |x| over (c−1 … c+1), samples AND the 3 points between each
 *             (polyphase windowed-sinc interpolation, 16 taps per phase —
 *             needs L = 8 samples of the future, so detection runs L behind)
 *   need[c] = min(1, ceiling / tp[c])
 *   m[c]    = min(need[c−W+1 … c])                  sliding minimum (deque)
 *   r[c]    = m[c] if it is lower, else rise toward it with the release time
 *   g[c]    = mean(r[c−W+1 … c])                    smooth gain change, no clicks
 *   out[n]  = x[c−W+1] · g[c]                       c = n − L
 *
 * Every r in that mean already covers sample c−W+1, so g never lets it
 * exceed the ceiling. Parameters: ceiling (linear, true peak), release (s).
 * Posted ~20×/s (port): { gr: lowest gain, tp: highest output true peak }.
 * ------------------------------------------------------------------ */
const TP_OS = 4, TP_L = 8;

/** Interpolation filters for the 3 in-between phases: h[p][k] ↔ offset k − L + 1. */
function truePeakTaps() {
  const taps = [];
  for (let p = 1; p < TP_OS; p++) {
    const h = new Float32Array(2 * TP_L);
    let sum = 0;
    for (let k = 0; k < 2 * TP_L; k++) {
      const x = k - TP_L + 1 - p / TP_OS;
      const sinc = Math.sin(Math.PI * x) / (Math.PI * x);
      const w = 0.42 + 0.5 * Math.cos((Math.PI * x) / TP_L) + 0.08 * Math.cos((2 * Math.PI * x) / TP_L);   // Blackman
      h[k] = sinc * w;
      sum += h[k];
    }
    for (let k = 0; k < 2 * TP_L; k++) h[k] /= sum;      // unity gain at DC
    taps.push(h);
  }
  return taps;
}

class SoundPadLimiter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      // −1.2 dBTP: a 0.2 dB margin on the 4× estimate keeps the real true peak under −1 dBTP
      // (measured: −1.0x dBTP with an 8× / 64-tap check, also when pushed +12 dB into it).
      { name: "ceiling", defaultValue: 0.871, minValue: 0.05, maxValue: 1, automationRate: "k-rate" },
      { name: "release", defaultValue: 0.12, minValue: 0.005, maxValue: 2, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    const W = (this.W = Math.max(8, Math.round(sampleRate * 0.005)));   // 5 ms look-ahead
    this.delay = [new Float32Array(W), new Float32Array(W)];
    this.tpDelay = new Float32Array(W);    // each delayed sample's true peak (for the output meter)
    this.need = new Float32Array(W);       // need[] ring, for the sliding minimum
    this.dq = new Int32Array(W + 1);       // deque of absolute sample indices (ring)
    this.dqHead = 0; this.dqLen = 0;
    this.rRing = new Float32Array(W).fill(1);
    this.rSum = W;
    this.r = 1;
    this.n = 0;                            // absolute sample counter (detection side)
    // True-peak detection: the last 2L input samples per channel (ring, doubled so reads never wrap).
    this.taps = truePeakTaps();
    this.hist = [new Float32Array(4 * TP_L), new Float32Array(4 * TP_L)];
    this.hPos = 0;
    this.prevSeg = 0;                      // peak of the interval (c−1, c)
    this.minGain = 1;
    this.maxTp = 0;
    this.posted = 0;
  }

  /** Highest |value| between sample c and c+1 (the 3 interpolated points) for one channel. */
  _segPeak(h, base) {
    let pk = 0;
    for (let p = 0; p < 3; p++) {
      const t = this.taps[p];
      let s = 0;
      for (let k = 0; k < 16; k++) s += t[k] * h[base + k];
      s = s < 0 ? -s : s;
      if (s > pk) pk = s;
    }
    return pk;
  }

  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    const W = this.W, ceil = params.ceiling[0], L2 = 2 * TP_L;
    const rel = 1 - Math.exp(-1 / (Math.max(0.005, params.release[0]) * sampleRate));
    const frames = output[0].length;
    const inL = input[0] || null, inR = input[1] || inL;
    const outL = output[0], outR = output[1] || null;
    const dq = this.dq, need = this.need, cap = W + 1;
    const hl = this.hist[0], hr = this.hist[1];

    for (let i = 0; i < frames; i++) {
      // Newest input into the history (written twice: at pos and pos + 2L).
      const pos = this.hPos;
      const xl0 = inL ? inL[i] : 0, xr0 = inR ? inR[i] : 0;
      hl[pos] = hl[pos + L2] = xl0;
      hr[pos] = hr[pos + L2] = xr0;
      this.hPos = (pos + 1) % L2;
      // hist[base … base + 2L − 1] = x[n−2L+1 … n]; the centre sample c = n − L sits at base + L − 1.
      const base = this.hPos;
      const xl = hl[base + TP_L - 1], xr = hr[base + TP_L - 1];

      // True peak around c: the sample itself and the curve on both sides of it.
      const seg = Math.max(this._segPeak(hl, base), this._segPeak(hr, base));
      const ax = Math.max(xl < 0 ? -xl : xl, xr < 0 ? -xr : xr);
      const tp = Math.max(ax, seg, this.prevSeg);
      this.prevSeg = seg;

      const n = this.n++;
      const nd = tp > ceil ? ceil / tp : 1;
      need[n % W] = nd;

      // Sliding minimum over the last W needs.
      while (this.dqLen && need[dq[(this.dqHead + this.dqLen - 1) % cap] % W] >= nd) this.dqLen--;
      dq[(this.dqHead + this.dqLen) % cap] = n;
      this.dqLen++;
      while (dq[this.dqHead] <= n - W) { this.dqHead = (this.dqHead + 1) % cap; this.dqLen--; }
      const m = need[dq[this.dqHead] % W];

      // Instant down, smooth release.
      this.r = m < this.r ? m : this.r + (m - this.r) * rel;

      // Moving average of r over W samples.
      const slot = n % W;
      this.rSum += this.r - this.rRing[slot];
      this.rRing[slot] = this.r;
      const g = Math.min(1, this.rSum / W);
      if (g < this.minGain) this.minGain = g;

      // Delay line: output the sample from W − 1 samples ago.
      const dSlot = (n + 1) % W;              // oldest = written W − 1 samples ago
      const dl = this.delay[0], dr = this.delay[1];
      dl[slot] = xl; dr[slot] = xr;
      this.tpDelay[slot] = tp;
      outL[i] = dl[dSlot] * g;
      if (outR) outR[i] = dr[dSlot] * g;
      const otp = this.tpDelay[dSlot] * g;
      if (otp > this.maxTp) this.maxTp = otp;
    }

    // Gain reduction + output true peak for the meters, ~20 times a second.
    this.posted += frames;
    if (this.posted >= sampleRate / 20) {
      this.port.postMessage({ gr: this.minGain, tp: this.maxTp });
      this.minGain = 1;
      this.maxTp = 0;
      this.posted = 0;
    }
    return true;
  }
}

registerProcessor("soundpad-limiter", SoundPadLimiter);
