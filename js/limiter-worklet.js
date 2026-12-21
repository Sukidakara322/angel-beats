/* ------------------------------------------------------------------
 * Sound Pad — look-ahead brickwall limiter (AudioWorklet)
 *
 * The master's last stage. Every sample's needed gain (ceiling / peak) is
 * known `W` samples before that sample is output (the audio is delayed by
 * W − 1), so the gain can come down smoothly BEFORE a peak instead of
 * clipping it:
 *
 *   need[n] = min(1, ceiling / max(|L|, |R|))
 *   m[n]    = min(need[n−W+1 … n])                 sliding minimum (deque)
 *   r[n]    = m[n] if it is lower, else rise toward it with the release time
 *   g[n]    = mean(r[n−W+1 … n])                   smooth gain change, no clicks
 *   out[n]  = in[n−W+1] · g[n]
 *
 * Every r in that mean already covers sample n−W+1, so g never lets it
 * exceed the ceiling. Parameters: ceiling (linear), release (s).
 * The current gain reduction is posted (port) ~20×/s for the meter.
 * ------------------------------------------------------------------ */
class SoundPadLimiter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "ceiling", defaultValue: 0.89, minValue: 0.05, maxValue: 1, automationRate: "k-rate" },
      { name: "release", defaultValue: 0.12, minValue: 0.005, maxValue: 2, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    const W = (this.W = Math.max(8, Math.round(sampleRate * 0.005)));   // 5 ms look-ahead
    this.delay = [new Float32Array(W), new Float32Array(W)];
    this.need = new Float32Array(W);       // need[] ring, for the sliding minimum
    this.dq = new Int32Array(W + 1);       // deque of absolute sample indices (ring)
    this.dqHead = 0; this.dqLen = 0;
    this.rRing = new Float32Array(W).fill(1);
    this.rSum = W;
    this.r = 1;
    this.n = 0;                            // absolute sample counter
    this.minGain = 1;
    this.posted = 0;
  }

  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    const W = this.W, ceil = params.ceiling[0];
    const rel = 1 - Math.exp(-1 / (Math.max(0.005, params.release[0]) * sampleRate));
    const frames = output[0].length;
    const inL = input[0] || null, inR = input[1] || inL;
    const outL = output[0], outR = output[1] || null;
    const dq = this.dq, need = this.need, cap = W + 1;

    for (let i = 0; i < frames; i++) {
      const n = this.n++;
      const xl = inL ? inL[i] : 0, xr = inR ? inR[i] : 0;
      const pk = Math.max(Math.abs(xl), Math.abs(xr));
      const nd = pk > ceil ? ceil / pk : 1;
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
      outL[i] = dl[dSlot] * g;
      if (outR) outR[i] = dr[dSlot] * g;
    }

    // Gain reduction for the meter, ~20 times a second.
    this.posted += frames;
    if (this.posted >= sampleRate / 20) {
      this.port.postMessage(this.minGain);
      this.minGain = 1;
      this.posted = 0;
    }
    return true;
  }
}

registerProcessor("soundpad-limiter", SoundPadLimiter);
