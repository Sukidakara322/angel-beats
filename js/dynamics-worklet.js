/* ------------------------------------------------------------------
 * Sound Pad — gate + transient shaper (AudioWorklet), one per channel strip
 *
 * Detector: the louder of L / R, followed by two envelopes —
 *   fast (0.5 ms attack, 30 ms release)  and  slow (25 ms attack, 250 ms release).
 *
 * Gate: below `gate` dB (fast envelope) the sound is turned down to −60 dB,
 *   with 0.1 ms opening, 40 ms hold and 80 ms closing (kills amp hiss / bleed
 *   between palm-muted chugs, tightens toms).
 * Transient shaper (level independent):
 *   attack  −1…1: where fast > slow (the hit itself) → more / less punch
 *   sustain −1…1: where slow > fast (the ring-out)    → more / less body
 * Neutral settings pass the audio straight through.
 * ------------------------------------------------------------------ */
class SoundPadShaper extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "gate", defaultValue: -100, minValue: -100, maxValue: 0, automationRate: "k-rate" },
      { name: "attack", defaultValue: 0, minValue: -1, maxValue: 1, automationRate: "k-rate" },
      { name: "sustain", defaultValue: 0, minValue: -1, maxValue: 1, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    const c = (ms) => 1 - Math.exp(-1 / ((ms / 1000) * sampleRate));
    // go = gate opening: near-instant (no look-ahead, so a slow opening would eat the hit's attack).
    this.k = { fa: c(0.5), fr: c(30), sa: c(25), sr: c(250), go: c(0.1), gc: c(80), sm: c(2), down: c(0.05) };
    this.hold = Math.round(0.04 * sampleRate);
    this.fast = 0; this.slow = 0; this.gateG = 1; this.held = 0; this.tg = 1;
  }

  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    const inL = input[0], inR = input[1] || inL;
    const outL = output[0], outR = output[1] || null;
    if (!inL) { outL.fill(0); if (outR) outR.fill(0); return true; }
    const gateDb = params.gate[0], att = params.attack[0], sus = params.sustain[0];
    if (gateDb <= -99 && att === 0 && sus === 0) {         // neutral: straight through
      outL.set(inL);
      if (outR) outR.set(inR);
      return true;
    }
    const thr = Math.pow(10, gateDb / 20), floor = 0.001, k = this.k;
    for (let i = 0; i < inL.length; i++) {
      const x = Math.max(Math.abs(inL[i]), Math.abs(inR[i]));
      const rising = x > this.fast;
      this.fast += (x > this.fast ? k.fa : k.fr) * (x - this.fast);
      this.slow += (x > this.slow ? k.sa : k.sr) * (x - this.slow);
      // Gate with hold.
      let gTarget = 1;
      if (gateDb > -99) {
        if (this.fast >= thr) this.held = this.hold;
        else if (this.held > 0) this.held--;
        gTarget = this.fast >= thr || this.held > 0 ? 1 : floor;
      }
      this.gateG += (gTarget > this.gateG ? k.go : k.gc) * (gTarget - this.gateG);
      // Transients: relative difference of the two envelopes.
      let t = 1;
      const s = this.slow + 1e-6;
      if (att !== 0 && this.fast > this.slow) t *= 1 + att * Math.min(3, (this.fast - this.slow) / s) * 1.2;
      // Sustain only while the sound is dying away — never on the rise of the next hit.
      if (sus !== 0 && !rising && this.slow > this.fast) t *= 1 + sus * Math.min(1, (this.slow - this.fast) / s) * 2.5;
      t = Math.min(4, Math.max(0.1, t));
      // Gain falls almost at once (a new hit is never boosted by the last one's tail), rises smoothly.
      this.tg += (t < this.tg ? k.down : k.sm) * (t - this.tg);
      const g = this.gateG * this.tg;
      outL[i] = inL[i] * g;
      if (outR) outR[i] = inR[i] * g;
    }
    return true;
  }
}

registerProcessor("soundpad-shaper", SoundPadShaper);
