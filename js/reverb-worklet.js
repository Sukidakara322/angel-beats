/* ------------------------------------------------------------------
 * Sound Pad — algorithmic reverb (AudioWorklet)
 *
 * A Schroeder / Moorer network (the "Freeverb" layout): 8 parallel
 * feedback comb filters with a low-pass in each loop (high frequencies die
 * first, like in a real room), then 4 series all-pass diffusers — per
 * channel, the right channel's delays a little longer for a wide,
 * decorrelated stereo tail. Unlike a fixed impulse response it reacts to
 * its controls live:
 *
 *   decay  (s)    time to fall 60 dB — sets every comb's feedback
 *   size   (×)    scales all delay lengths (room 0.6 … hall 1.3)
 *   damp   (0…1)  high-frequency damping inside the loops
 *   width  (0…1)  stereo spread of the tail
 *   diffuse (0…1) all-pass feedback (plate: dense and smooth)
 * Input is summed to mono; output is the wet signal only (it sits on the
 * shared Reverb bus, whose return fader sets how much is heard).
 * ------------------------------------------------------------------ */
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS = [556, 441, 341, 225];
const SPREAD = 23;
const MAX_SIZE = 1.6;

class SoundPadReverb extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "decay", defaultValue: 2.2, minValue: 0.2, maxValue: 12, automationRate: "k-rate" },
      { name: "size", defaultValue: 1, minValue: 0.3, maxValue: MAX_SIZE, automationRate: "k-rate" },
      { name: "damp", defaultValue: 0.35, minValue: 0, maxValue: 0.95, automationRate: "k-rate" },
      { name: "width", defaultValue: 1, minValue: 0, maxValue: 1, automationRate: "k-rate" },
      { name: "diffuse", defaultValue: 0.5, minValue: 0, maxValue: 0.8, automationRate: "k-rate" },
    ];
  }

  constructor() {
    super();
    const k = sampleRate / 44100;
    // Buffers sized for the largest room; the active length follows `size`.
    const mk = (len) => ({ buf: new Float32Array(Math.ceil(len * k * MAX_SIZE) + 2), pos: 0, len: 1, filt: 0 });
    this.ch = [0, 1].map((c) => ({
      combs: COMBS.map((d) => mk(d + c * SPREAD)),
      aps: ALLPASS.map((d) => mk(d + c * SPREAD)),
    }));
    this.k = k;
    this.size = -1;
  }

  _resize(size) {
    this.size = size;
    this.ch.forEach((c, ci) => {
      c.combs.forEach((cb, i) => { cb.len = Math.max(1, Math.min(cb.buf.length - 1, Math.round((COMBS[i] + ci * SPREAD) * this.k * size))); cb.pos %= cb.len; });
      c.aps.forEach((ap, i) => { ap.len = Math.max(1, Math.min(ap.buf.length - 1, Math.round((ALLPASS[i] + ci * SPREAD) * this.k * Math.min(1.2, size)))); ap.pos %= ap.len; });
    });
  }

  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    const frames = output[0].length;
    const size = params.size[0];
    if (size !== this.size) this._resize(size);
    const decay = params.decay[0], damp = params.damp[0], width = params.width[0], apg = params.diffuse[0];
    const inL = input[0] || null, inR = input[1] || inL;
    // Feedback per comb for a 60 dB fall in `decay` seconds.
    const fbs = this.ch.map((c) => c.combs.map((cb) => Math.pow(10, (-3 * cb.len) / (decay * sampleRate))));
    const wet1 = 0.5 + width / 2, wet2 = (1 - width) / 2;
    const outL = output[0], outR = output[1] || null;
    const G = 0.03;                       // input gain (8 combs add up)
    for (let i = 0; i < frames; i++) {
      const x = inL ? ((inL[i] + (inR ? inR[i] : inL[i])) * 0.5) * G : 0;
      let yl = 0, yr = 0;
      for (let c = 0; c < 2; c++) {
        const chan = this.ch[c], fb = fbs[c];
        let acc = 0;
        for (let j = 0; j < 8; j++) {
          const cb = chan.combs[j];
          const out = cb.buf[cb.pos];
          cb.filt = out * (1 - damp) + cb.filt * damp;
          cb.buf[cb.pos] = x + cb.filt * fb[j];
          if (++cb.pos >= cb.len) cb.pos = 0;
          acc += out;
        }
        for (let j = 0; j < 4; j++) {
          const ap = chan.aps[j];
          const b = ap.buf[ap.pos];
          const y = b - acc;
          ap.buf[ap.pos] = acc + b * apg;
          if (++ap.pos >= ap.len) ap.pos = 0;
          acc = y;
        }
        if (c === 0) yl = acc; else yr = acc;
      }
      outL[i] = yl * wet1 + yr * wet2;
      if (outR) outR[i] = yr * wet1 + yl * wet2;
    }
    return true;
  }
}

registerProcessor("soundpad-reverb", SoundPadReverb);
