/* ------------------------------------------------------------------
 * Sound Pad — input recorder (AudioWorklet)
 * Passes the microphone / audio-interface input to the main thread in
 * chunks, stamped with the audio-clock time of each chunk's first sample
 * (so the take can be placed exactly on the timeline). Also reports the
 * input peak for the level meter. port messages:
 *   in:  "start" | "stop"
 *   out: { chunk: Float32Array[] (per channel), time }  ·  { peak }
 * ------------------------------------------------------------------ */
class SoundPadRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.peak = 0;
    this.n = 0;
    this.port.onmessage = (e) => { this.on = e.data === "start"; };
  }

  process(inputs) {
    const input = inputs[0];
    if (input && input.length) {
      for (const ch of input) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > this.peak) this.peak = a; }
      if (this.on) this.port.postMessage({ chunk: input.map((ch) => ch.slice()), time: currentTime });
    }
    if (++this.n >= 12) {          // ~30 times a second
      this.port.postMessage({ peak: this.peak });
      this.peak = 0;
      this.n = 0;
    }
    return true;
  }
}

registerProcessor("soundpad-recorder", SoundPadRecorder);
