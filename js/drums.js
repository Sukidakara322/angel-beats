/* ------------------------------------------------------------------
 * Sound Pad — Drum Kit (synthesized, several kits)
 * Each voice is built from oscillators + filtered noise, so there are
 * no audio files to load. Metallic cymbals use stacked square
 * oscillators (the real TR-808/909 technique).
 *
 * Kits are data: every kit has the same 12 pads (so patterns carry over
 * when you switch kits) and only overrides the voice settings it wants
 * to change from the default "Hard" kit, plus an optional tone stage
 * on the whole kit (low-pass / bit-crush for Lo-Fi, …). `gain` levels the
 * kits (measured: a standard rock beat hits −16 LUFS on every synth kit).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

/** Voice settings of the default (Hard) kit. Other kits override parts of this. */
SoundPad.DRUM_DEFAULTS = {
  kick:  { start: 165, end: 45, sweep: 0.09, decay: 0.5, level: 1.2, drive: 8, click: 0.6, clickFreq: 1600, clickDecay: 0.02 },
  snare: { tones: [180, 330], toneLevels: [0.7, 0.4], toneDecay: 0.13, hp: 1800, bp: 4000, bpQ: 0.6, noise: 1.1, noiseDecay: 0.2 },
  clap:  { freq: 1200, q: 1.2, level: 1.0, tail: 0.2 },
  hat:   { bp: 10000, hp: 7000, level: 0.5, closed: 0.06, open: 0.4 },
  tom:   { ltom: 95, mtom: 150, htom: 220, bend: 1.8, decay: 0.4, level: 1.0 },
  rim:   { freq: 330, level: 0.7, noise: 0.8, decay: 0.03 },
  cow:   { freqs: [540, 800], bp: 2640, level: 0.45, decay: 0.32 },
  ride:  { decay: 0.9, bp: 5000, hp: 3000, level: 0.28, bell: 820, bellLevel: 0.18 },
  crash: { decay: 1.4, bp: 8000, hp: 4000, level: 0.32, noise: 0.5, noiseHp: 5000 },
};

