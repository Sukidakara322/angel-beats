/* ------------------------------------------------------------------
 * Sound Pad — Sampler
 * Plays any audio file chromatically: the preset IS the file (a path in
 * ./samples — instruments/… or user/… for imported ones). Notes above /
 * below the root note play it faster / slower.
 *
 *   per note:  buffer → low-pass → envelope (attack / release) → velocity → track channel
 *   modes:     Gate     — sounds while the note is held, then releases
 *              One-shot — always plays the whole file (drum hits, chops, FX)
 *              Loop     — loops from the start point while the note is held (pads, drones)
 *
 * A sample that isn't decoded yet is skipped (it loads in the background;
 * the WAV export waits for it via ready()).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.SAMPLER_PARAMS = [
  { group: "Sample", id: "root", label: "Root note", type: "range", min: 24, max: 96, step: 1, unit: "note" },
  { group: "Sample", id: "tune", label: "Fine tune", type: "range", min: -100, max: 100, step: 1, unit: "ct" },
  { group: "Sample", id: "start", label: "Start", type: "range", min: 0, max: 0.95, step: 0.01, unit: "%" },
  { group: "Sample", id: "mode", label: "Mode", type: "select", options: [["gate", "Gate"], ["oneshot", "One-shot"], ["loop", "Loop"]] },
  { group: "Shape", id: "attack", label: "Attack", type: "range", min: 0, max: 1000, step: 1, unit: "ms" },
  { group: "Shape", id: "release", label: "Release", type: "range", min: 5, max: 3000, step: 5, unit: "ms" },
  { group: "Shape", id: "cutoff", label: "Low-pass", type: "range", min: 200, max: 20000, step: 50, unit: "Hz" },
  { group: "Shape", id: "gain", label: "Gain", type: "range", min: -24, max: 12, step: 0.5, unit: "dB" },
];

SoundPad.SAMPLER_DEFAULTS = { root: 60, tune: 0, start: 0, mode: "gate", attack: 2, release: 120, cutoff: 20000, gain: 0 };

/** One preset per audio file in samples/instruments and samples/user (refilled after each scan). */
SoundPad.SAMPLER_PRESETS = [];

SoundPad.refreshSamplerPresets = () => {
  const list = SoundPad.SAMPLER_PRESETS;
  list.length = 0;
  SoundPad.Samples.instruments().forEach((path) => {
    list.push({ id: path, name: SoundPad.Samples.label(path), category: path.startsWith("user/") ? "Imported" : "Sampler" });
  });
};

SoundPad.samplerParams = (overrides) => ({ ...SoundPad.SAMPLER_DEFAULTS, ...(overrides || {}) });

SoundPad.Sampler = class Sampler {
  constructor(engine, channel, presetId, overrides) {
    this.engine = engine;
    this.channel = channel || null;
    this.liveDur = 0.8;
    this.path = presetId;
    this.p = SoundPad.samplerParams(overrides);
    if (presetId) SoundPad.Samples.get(presetId);          // start decoding
  }

  get ctx() { return this.engine.ctx; }
  get out() { return this.channel ? this.channel.input : this.engine.master; }

  setPreset(id) {
    this.path = id;
    this.p = SoundPad.samplerParams({});
    SoundPad.Samples.get(id);
  }

  setParams(overrides) {
    this.p = SoundPad.samplerParams(overrides);
  }

  async ready() {
    if (this.path) await SoundPad.Samples.load(this.path).catch(() => {});
  }

  trigger(key, time, dur, vel = SoundPad.DEFAULT_VEL, art = null) {
    const buf = SoundPad.Samples.get(this.path);
    if (!buf || typeof key !== "number") return;
    const ctx = this.ctx, p = this.p;
    const rate = Math.pow(2, (key - p.root + p.tune / 100) / 12);
    const offset = Math.min(buf.duration * 0.98, buf.duration * p.start);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    if (p.mode === "loop") {
      src.loop = true;
      src.loopStart = offset;
      src.loopEnd = buf.duration;
    }
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = Math.min(p.cutoff, ctx.sampleRate / 2 - 100);
    lp.Q.value = 0.5;
    const env = ctx.createGain();
    const peak = SoundPad.velToGain(vel) * Math.pow(10, p.gain / 20);
    const att = Math.max(0.001, p.attack / 1000), rel = Math.max(0.005, p.release / 1000);

    // How long it sounds: the whole file (one-shot), or the note (+ release), never past the file's end.
    const natural = (buf.duration - offset) / rate;
    const hold = p.mode === "oneshot" ? natural : p.mode === "loop" ? Math.max(0.01, dur) : Math.min(natural, Math.max(0.01, dur));
    const end = time + hold + (p.mode === "oneshot" ? 0 : rel);

    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(peak, time + att);
    if (p.mode !== "oneshot") {
      env.gain.setValueAtTime(peak, Math.max(time + att, time + hold));
      env.gain.setTargetAtTime(0, Math.max(time + att, time + hold), rel / 4);
    }
    src.connect(lp).connect(env).connect(this.out);
    if (art) SoundPad.Perform.articulate(ctx, src, time, Math.max(0.04, hold), art, rate);
    src.start(time, offset);
    src.stop(end + 0.05);
  }
};

SoundPad.Instruments.register("sampler", {
  label: "Sampler",
  editor: "PianoRollView",
  presets: SoundPad.SAMPLER_PRESETS,
  defaultPreset: null,
  params: SoundPad.SAMPLER_PARAMS,
  effectiveParams: (track) => SoundPad.samplerParams(track.params),
  doubleable: true,
  create: (engine, channel, preset, overrides) => new SoundPad.Sampler(engine, channel, preset, overrides),
  editorOptions: (track) => {
    const root = SoundPad.samplerParams(track.params).root;
    return { low: 24, high: 96, base: Math.max(24, Math.min(84, root - (root % 12))) };
  },
});
