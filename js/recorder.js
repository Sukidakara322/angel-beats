/* ------------------------------------------------------------------
 * Sound Pad — Recording audio (microphone / audio interface)
 *
 *   await Recorder.open(ctx)          ask for the input (once), start the level meter
 *   Recorder.start()                  begin capturing (call when playback starts)
 *   const take = Recorder.stop()      → { data: Float32Array[], time, sampleRate } | null
 *   Recorder.monitor(on, dest)        hear the input through a track (adds latency)
 *   Recorder.level                    input peak 0…1 (for a meter)
 *
 * Browser echo cancellation / noise suppression / auto gain are switched
 * off: they ruin instrument and vocal takes.
 *
 * Latency: what you play reaches the recording later than the click you
 * play to (output + input delay). `latencyMs` (default: the browser's own
 * estimate) is subtracted when the take is placed; tune it per setup
 * (Settings on an audio track).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Recorder = {
  ctx: null,
  stream: null,
  source: null,
  node: null,
  chunks: null,
  firstTime: null,
  level: 0,
  monitorGain: null,

  get supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.AudioWorkletNode);
  },

  /** The latency to compensate, ms: the saved setting, else the browser's estimate. */
  get latencyMs() {
    const saved = parseFloat(localStorage.getItem("soundpad.recLatency"));
    if (Number.isFinite(saved)) return saved;
    const c = this.ctx;
    return c ? Math.round(((c.outputLatency || 0) + (c.baseLatency || 0)) * 1000 + 10) : 30;
  },
  set latencyMs(ms) {
    try { localStorage.setItem("soundpad.recLatency", String(Math.max(0, Math.min(1000, ms)))); } catch { /* blocked */ }
  },

  get isOpen() { return !!this.node && this.ctx && this.ctx.state !== "closed"; },
  get recording() { return !!this.chunks; },

  async open(ctx) {
    if (this.isOpen && this.ctx === ctx) return;
    if (!this.supported) throw new Error("this browser can't record audio here (needs Chrome / Edge on http://localhost)");
    await ctx.audioWorklet.addModule("js/recorder-worklet.js");
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } },
    });
    this.ctx = ctx;
    this.source = ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(ctx, "soundpad-recorder", { numberOfInputs: 1, numberOfOutputs: 0 });
    this.node.port.onmessage = (e) => {
      const d = e.data;
      if (d.peak !== undefined) { this.level = Math.max(d.peak, this.level * 0.85); return; }
      if (!this.chunks) return;
      if (this.firstTime === null) this.firstTime = d.time;
      this.chunks.push(d.chunk);
    };
    this.source.connect(this.node);
  },

  /** The input device's name (if the browser tells). */
  deviceName() {
    const t = this.stream && this.stream.getAudioTracks()[0];
    return t ? t.label : "";
  },

  start() {
    if (!this.isOpen) return false;
    this.chunks = [];
    this.firstTime = null;
    this.node.port.postMessage("start");
    return true;
  },

  stop() {
    if (!this.chunks) return null;
    this.node.port.postMessage("stop");
    const chunks = this.chunks, time = this.firstTime;
    this.chunks = null;
    if (!chunks.length) return null;
    const chans = Math.max(...chunks.map((c) => c.length));
    const len = chunks.reduce((a, c) => a + c[0].length, 0);
    const data = [...Array(chans)].map(() => new Float32Array(len));
    let o = 0;
    for (const c of chunks) {
      for (let ch = 0; ch < chans; ch++) data[ch].set(c[ch] || c[0], o);
      o += c[0].length;
    }
    return { data, time, sampleRate: this.ctx.sampleRate };
  },

  /** Hear the input through `dest` (a track's channel input) — or stop hearing it. */
  monitor(on, dest) {
    if (!this.isOpen) return;
    if (this.monitorGain) { this.monitorGain.disconnect(); this.monitorGain = null; }
    if (on && dest) {
      this.monitorGain = this.ctx.createGain();
      this.source.connect(this.monitorGain).connect(dest);
    }
  },

  /** A take → a WAV file (mono if the channels are the same, else stereo). */
  toWavFile(take, name) {
    let data = take.data;
    if (data.length > 1) {
      // A mono mic on a stereo input shows up twice (or once + silence): keep one channel then.
      const [a, b] = data;
      let diff = 0, eb = 0;
      for (let i = 0; i < a.length; i += 64) { diff += Math.abs(a[i] - b[i]); eb += Math.abs(b[i]); }
      if (diff < 1e-3 * a.length / 64 || eb < 1e-4 * a.length / 64) data = [a];
    }
    const buf = new AudioBuffer({ numberOfChannels: data.length, length: data[0].length, sampleRate: take.sampleRate });
    data.forEach((d, c) => buf.copyToChannel(d, c));
    return new File([SoundPad.Export.toWav(buf, buf.length, 24)], name, { type: "audio/wav" });
  },
};