SoundPad.DRUM_KITS = [
  { id: "hard", name: "Hard Kit", category: "Drums", gain: 0.95, voices: {} },
  {
    id: "909", name: "909 Kit", category: "Drums", gain: 1.07,
    voices: {
      kick:  { start: 230, end: 52, sweep: 0.05, decay: 0.35, drive: 10, click: 0.8, clickFreq: 2400, clickDecay: 0.012 },
      snare: { tones: [190, 345], toneDecay: 0.1, hp: 2600, bp: 5200, noise: 1.2, noiseDecay: 0.17 },
      clap:  { freq: 1500, q: 1.5, tail: 0.17 },
      hat:   { bp: 11500, hp: 8500, level: 0.45, closed: 0.045, open: 0.35 },
      tom:   { ltom: 110, mtom: 170, htom: 250, bend: 1.5, decay: 0.32 },
      crash: { decay: 1.7, bp: 9000 },
    },
  },
  {
    id: "trap", name: "Trap Kit", category: "Drums", gain: 0.79,
    voices: {
      kick:  { start: 120, end: 42, sweep: 0.06, decay: 1.1, level: 1.3, drive: 4, click: 0.35, clickFreq: 1200 },
      snare: { tones: [210, 400], toneLevels: [0.55, 0.3], toneDecay: 0.09, hp: 2400, bp: 6000, bpQ: 0.8, noise: 1.0, noiseDecay: 0.14 },
      clap:  { freq: 1350, q: 1.0, level: 1.2, tail: 0.28 },
      hat:   { bp: 12000, hp: 9000, level: 0.42, closed: 0.035, open: 0.3 },
      rim:   { freq: 420, decay: 0.025 },
    },
  },
  {
    id: "lofi", name: "Lo-Fi Kit", category: "Drums", gain: 1.2,
    tone: { lowpass: 5200, crush: 5 },
    voices: {
      kick:  { start: 120, end: 48, sweep: 0.08, decay: 0.42, drive: 2, click: 0.25 },
      snare: { tones: [170, 300], toneDecay: 0.15, hp: 1200, bp: 2600, noise: 0.85, noiseDecay: 0.22 },
      clap:  { freq: 1000, tail: 0.25 },
      // hats/cymbals sit lower so they survive the kit's low-pass
      hat:   { bp: 6500, hp: 4200, level: 0.85, closed: 0.07, open: 0.45 },
      ride:  { bp: 4200, hp: 2600, level: 0.4 },
      crash: { bp: 5000, hp: 3000, level: 0.45, noiseHp: 3500, decay: 1.2 },
    },
  },
  // More kits (gain measured like the ones above).
  {
    id: "rock", name: "Rock Kit", category: "Drums", gain: 1.01,
    voices: {
      kick:  { start: 140, end: 50, sweep: 0.07, decay: 0.45, drive: 5, click: 0.5, clickFreq: 2200 },
      snare: { tones: [200, 380], toneDecay: 0.16, hp: 1500, bp: 3500, noise: 1.2, noiseDecay: 0.28 },
      hat:   { bp: 9000, hp: 6500, level: 0.55, closed: 0.07, open: 0.5 },
      tom:   { ltom: 90, mtom: 130, htom: 180, bend: 1.5, decay: 0.55 },
      ride:  { decay: 1.3 },
      crash: { decay: 2, bp: 7000 },
    },
  },
  {
    id: "metal", name: "Metal Kit", category: "Drums", gain: 1.08,
    voices: {
      kick:  { start: 180, end: 55, sweep: 0.04, decay: 0.3, drive: 10, click: 1, clickFreq: 3500, clickDecay: 0.012 },
      snare: { tones: [220, 410], toneDecay: 0.12, hp: 2200, bp: 4500, noise: 1.3, noiseDecay: 0.2 },
      hat:   { closed: 0.05, open: 0.45 },
      tom:   { ltom: 85, mtom: 125, htom: 175, bend: 1.6, decay: 0.45 },
      crash: { decay: 1.8, level: 0.38 },
    },
  },
  {
    id: "grunge", name: "Grunge Kit", category: "Drums", gain: 0.92,
    voices: {
      kick:  { start: 130, end: 48, sweep: 0.08, decay: 0.6, drive: 4, click: 0.35 },
      snare: { tones: [170, 310], toneDecay: 0.2, hp: 1300, bp: 3000, noise: 1.1, noiseDecay: 0.35 },
      hat:   { bp: 8500, hp: 6000, level: 0.55, closed: 0.08, open: 0.55 },
      tom:   { ltom: 85, mtom: 125, htom: 170, decay: 0.7 },
      crash: { decay: 2.4, level: 0.36 },
    },
  },
  {
    id: "jazz", name: "Jazz Kit", category: "Drums", gain: 1.36,
    voices: {
      kick:  { start: 110, end: 55, sweep: 0.06, decay: 0.35, drive: 1, click: 0.15 },
      snare: { toneLevels: [0.4, 0.25], hp: 1200, bp: 3000, noise: 0.7, noiseDecay: 0.3 },
      hat:   { level: 0.4, closed: 0.06, open: 0.6 },
      tom:   { ltom: 110, mtom: 160, htom: 230, bend: 1.3, decay: 0.5 },
      ride:  { decay: 1.8, level: 0.35, bellLevel: 0.25 },
      crash: { decay: 2.2, level: 0.28 },
    },
  },
  {
    id: "808", name: "808 Kit", category: "Drums", gain: 0.74,
    voices: {
      kick:  { start: 90, end: 42, sweep: 0.08, decay: 1.4, level: 1.3, drive: 2, click: 0.15 },
      snare: { tones: [240, 480], toneLevels: [0.6, 0.2], toneDecay: 0.1, hp: 2200, bp: 5000, noise: 0.9, noiseDecay: 0.18 },
      clap:  { freq: 1100, tail: 0.3 },
      tom:   { ltom: 80, mtom: 120, htom: 170, bend: 1.2, decay: 0.6 },
    },
  },
  {
    id: "house", name: "House Kit", category: "Drums", gain: 1.05,
    voices: {
      kick:  { start: 150, end: 48, sweep: 0.06, decay: 0.45, drive: 6, click: 0.5 },
      clap:  { freq: 1400, level: 1.1, tail: 0.25 },
      hat:   { bp: 11000, hp: 8000, closed: 0.04, open: 0.3 },
    },
  },
  {
    id: "industrial", name: "Industrial Kit", category: "Drums", gain: 0.94,
    tone: { crush: 6, lowpass: 9000 },
    voices: {
      kick:  { start: 160, end: 45, sweep: 0.05, decay: 0.55, drive: 14, click: 0.8 },
      snare: { tones: [190, 360], hp: 1200, bp: 2800, noise: 1.4, noiseDecay: 0.25 },
      hat:   { bp: 7000, hp: 5000, level: 0.7, closed: 0.06, open: 0.4 },
      crash: { bp: 6000, hp: 3500, level: 0.4, noiseHp: 3500 },
    },
  },
];

SoundPad.drumKit = (id) => SoundPad.DRUM_KITS.find((k) => k.id === id) || SoundPad.DRUM_KITS[0];

/** Pad ids, in the order of the pads. */
SoundPad.DRUM_PADS = ["kick", "snare", "clap", "hat", "open", "ltom", "mtom", "htom", "rim", "cow", "ride", "crash"];

/**
 * Which pad a sample file is for, from its name: "kick.wav", "BD 02.wav",
 * "HiHat Open.wav", "Floor Tom_v3.wav"… → "kick" / "open" / "ltom", or null.
 */
SoundPad.drumPadFor = (name) => {
  const f = String(name).toLowerCase().replace(/\.[a-z0-9]+$/, "");
  const w = (s) => new RegExp(`(^|[^a-z])(${s})([^a-z]|$)`).test(f);
  const has = (s) => new RegExp(s).test(f);
  if ((has("hat") || w("hh")) && (has("open") || w("oh|ohh|op"))) return "open";
  for (const id of ["open", "kick", "snare", "clap", "hat", "ltom", "mtom", "htom", "rim", "cow", "ride", "crash"]) {
    if (f.startsWith(id)) return id;
  }
  if (w("ohh|oh")) return "open";
  if (has("hat") || w("hh|chh|ch")) return "hat";
  if (has("kick") || w("bd|kd") || has("bass ?drum")) return "kick";
  if (has("snare") || w("sd|sn")) return "snare";
  if (has("clap") || w("cp")) return "clap";
  if (has("rim") || has("stick")) return "rim";
  if (has("cow")) return "cow";
  if (has("ride")) return "ride";
  if (has("crash|china|splash|cymbal")) return "crash";
  if (has("floor|low ?tom|tom ?(1|lo)|ftom")) return "ltom";
  if (has("high ?tom|hi ?tom|rack ?tom ?1|tom ?(3|hi)")) return "htom";
  if (has("tom")) return "mtom";
  return null;
};


/** Add every kit found in samples/drums to the kit list (called after each sample scan). */
SoundPad.registerSampleKits = () => {
  const kits = SoundPad.DRUM_KITS;
  for (let i = kits.length - 1; i >= 0; i--) if (kits[i].samples) kits.splice(i, 1);
  SoundPad.Samples.drumKits(SoundPad.drumPadFor).forEach(({ name, pads }) => {
    kits.push({ id: "smp:" + name, name: `${name} (sampled)`, category: "Drums", voices: {}, samples: pads });
  });
  SoundPad.refreshDrumLayerOptions();
};

/** Display names of the pads (same order as DRUM_PADS). */
SoundPad.DRUM_NAMES = {
  kick: "Kick", snare: "Snare", clap: "Clap", hat: "Closed Hat", open: "Open Hat", ltom: "Low Tom",
  mtom: "Mid Tom", htom: "High Tom", rim: "Rimshot", cow: "Cowbell", ride: "Ride", crash: "Crash",
};

/**
 * Sound controls of a drum track: the kit's layer, then per pad tune / decay / level.
 * Ids: "layer", "layerLevel", "<pad>Tune" (semitones), "<pad>Decay" (×), "<pad>Level" (dB).
 */
SoundPad.DRUM_PARAMS = [
  // Options = "None" + every kit (filled in by SoundPad.refreshDrumLayerOptions).
  { group: "Kit", id: "layer", label: "Layer kit", type: "dropdown", options: [["", "None"]] },
  { group: "Kit", id: "layerLevel", label: "Layer level", type: "range", min: -24, max: 6, step: 0.5, unit: "dB" },
  ...SoundPad.DRUM_PADS.flatMap((pad) => [
    { group: SoundPad.DRUM_NAMES[pad], id: pad + "Tune", label: "Tune", type: "range", min: -12, max: 12, step: 0.5, unit: "st" },
    { group: SoundPad.DRUM_NAMES[pad], id: pad + "Decay", label: "Decay", type: "range", min: 0.25, max: 2, step: 0.05, unit: "%" },
    { group: SoundPad.DRUM_NAMES[pad], id: pad + "Level", label: "Level", type: "range", min: -24, max: 6, step: 0.5, unit: "dB" },
  ]),
].map((item) => {
  // Tab pages, so the panel stays short.
  const pad = SoundPad.DRUM_PADS.find((d) => item.id.startsWith(d));
  const tab = !pad ? "Kit & snare" : ["kick", "snare", "clap", "rim"].includes(pad) ? "Kit & snare"
    : ["hat", "open", "ride", "crash"].includes(pad) ? "Cymbals" : "Toms & more";
  return { ...item, tab };
});

SoundPad.DRUM_PARAM_DEFAULTS = {
  layer: "", layerLevel: -6,
  ...Object.fromEntries(SoundPad.DRUM_PADS.flatMap((pad) => [[pad + "Tune", 0], [pad + "Decay", 1], [pad + "Level", 0]])),
};

SoundPad.drumParams = (overrides) => ({ ...SoundPad.DRUM_PARAM_DEFAULTS, ...(overrides || {}) });

/** Every kit can be layered under / over another one (a sampled kit's punch + a synth kit's body…). */
SoundPad.refreshDrumLayerOptions = () => {
  const item = SoundPad.DRUM_PARAMS.find((s) => s.id === "layer");
  item.options = [["", "None"], ...SoundPad.DRUM_KITS.map((k) => [k.id, k.name])];
};
SoundPad.refreshDrumLayerOptions();

SoundPad.DrumKit = class DrumKit {
  constructor(engine, channel, kitId, overrides) {
    this.engine = engine;
    this.channel = channel || null;
    this.curves = {};
    this.toneIn = null;      // first node of the kit's tone stage (if any)
    this.p = SoundPad.drumParams(overrides);

    // id, display name, keyboard key, and a play(time, out, voices, mod) function.
    // mod = { tn: pitch ratio, dc: decay factor } from the pad's Tune / Decay controls.
    this.drums = [
      { id: "kick",  key: "Z", play: (t, o, v, m) => this._kick(t, o, v.kick, m) },
      { id: "snare", key: "X", play: (t, o, v, m) => this._snare(t, o, v.snare, m) },
      { id: "clap",  key: "C", play: (t, o, v, m) => this._clap(t, o, v.clap, m) },
      { id: "hat",   key: "V", play: (t, o, v, m) => this._hat(t, o, v.hat, v.hat.closed, m) },
      { id: "open",  key: "B", play: (t, o, v, m) => this._hat(t, o, v.hat, v.hat.open, m) },
      { id: "ltom",  key: "A", play: (t, o, v, m) => this._tom(t, o, v.tom, v.tom.ltom, m) },
      { id: "mtom",  key: "S", play: (t, o, v, m) => this._tom(t, o, v.tom, v.tom.mtom, m) },
      { id: "htom",  key: "D", play: (t, o, v, m) => this._tom(t, o, v.tom, v.tom.htom, m) },
      { id: "rim",   key: "F", play: (t, o, v, m) => this._rim(t, o, v.rim, m) },
      { id: "cow",   key: "G", play: (t, o, v, m) => this._cowbell(t, o, v.cow, m) },
      { id: "ride",  key: "N", play: (t, o, v, m) => this._ride(t, o, v.ride, m) },
      { id: "crash", key: "M", play: (t, o, v, m) => this._crash(t, o, v.crash, m) },
    ].map((d) => ({ ...d, name: SoundPad.DRUM_NAMES[d.id] }));
    this.byId = Object.fromEntries(this.drums.map((d) => [d.id, d]));
    this.setPreset(kitId, true);
  }

  get ctx() { return this.engine.ctx; }

  /** Where a kit's voices go: its tone stage if it has one, else the track channel. */
  _outFor(kit) {
    const dest = this.channel ? this.channel.input : this.engine.master;
    if (!kit.tone) return dest;
    this.tones = this.tones || new Map();
    if (!this.tones.has(kit.id)) this.tones.set(kit.id, this._buildTone(kit.tone, dest));
    return this.tones.get(kit.id).input;
  }

  get out() { return this._outFor(this.kit); }

  /** A kit's voice settings (its overrides on top of the default kit). */
  static voicesOf(kit) {
    const v = {};
    Object.entries(SoundPad.DRUM_DEFAULTS).forEach(([voice, defaults]) => {
      v[voice] = { ...defaults, ...(kit.voices[voice] || {}) };
    });
    return v;
  }

  /** Switch kit (same pads, different sound). The track's tweaks reset (like any preset change). */
  setPreset(id, keepParams = false) {
    this.kit = SoundPad.drumKit(id);
    this.v = DrumKit.voicesOf(this.kit);
    if (!keepParams) this.p = SoundPad.drumParams({});
    this._setLayer();
    if (this.kit.samples) this.ready().catch(() => {});      // start decoding right away
  }

  /** The track's tweaks (tune / decay / level per pad, the layer kit) — live, also while playing. */
  setParams(overrides) {
    this.p = SoundPad.drumParams(overrides);
    this._setLayer();
  }

  _setLayer() {
    const id = this.p.layer;
    const kit = id && id !== this.kit.id ? SoundPad.DRUM_KITS.find((k) => k.id === id) : null;
    this.layer = kit ? { kit, v: DrumKit.voicesOf(kit) } : null;
    if (kit && kit.samples) SoundPad.Samples.loadAll(Object.values(kit.samples).flat(2)).catch(() => {});
  }

  _buildTone(tone, dest) {
    const ctx = this.ctx, nodes = [];
    if (tone.crush) {
      const crush = ctx.createWaveShaper();
      crush.curve = this._crushCurve(tone.crush);
      nodes.push(crush);
    }
    if (tone.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = tone.lowpass;
      lp.Q.value = 0.5;
      nodes.push(lp);
    }
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    nodes[nodes.length - 1].connect(dest);
    return { input: nodes[0], nodes };
  }

  /** Everything a sampled kit (or sampled layer) needs, decoded (the WAV export waits for this). */
  async ready() {
    const files = [this.kit, this.layer && this.layer.kit].filter((k) => k && k.samples)
      .flatMap((k) => Object.values(k.samples).flat(2));
    if (files.length) await SoundPad.Samples.loadAll(files);
  }

  /** A pad's Tune / Decay / Level → { tn: pitch ratio, dc: decay factor, gain }. */
  _mod(id) {
    const p = this.p;
    return {
      tn: Math.pow(2, (p[id + "Tune"] || 0) / 12),
      dc: Math.max(0.1, p[id + "Decay"] ?? 1),
      gain: Math.pow(10, (p[id + "Level"] || 0) / 20),
    };
  }

  /**
   * A sampled kit's hit: the velocity picks the layer (soft … hard), files in a
   * layer alternate. A closed hat chokes a ringing open hat, like a real one.
   * Tune = playback speed, Decay < 100% = fades the sample out sooner.
   * Returns false if the pad has no sample (yet) — the synth voice plays instead.
   */
  _sample(kit, id, time, vel, gain, m) {
    const layers = kit.samples && kit.samples[id];
    if (!layers || !layers.length) return false;
    const li = Math.min(layers.length - 1, Math.floor(Math.max(0, vel) * layers.length));
    const files = layers[li];
    this._rr = (this._rr || 0) + 1;
    const buf = SoundPad.Samples.get(files[this._rr % files.length]);
    if (!buf) return false;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = m.tn;
    const g = ctx.createGain();
    // With velocity layers the sample itself gets softer, so the gain changes less.
    const vg = SoundPad.velToGain(vel);
    g.gain.value = (layers.length > 1 ? Math.sqrt(vg) : vg) * gain;
    const len = buf.duration / m.tn;
    if (m.dc < 1) {
      g.gain.setValueAtTime(g.gain.value, time + len * m.dc * 0.4);
      g.gain.setTargetAtTime(0, time + len * m.dc * 0.4, len * m.dc * 0.15);
    }
    src.connect(g).connect(this._outFor(kit));
    if ((id === "hat" || id === "open") && this._openHat && this._openHat.until > time) {
      const og = this._openHat.g.gain;
      og.setValueAtTime(og.value, time);
      og.setTargetAtTime(0, time, 0.012);
      this._openHat = null;
    }
    if (id === "open") this._openHat = { g, until: time + len };
    src.start(time);
    if (m.dc < 1) src.stop(time + len * m.dc + 0.05);
    return true;
  }

  /** One kit's sound for a pad: its sample, else its synth voice. */
  _play(kit, v, id, time, vel, gain, m) {
    if (kit.samples && this._sample(kit, id, time, vel, gain, m)) return;
    let out = this._outFor(kit);
    const g = SoundPad.velToGain(vel) * gain;
    if (g !== 1) {
      const node = this.ctx.createGain();
      node.gain.value = g;
      node.connect(out);
      out = node;
    }
    this.byId[id].play(time, out, v, m);
  }

  /** Instrument contract. Drums ignore duration (one-shots). */
  trigger(id, time, durSec, vel = SoundPad.DEFAULT_VEL) {
    if (!this.byId[id]) return;
    const m = this._mod(id);
    this._play(this.kit, this.v, id, time, vel, (this.kit.gain ?? 1) * m.gain, m);
    if (this.layer) {
      const lk = this.layer.kit;
      this._play(lk, this.layer.v, id, time, vel, (lk.gain ?? 1) * m.gain * Math.pow(10, this.p.layerLevel / 20), m);
    }
  }

  // --- Shared helpers ------------------------------------------------

  /** Soft-clip curve for saturation/drive (adds harmonics = "hardness"). */
  _driveCurve(k) {
    const key = "d" + k;
    if (!this.curves[key]) {
      const n = 1024, curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
      }
      this.curves[key] = curve;
    }
    return this.curves[key];
  }

  /** Stair-step curve: fewer amplitude levels = gritty "bit-crushed" sound. */
  _crushCurve(bits) {
    const key = "c" + bits;
    if (!this.curves[key]) {
      const n = 4096, levels = Math.pow(2, bits), curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = Math.round(x * levels) / levels;
      }
      this.curves[key] = curve;
    }
    return this.curves[key];
  }

  /** A filter frequency kept below Nyquist (a tuned-up hat must not break the filter). */
  _hz(f) {
    return Math.min(f, this.ctx.sampleRate * 0.45);
  }

  /**
   * Metallic tone: 6 detuned square oscillators through band/high-pass.
   * This is the core of realistic hats, ride and crash — a square wave's
   * rich harmonics, filtered high, give the clangy metal character.
   */
  _metal(t, out, { decay, bandpass, highpass, gain }, m) {
    const ctx = this.ctx;
    const fundamental = 40 * m.tn;
    const ratios = [2, 3, 4.16, 5.43, 6.79, 8.21];

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = this._hz(bandpass * m.tn);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = this._hz(highpass * m.tn);
    const g = ctx.createGain();
    const dur = decay * m.dc;

    const oscs = ratios.map((r) => {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = fundamental * r;
      o.connect(bp);
      return o;
    });
    bp.connect(hp).connect(g).connect(out);

    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    oscs.forEach((o) => { o.start(t); o.stop(t + dur + 0.02); });
  }

  // --- Voices (k = the kit's settings for this voice, m = the pad's tune / decay) --

  _kick(t, out, k, m) {
    const ctx = this.ctx, decay = k.decay * m.dc;
    // Body: sine with a fast, deep pitch drop, driven through saturation.
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(k.start * m.tn, t);
    osc.frequency.exponentialRampToValueAtTime(k.end * m.tn, t + k.sweep);
    const shaper = ctx.createWaveShaper();
    shaper.curve = this._driveCurve(k.drive);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(k.level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
    osc.connect(shaper).connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + decay);

    // Click transient for beater attack (the "hard" part of the front).
    if (!k.click) return;
    const click = ctx.createOscillator();
    click.type = "square";
    click.frequency.value = k.clickFreq * m.tn;
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(k.click, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + k.clickDecay);
    click.connect(cGain).connect(out);
    click.start(t);
    click.stop(t + k.clickDecay + 0.01);
  }

  _snare(t, out, s, m) {
    const ctx = this.ctx, toneDecay = s.toneDecay * m.dc, noiseDecay = s.noiseDecay * m.dc;
    // Tuned two-oscillator body for weight and pitch.
    s.tones.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = f * m.tn;
      const g = ctx.createGain();
      g.gain.setValueAtTime(s.toneLevels[idx] ?? 0.4, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + toneDecay);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + toneDecay + 0.01);
    });

    // Bright noise snap = the snare wires.
    const noise = this.engine.noiseSource();
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = this._hz(s.hp * m.tn);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = this._hz(s.bp * m.tn);
    bp.Q.value = s.bpQ;
    const g = ctx.createGain();
    g.gain.setValueAtTime(s.noise, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + noiseDecay);
    noise.connect(hp).connect(bp).connect(g).connect(out);
    noise.start(t);
    noise.stop(t + noiseDecay + 0.02);
  }

  _hat(t, out, h, decay, m) {
    this._metal(t, out, { decay, bandpass: h.bp, highpass: h.hp, gain: h.level }, m);
  }

  _ride(t, out, r, m) {
    // Longer metallic sustain plus a tonal "ping" bell.
    this._metal(t, out, { decay: r.decay, bandpass: r.bp, highpass: r.hp, gain: r.level }, m);
    const ctx = this.ctx, bd = 0.4 * m.dc;
    const bell = ctx.createOscillator();
    bell.type = "square";
    bell.frequency.value = r.bell * m.tn;
    const g = ctx.createGain();
    g.gain.setValueAtTime(r.bellLevel, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + bd);
    bell.connect(g).connect(out);
    bell.start(t);
    bell.stop(t + bd + 0.02);
  }

  _crash(t, out, c, m) {
    // Long metal wash + filtered noise splash.
    this._metal(t, out, { decay: c.decay, bandpass: c.bp, highpass: c.hp, gain: c.level }, m);
    const decay = c.decay * m.dc;
    const noise = this.engine.noiseSource();
    noise.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = this._hz(c.noiseHp * m.tn);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(c.noise, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay * 0.85);
    noise.connect(hp).connect(g).connect(out);
    noise.start(t);
    noise.stop(t + decay * 0.85 + 0.05);
  }

  _clap(t, out, c, m) {
    const ctx = this.ctx, tail = Math.max(0.035, c.tail * m.dc);
    // Three quick noise bursts give the characteristic clap flam.
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = this._hz(c.freq * m.tn);
    filter.Q.value = c.q;
    const gain = ctx.createGain();
    filter.connect(gain).connect(out);

    const noise = this.engine.noiseSource();
    noise.connect(filter);

    [0, 0.01, 0.02].forEach((o) => {
      gain.gain.setValueAtTime(c.level, t + o);
      gain.gain.exponentialRampToValueAtTime(0.03, t + o + 0.02);
    });
    gain.gain.setValueAtTime(c.level, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + tail);
    noise.start(t);
    noise.stop(t + tail + 0.02);
  }

  _tom(t, out, tm, freq, m) {
    const ctx = this.ctx, f = freq * m.tn, decay = tm.decay * m.dc;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f * tm.bend, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(tm.level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }

  _rim(t, out, r, m) {
    const ctx = this.ctx, decay = r.decay * m.dc;
    // Sharp "tick": short tonal blip + a tight noise click.
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = r.freq * m.tn;
    const og = ctx.createGain();
    og.gain.setValueAtTime(r.level, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + decay);
    osc.connect(og).connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.01);

    const noise = this.engine.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = this._hz(2000 * m.tn);
    bp.Q.value = 2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(r.noise, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + decay);
    noise.connect(bp).connect(ng).connect(out);
    noise.start(t);
    noise.stop(t + decay + 0.01);
  }

  _cowbell(t, out, c, m) {
    const ctx = this.ctx, decay = c.decay * m.dc;
    // Two square oscillators (classic 808 cowbell ratio) through bandpass.
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = this._hz(c.bp * m.tn);
    bp.Q.value = 1;
    const gain = ctx.createGain();
    bp.connect(gain).connect(out);

    c.freqs.forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = f * m.tn;
      osc.connect(bp);
      osc.start(t);
      osc.stop(t + decay + 0.03);
    });
    gain.gain.setValueAtTime(c.level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
  }
};

SoundPad.Instruments.register("drums", {
  label: "Drum Kit",
  editor: "DrumView",
  presets: SoundPad.DRUM_KITS,
  defaultPreset: "hard",
  params: SoundPad.DRUM_PARAMS,
  effectiveParams: (track) => SoundPad.drumParams(track.params),
  panel: { compact: true, collapsed: true },     // 38 controls: folded until you open it
  create: (engine, channel, preset, overrides) => new SoundPad.DrumKit(engine, channel, preset, overrides),
});
