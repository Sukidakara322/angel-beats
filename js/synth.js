/* ------------------------------------------------------------------
 * Sound Pad — Synth (one engine, many presets, fully editable) + note helpers
 *
 * Every pitched synth track uses this instrument. Its sound is a flat set of
 * controls (SYNTH_DEFAULTS) — the Sound controls panel edits them, a
 * preset is just a starting point for them, and the track saves its own
 * changes on top (track.params). Three voice engines:
 *
 *   "sub"       analog / subtractive: 3 oscillators (wave, level, pitch,
 *               fine, unison voices, detune spread, stereo width) + sub
 *               sine + noise → drive → filter (low / high / band-pass with
 *               cutoff, resonance, key tracking and its own ADSR envelope)
 *               → amp ADSR. Bass, leads, pads, plucks, FX.
 *   "fm"        2-operator FM (+ optional "tine" modulator): electric
 *               piano, bells, mallets, glassy pads.
 *   "additive"  stacked sine partials: organ.
 * On top of every engine: the filter (off by default for FM / organ), amp
 * envelope, pitch drop, vibrato, an LFO (→ cutoff / volume / pan / pitch,
 * free or synced to the tempo), glide (portamento) and mono mode.
 *
 * Built-in presets are written in the older nested form (osc / filter /
 * amp objects, see below) and turned into the flat controls by synthFlat();
 * newer presets and your own ("My sounds") carry the flat controls directly
 * (`flat: { … }`). Your own presets are kept by SoundPad.SynthUser (in the
 * storage folder, js/store.js).
 *
 *   gain:  loudness trim, MEASURED: on a standard phrase (bass / lead line, 4-note
 *          pad / keys chords) every preset hits its category's loudness at 0 dB —
 *          Bass −13.5, Lead / Keys −16, Pad / FX −17 LUFS (stem, before the master trim)
 *   base:  MIDI note the playable keyboard starts on
 *
 * Every note is its own voice (fully polyphonic) unless Mono is on.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

// --- Musical helpers ------------------------------------------------
SoundPad.NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
SoundPad.midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
SoundPad.midiName = (m) => SoundPad.NAMES[m % 12] + (Math.floor(m / 12) - 1);
SoundPad.isNatural = (m) => !SoundPad.NAMES[m % 12].includes("#");

// --- Presets ----------------------------------------------------------
// Filter "from"/"to" are multiples of the note frequency when keyTrack
// is true, otherwise Hz. time: "note" = sweep across the whole note.
SoundPad.SYNTH_PRESETS = [
  // ---- Bass ----
  {
    id: "growl-bass", name: "Growl Bass", category: "Bass", base: 28, engine: "sub", gain: 0.891,
    osc: [{ type: "sawtooth", gain: 0.55 }, { type: "square", gain: 0.25, detune: -8 }],
    sub: 0.7, drive: 6,
    filter: { type: "lowpass", q: 6, from: 9, to: 2.2, time: 0.14, keyTrack: true, min: 180, max: 4500 },
    amp: { a: 0.008, d: 0.12, s: 0.58, r: 0.06 },
  },
  {
    id: "sub-bass", name: "Sub Bass", category: "Bass", base: 28, engine: "sub", gain: 0.84,
    osc: [{ type: "sine", gain: 0.9 }, { type: "sine", gain: 0.12, octave: 1 }],
    drive: 1.5,
    amp: { a: 0.006, d: 0.2, s: 0.9, r: 0.08 },
  },
  {
    id: "808-bass", name: "808 Bass", category: "Bass", base: 28, engine: "sub", gain: 0.724,
    osc: [{ type: "sine", gain: 1 }],
    pitch: { from: 7, time: 0.07 }, drive: 4,
    amp: { a: 0.002, d: 1.4, s: 0.55, r: 0.3 },
  },
  {
    id: "reese-bass", name: "Reese Bass", category: "Bass", base: 28, engine: "sub", gain: 0.972,
    osc: [{ type: "sawtooth", gain: 0.5, unison: 2, spread: 24 }, { type: "sawtooth", gain: 0.25, octave: -1 }],
    sub: 0.4, drive: 3,
    filter: { type: "lowpass", q: 2, from: 700, to: 420, time: 0.4 },
    amp: { a: 0.01, d: 0.3, s: 0.9, r: 0.1 },
  },
  {
    id: "acid-bass", name: "Acid Bass", category: "Bass", base: 33, engine: "sub", gain: 0.758,
    osc: [{ type: "sawtooth", gain: 0.8 }],
    drive: 5,
    filter: { type: "lowpass", q: 14, from: 14, to: 1.6, time: 0.18, keyTrack: true, min: 120, max: 6000 },
    amp: { a: 0.003, d: 0.2, s: 0.7, r: 0.05 },
  },
  {
    id: "pluck-bass", name: "Pluck Bass", category: "Bass", base: 28, engine: "sub", gain: 2.047,
    osc: [{ type: "square", gain: 0.45 }, { type: "sawtooth", gain: 0.35, detune: 6 }],
    sub: 0.5,
    filter: { type: "lowpass", q: 4, from: 14, to: 1.2, time: 0.09, keyTrack: true, min: 120, max: 5000 },
    amp: { a: 0.002, d: 0.25, s: 0.2, r: 0.08 },
  },

  // ---- Lead ----
  {
    id: "saw-lead", name: "Saw Lead", category: "Lead", base: 60, engine: "sub", gain: 1.397,
    osc: [{ type: "sawtooth", gain: 0.5, unison: 2, spread: 14 }],
    filter: { type: "lowpass", q: 3, from: 9, to: 5, time: 0.3, keyTrack: true, max: 12000 },
    vibrato: { rate: 5.5, depth: 14, delay: 0.25 },
    amp: { a: 0.01, d: 0.2, s: 0.8, r: 0.15 },
  },
  {
    id: "square-lead", name: "Square Lead", category: "Lead", base: 60, engine: "sub", gain: 0.804,
    osc: [{ type: "square", gain: 0.5 }, { type: "square", gain: 0.2, octave: -1, detune: 4 }],
    filter: { type: "lowpass", q: 1, from: 7, to: 4, time: 0.25, keyTrack: true, max: 10000 },
    vibrato: { rate: 5.5, depth: 12, delay: 0.3 },
    amp: { a: 0.01, d: 0.15, s: 0.85, r: 0.12 },
  },
  {
    id: "supersaw", name: "Supersaw", category: "Lead", base: 60, engine: "sub", gain: 0.98,
    osc: [{ type: "sawtooth", gain: 0.7, unison: 7, spread: 34, stereo: 0.8 }],
    filter: { type: "lowpass", q: 0.8, from: 12, to: 8, time: 0.4, keyTrack: true, max: 14000 },
    amp: { a: 0.012, d: 0.3, s: 0.85, r: 0.3 },
  },
  {
    id: "whistle-lead", name: "Whistle Lead", category: "Lead", base: 72, engine: "sub", gain: 0.757,
    osc: [{ type: "sine", gain: 0.7 }, { type: "triangle", gain: 0.15, octave: 1 }],
    vibrato: { rate: 5, depth: 20, delay: 0.2 },
    amp: { a: 0.04, d: 0.1, s: 0.9, r: 0.2 },
  },

  // ---- Pad ----
  {
    id: "warm-pad", name: "Warm Pad", category: "Pad", base: 48, engine: "sub", gain: 0.545,
    osc: [{ type: "sawtooth", gain: 0.55, unison: 3, spread: 22, stereo: 0.7 }, { type: "triangle", gain: 0.3, octave: -1 }],
    filter: { type: "lowpass", q: 0.7, from: 1.5, to: 5, time: 1.4, keyTrack: true, min: 200, max: 8000 },
    amp: { a: 0.6, d: 1, s: 0.8, r: 1.2 },
  },
  {
    id: "dark-pad", name: "Dark Pad", category: "Pad", base: 48, engine: "sub", gain: 0.532,
    osc: [{ type: "triangle", gain: 0.5, unison: 2, spread: 12, stereo: 0.6 }, { type: "sawtooth", gain: 0.25, octave: -1 }],
    filter: { type: "lowpass", q: 1.5, from: 350, to: 1100, time: 2.5 },
    amp: { a: 1, d: 1, s: 0.9, r: 1.6 },
  },
  {
    id: "strings", name: "String Ensemble", category: "Pad", base: 55, engine: "sub", gain: 0.64,
    osc: [{ type: "sawtooth", gain: 0.6, unison: 5, spread: 18, stereo: 0.8 }],
    filter: { type: "lowpass", q: 0.5, from: 3.5, to: 3, time: 0.5, keyTrack: true, max: 9000 },
    vibrato: { rate: 5, depth: 7, delay: 0.3 },
    amp: { a: 0.25, d: 0.5, s: 0.9, r: 0.6 },
  },
  {
    id: "glass-pad", name: "Glass Pad", category: "Pad", base: 60, engine: "fm", gain: 0.495,
    fm: { ratio: 2, index: 1.4, indexEnd: 0.6, indexTime: 1.5, detune: 7 },
    amp: { a: 0.4, d: 1, s: 0.7, r: 1.5 },
  },

  // ---- Keys & plucks ----
  {
    id: "e-piano", name: "Electric Piano", category: "Keys", base: 60, engine: "fm", gain: 0.447,
    fm: { ratio: 1, index: 2.2, indexEnd: 0.25, indexTime: 1.2, velIndex: true, tine: { ratio: 14, index: 0.5, time: 0.06 } },
    amp: { a: 0.002, d: 2, s: 0.25, r: 0.35 },
  },
  {
    id: "soft-keys", name: "Soft Keys", category: "Keys", base: 60, engine: "sub", gain: 0.864,
    osc: [{ type: "triangle", gain: 0.6 }, { type: "sine", gain: 0.25, octave: 1 }, { type: "sawtooth", gain: 0.06, detune: 3 }],
    filter: { type: "lowpass", q: 0.5, from: 12, to: 3, time: 0.6, keyTrack: true, max: 9000 },
    amp: { a: 0.003, d: 1.6, s: 0.15, r: 0.3 },
  },
  {
    id: "organ", name: "Organ", category: "Keys", base: 60, engine: "additive", gain: 0.574,
    partials: [[0.5, 0.6], [1, 0.8], [2, 0.6], [3, 0.3], [4, 0.35], [6, 0.12], [8, 0.18]],
    vibrato: { rate: 6.5, depth: 6, delay: 0 },
    amp: { a: 0.005, d: 0.05, s: 1, r: 0.06 },
  },
  {
    id: "bell", name: "Bell", category: "Keys", base: 72, engine: "fm", gain: 0.304,
    fm: { ratio: 3.5, index: 5, indexEnd: 0.05, indexTime: 2.5 },
    amp: { a: 0.001, d: 3.5, s: 0, r: 1.2 },
  },
  {
    id: "mallet", name: "Mallet", category: "Keys", base: 60, engine: "fm", gain: 0.673,
    fm: { ratio: 4, index: 3, indexEnd: 0.05, indexTime: 0.08 },
    amp: { a: 0.001, d: 0.6, s: 0, r: 0.2 },
  },
  {
    id: "pluck", name: "Pluck", category: "Keys", base: 60, engine: "sub", gain: 1.4,
    osc: [{ type: "sawtooth", gain: 0.5 }, { type: "square", gain: 0.25, detune: 7 }],
    filter: { type: "lowpass", q: 2, from: 16, to: 1.2, time: 0.12, keyTrack: true, max: 12000 },
    amp: { a: 0.002, d: 0.35, s: 0, r: 0.1 },
  },

  // ---- FX ----
  {
    id: "riser", name: "Noise Riser", category: "FX", base: 60, engine: "sub", gain: 1.515, minDur: 0.5,
    osc: [{ type: "sawtooth", gain: 0.12 }], noise: 0.9,
    filter: { type: "bandpass", q: 2.5, from: 300, to: 9000, time: "note" },
    pitch: { from: -12, time: "note" },
    amp: { a: "note", d: 0.1, s: 1, r: 0.1 },
  },
  {
    id: "downlifter", name: "Downlifter", category: "FX", base: 60, engine: "sub", gain: 0.721, minDur: 0.5,
    noise: 1,
    filter: { type: "lowpass", q: 4, from: 9000, to: 150, time: "note" },
    amp: { a: 0.01, d: 0.1, s: 1, r: 0.3 },
  },
];

// Newer presets: the flat controls directly (gain measured like the ones above).
SoundPad.SYNTH_PRESETS.push(
  {
    id: "wobble-bass", name: "Wobble Bass", category: "Bass", base: 28, gain: 0.653,
    flat: { o1Wave: "sawtooth", o1Level: 0.55, o2Wave: "square", o2Level: 0.3, o2Pitch: -12, sub: 0.6, drive: 4,
      fType: "lowpass", fCut: 320, fRes: 7, fKey: 0, fEnv: 0, lTarget: "cutoff", lSync: "1/8", lDepth: 0.55,
      aA: 0.005, aD: 0.1, aS: 1, aR: 0.08, mono: true },
  },
  {
    id: "808-glide", name: "808 Glide", category: "Bass", base: 28, gain: 0.741,
    flat: { o1Wave: "sine", o1Level: 1, drive: 6, pDrop: 12, pTime: 0.05, glide: 70, mono: true,
      aA: 0.002, aD: 1.6, aS: 0.5, aR: 0.25 },
  },
  {
    id: "glide-lead", name: "Glide Lead", category: "Lead", base: 60, gain: 1.202,
    flat: { o1Wave: "sawtooth", o1Level: 0.5, o1Voices: 2, o1Spread: 10, o2Wave: "square", o2Level: 0.2, o2Pitch: -12,
      fType: "lowpass", fCut: 2100, fRes: 2.5, fKey: 1, fEnv: 1.2, fA: 0, fD: 0.35, fS: 0.3, fR: 0.2,
      vRate: 5.5, vDepth: 16, vDelay: 0.3, glide: 90, mono: true, aA: 0.006, aD: 0.2, aS: 0.85, aR: 0.12 },
  },
  {
    id: "chip-lead", name: "Chip Lead", category: "Lead", base: 72, gain: 1.023,
    flat: { o1Wave: "square", o1Level: 0.5, vRate: 7, vDepth: 28, vDelay: 0.15, aA: 0.002, aD: 0.12, aS: 0.7, aR: 0.04 },
  },
  {
    id: "sweep-pad", name: "Sweep Pad", category: "Pad", base: 48, gain: 0.501,
    flat: { o1Wave: "sawtooth", o1Level: 0.55, o1Voices: 4, o1Spread: 20, o1Width: 0.9, o2Wave: "triangle", o2Level: 0.3, o2Pitch: -12,
      fType: "lowpass", fCut: 900, fRes: 4, fKey: 0, lTarget: "cutoff", lSync: "free", lRate: 0.12, lDepth: 0.5,
      aA: 0.8, aD: 1, aS: 0.85, aR: 1.6 },
  },
  {
    id: "brass-stab", name: "Brass Stab", category: "Keys", base: 55, gain: 0.708,
    flat: { o1Wave: "sawtooth", o1Level: 0.6, o1Voices: 3, o1Spread: 12, o1Width: 0.5,
      fType: "lowpass", fCut: 520, fRes: 1.5, fKey: 1, fEnv: 2.4, fA: 0.04, fD: 0.35, fS: 0.35, fR: 0.2,
      aA: 0.02, aD: 0.3, aS: 0.8, aR: 0.15 },
  },
  {
    id: "vibe-keys", name: "Vibe Keys", category: "Keys", base: 60, gain: 0.794,
    flat: { o1Wave: "sine", o1Level: 0.7, o2Wave: "triangle", o2Level: 0.2, o2Pitch: 12,
      lTarget: "volume", lSync: "free", lRate: 5, lDepth: 0.4, aA: 0.002, aD: 1.6, aS: 0.2, aR: 0.4 },
  },
  {
    id: "arp-pluck", name: "Arp Pluck", category: "Keys", base: 60, gain: 1.274,
    flat: { o1Wave: "square", o1Level: 0.45, o2Wave: "sawtooth", o2Level: 0.35, o2Fine: 7,
      fType: "lowpass", fCut: 400, fRes: 3, fKey: 1, fEnv: 3.5, fA: 0, fD: 0.16, fS: 0, fR: 0.16,
      aA: 0.002, aD: 0.28, aS: 0, aR: 0.1 },
  },
);

// More sounds (flat controls). gain = measured level trim (see the header), 1 until calibrated.
(() => {
  const S = (id, name, category, base, gain, flat) => ({ id, name, category, base, gain, flat });
  SoundPad.SYNTH_PRESETS.push(
    // ---- Bass ----
    S("fat-mono-bass", "Fat Mono Bass", "Bass", 28, 1.698, { o1Wave: "sawtooth", o1Level: 0.55, o2Wave: "square", o2Level: 0.35, o2Pitch: -12, o2Fine: -6,
      fType: "lowpass", fCut: 600, fRes: 3, fKey: 0.5, fEnv: 2, fD: 0.25, fS: 0.2, fR: 0.2, mono: true, glide: 30, aA: 0.004, aD: 0.2, aS: 0.85, aR: 0.08 }),
    S("rubber-bass", "Rubber Bass", "Bass", 28, 1.496, { o1Wave: "square", o1Level: 0.5, sub: 0.6, fType: "lowpass", fCut: 480, fRes: 4, fKey: 0.6,
      fEnv: 1.6, fD: 0.18, fS: 0.3, fR: 0.15, aA: 0.003, aD: 0.25, aS: 0.6, aR: 0.08 }),
    S("organ-bass", "Organ Bass", "Bass", 28, 1.396, { engine: "additive", partials: [[0.5, 0.45], [1, 1], [2, 0.35], [3, 0.12]], aA: 0.004, aD: 0.08, aS: 1, aR: 0.06 }),
    S("fm-bass", "FM Bass", "Bass", 28, 1.047, { engine: "fm", fmRatio: 1, fmIndex: 3.5, fmIndexEnd: 0.8, fmTime: 0.3, fmVel: true, aA: 0.002, aD: 0.4, aS: 0.7, aR: 0.08 }),
    S("dist-saw-bass", "Distorted Saw Bass", "Bass", 28, 0.785, { o1Wave: "sawtooth", o1Level: 0.55, o1Voices: 2, o1Spread: 12, sub: 0.4, drive: 9,
      fType: "lowpass", fCut: 1800, fRes: 2, fKey: 0.3, aA: 0.004, aD: 0.2, aS: 0.9, aR: 0.08 }),
    S("talking-bass", "Talking Bass", "Bass", 28, 2.239, { o1Wave: "sawtooth", o1Level: 0.6, o2Wave: "square", o2Level: 0.3, sub: 0.5, drive: 3,
      fType: "bandpass", fCut: 700, fRes: 8, fKey: 0, lTarget: "cutoff", lSync: "1/16", lDepth: 0.6, mono: true, aA: 0.004, aD: 0.1, aS: 1, aR: 0.08 }),
    S("synthwave-bass", "Synthwave Bass", "Bass", 28, 1.884, { o1Wave: "sawtooth", o1Level: 0.5, o2Wave: "sawtooth", o2Level: 0.4, o2Fine: 9,
      fType: "lowpass", fCut: 350, fRes: 3, fKey: 1, fEnv: 2.5, fD: 0.15, fS: 0.2, fR: 0.1, aA: 0.002, aD: 0.2, aS: 0.5, aR: 0.06 }),
    S("detuned-sub", "Detuned Sub", "Bass", 28, 0.804, { o1Wave: "sine", o1Level: 0.9, o2Wave: "triangle", o2Level: 0.25, o2Pitch: 12, o2Voices: 2, o2Spread: 18,
      drive: 2, aA: 0.005, aD: 0.3, aS: 0.9, aR: 0.1 }),
    // ---- Lead ----
    S("fifth-lead", "Fifth Lead", "Lead", 60, 1.096, { o1Wave: "sawtooth", o1Level: 0.5, o2Wave: "sawtooth", o2Level: 0.35, o2Pitch: 7,
      fType: "lowpass", fCut: 2500, fRes: 2, fKey: 1, vRate: 5.5, vDepth: 12, vDelay: 0.3, aA: 0.008, aD: 0.2, aS: 0.85, aR: 0.15 }),
    S("screamer-lead", "Screamer Lead", "Lead", 60, 0.495, { o1Wave: "sawtooth", o1Level: 0.55, o1Voices: 3, o1Spread: 14, drive: 6,
      fType: "lowpass", fCut: 3000, fRes: 4, fKey: 0.5, vRate: 6, vDepth: 18, vDelay: 0.2, mono: true, glide: 40, aA: 0.005, aD: 0.2, aS: 0.9, aR: 0.12 }),
    S("soft-sine-lead", "Soft Sine Lead", "Lead", 72, 0.653, { o1Wave: "sine", o1Level: 0.8, o2Wave: "triangle", o2Level: 0.15, o2Pitch: 12,
      vRate: 5, vDepth: 14, vDelay: 0.35, aA: 0.03, aD: 0.2, aS: 0.9, aR: 0.25 }),
    S("fm-lead", "FM Lead", "Lead", 60, 0.437, { engine: "fm", fmRatio: 2, fmIndex: 2.5, fmIndexEnd: 1.6, fmTime: 0.5, vRate: 5.5, vDepth: 10, vDelay: 0.3,
      aA: 0.005, aD: 0.2, aS: 0.85, aR: 0.15 }),
    S("pulse-lead", "Pulse Lead", "Lead", 60, 0.822, { o1Wave: "square", o1Level: 0.5, o1Voices: 2, o1Spread: 18, o1Width: 0.5,
      fType: "lowpass", fCut: 1500, fRes: 2, fKey: 1, fEnv: 1.5, fD: 0.3, fS: 0.4, fR: 0.2, aA: 0.005, aD: 0.2, aS: 0.85, aR: 0.12 }),
    S("portamento-saw", "Portamento Saw", "Lead", 60, 1.189, { o1Wave: "sawtooth", o1Level: 0.55, fType: "lowpass", fCut: 2800, fRes: 3, fKey: 1,
      mono: true, glide: 120, vRate: 5.5, vDepth: 10, vDelay: 0.4, aA: 0.006, aD: 0.2, aS: 0.9, aR: 0.12 }),
    S("retro-square", "Retro Square", "Lead", 72, 0.989, { o1Wave: "square", o1Level: 0.45, o2Wave: "square", o2Level: 0.2, o2Pitch: -12,
      vRate: 7.5, vDepth: 22, vDelay: 0.1, aA: 0.002, aD: 0.1, aS: 0.75, aR: 0.05 }),
    // ---- Pad ----
    S("choir-pad", "Choir Pad", "Pad", 55, 1.479, { o1Wave: "sawtooth", o1Level: 0.5, o1Voices: 3, o1Spread: 12, o1Width: 0.8, o2Wave: "triangle", o2Level: 0.4,
      fType: "bandpass", fCut: 1100, fRes: 1.5, fKey: 0.4, vRate: 5, vDepth: 6, vDelay: 0.4, aA: 0.5, aD: 0.8, aS: 0.85, aR: 1.2 }),
    S("evolving-pad", "Evolving Pad", "Pad", 48, 0.724, { o1Wave: "sawtooth", o1Level: 0.5, o1Voices: 5, o1Spread: 22, o1Width: 1,
      fType: "lowpass", fCut: 1200, fRes: 3, fKey: 0, lTarget: "cutoff", lSync: "free", lRate: 0.08, lDepth: 0.6, aA: 1.2, aD: 1, aS: 0.9, aR: 2 }),
    S("bright-pad", "Bright Pad", "Pad", 55, 0.692, { o1Wave: "sawtooth", o1Level: 0.5, o1Voices: 5, o1Spread: 26, o1Width: 1,
      fType: "lowpass", fCut: 6000, fRes: 0.7, fKey: 0, aA: 0.3, aD: 0.8, aS: 0.9, aR: 1 }),
    S("ambient-pad", "Ambient Pad", "Pad", 55, 0.49, { o1Wave: "triangle", o1Level: 0.55, o1Voices: 3, o1Spread: 14, o1Width: 0.8, o2Wave: "sine", o2Level: 0.25, o2Pitch: 12,
      fType: "lowpass", fCut: 1500, fRes: 0.8, fKey: 0, aA: 1.5, aD: 1, aS: 0.9, aR: 3 }),
    S("pwm-pad", "Pulse Pad", "Pad", 48, 0.442, { o1Wave: "square", o1Level: 0.45, o1Voices: 4, o1Spread: 15, o1Width: 0.8,
      fType: "lowpass", fCut: 2200, fRes: 1, fKey: 0.3, lTarget: "pan", lSync: "free", lRate: 0.25, lDepth: 0.5, aA: 0.6, aD: 1, aS: 0.85, aR: 1.4 }),
    S("glass-bells-pad", "Glass Bells Pad", "Pad", 60, 0.412, { engine: "fm", fmRatio: 3, fmIndex: 1, fmIndexEnd: 0.4, fmTime: 2, fmDetune: 9, aA: 0.5, aD: 1.5, aS: 0.7, aR: 2 }),
    S("dark-drone", "Dark Drone", "Pad", 36, 0.646, { o1Wave: "sawtooth", o1Level: 0.5, o1Pitch: -12, o2Wave: "sawtooth", o2Level: 0.45, o2Fine: 14,
      fType: "lowpass", fCut: 300, fRes: 3, fKey: 0, lTarget: "cutoff", lSync: "free", lRate: 0.05, lDepth: 0.5, aA: 2, aD: 1, aS: 1, aR: 3 }),
    S("space-pad", "Space Pad", "Pad", 55, 0.733, { o1Wave: "sawtooth", o1Level: 0.45, o1Voices: 3, o1Spread: 20, o1Width: 1, noise: 0.12,
      fType: "lowpass", fCut: 2000, fRes: 2, fKey: 0, lTarget: "cutoff", lSync: "1/1", lDepth: 0.4, aA: 1, aD: 1, aS: 0.85, aR: 2.5 }),
    // ---- Keys ----
    S("funky-clav", "Funky Clav", "Keys", 60, 1.567, { o1Wave: "square", o1Level: 0.45, o2Wave: "sawtooth", o2Level: 0.3, o2Pitch: 12,
      fType: "highpass", fCut: 350, fRes: 2, fKey: 0.5, aA: 0.001, aD: 0.35, aS: 0.15, aR: 0.06 }),
    S("toy-piano", "Toy Piano", "Keys", 72, 0.589, { engine: "fm", fmRatio: 7, fmIndex: 1.5, fmIndexEnd: 0.05, fmTime: 0.4, aA: 0.001, aD: 0.8, aS: 0, aR: 0.3 }),
    S("celesta", "Celesta", "Keys", 72, 0.525, { engine: "fm", fmRatio: 4.5, fmIndex: 0.8, fmIndexEnd: 0.05, fmTime: 1.2, aA: 0.001, aD: 1.8, aS: 0, aR: 0.8 }),
    S("marimba", "Marimba", "Keys", 60, 0.767, { engine: "fm", fmRatio: 4, fmIndex: 2, fmIndexEnd: 0.02, fmTime: 0.05, aA: 0.001, aD: 0.5, aS: 0, aR: 0.15 }),
    S("harpsichord", "Harpsichord", "Keys", 60, 1.884, { o1Wave: "sawtooth", o1Level: 0.45, o2Wave: "square", o2Level: 0.25, o2Pitch: 12,
      fType: "highpass", fCut: 400, fRes: 1, fKey: 0.5, aA: 0.001, aD: 0.9, aS: 0, aR: 0.25 }),
    S("soft-ep", "Soft EP", "Keys", 60, 0.407, { engine: "fm", fmRatio: 1, fmIndex: 1.2, fmIndexEnd: 0.15, fmTime: 1, fmVel: true, aA: 0.003, aD: 2.2, aS: 0.3, aR: 0.4 }),
    S("church-organ", "Church Organ", "Keys", 48, 0.631, { engine: "additive", partials: [[0.5, 0.7], [1, 1], [1.5, 0.3], [2, 0.8], [3, 0.5], [4, 0.45], [5, 0.2], [6, 0.25], [8, 0.3]],
      aA: 0.08, aD: 0.1, aS: 1, aR: 0.4 }),
    S("rock-organ", "Rock Organ", "Keys", 60, 0.335, { engine: "additive", partials: [[0.5, 0.8], [1, 0.9], [2, 0.7], [3, 0.4], [4, 0.3]], drive: 3,
      lTarget: "volume", lSync: "free", lRate: 6.2, lDepth: 0.25, aA: 0.004, aD: 0.05, aS: 1, aR: 0.08 }),
    // ---- Pluck ----
    S("kalimba", "Kalimba", "Pluck", 60, 0.631, { engine: "fm", fmRatio: 5, fmIndex: 2, fmIndexEnd: 0.01, fmTime: 0.08, aA: 0.001, aD: 0.9, aS: 0, aR: 0.3 }),
    S("harp-pluck", "Harp Pluck", "Pluck", 60, 1.096, { o1Wave: "triangle", o1Level: 0.6, o2Wave: "sine", o2Level: 0.25, o2Pitch: 12,
      fType: "lowpass", fCut: 1200, fRes: 0.8, fKey: 1, fEnv: 2, fD: 0.3, fS: 0, fR: 0.3, aA: 0.001, aD: 1.4, aS: 0, aR: 0.6 }),
    S("synth-guitar", "Synth Guitar", "Pluck", 52, 0.804, { o1Wave: "sawtooth", o1Level: 0.5, o2Wave: "square", o2Level: 0.25, o2Fine: 5, drive: 2,
      fType: "lowpass", fCut: 500, fRes: 2, fKey: 1, fEnv: 3, fD: 0.3, fS: 0.1, fR: 0.2, aA: 0.002, aD: 0.6, aS: 0.2, aR: 0.15 }),
    S("bright-pluck", "Bright Pluck", "Pluck", 60, 1.82, { o1Wave: "sawtooth", o1Level: 0.5, o1Voices: 3, o1Spread: 14, o1Width: 0.7,
      fType: "lowpass", fCut: 450, fRes: 2, fKey: 1, fEnv: 4, fD: 0.12, fS: 0, fR: 0.12, aA: 0.001, aD: 0.3, aS: 0, aR: 0.12 }),
    S("steel-drum", "Steel Drum", "Pluck", 60, 0.708, { engine: "fm", fmRatio: 1.5, fmIndex: 2, fmIndexEnd: 0.3, fmTime: 0.25, aA: 0.001, aD: 0.7, aS: 0, aR: 0.3 }),
    // ---- Orchestral ----
    S("brass-section", "Brass Section", "Orchestral", 55, 0.676, { o1Wave: "sawtooth", o1Level: 0.55, o1Voices: 3, o1Spread: 10, o1Width: 0.6,
      fType: "lowpass", fCut: 600, fRes: 1.2, fKey: 1, fEnv: 2, fA: 0.08, fD: 0.4, fS: 0.5, fR: 0.2, vRate: 5, vDepth: 6, vDelay: 0.4, aA: 0.05, aD: 0.3, aS: 0.85, aR: 0.2 }),
    S("legato-strings", "Legato Strings", "Orchestral", 55, 0.794, { o1Wave: "sawtooth", o1Level: 0.55, o1Voices: 6, o1Spread: 16, o1Width: 0.8,
      fType: "lowpass", fCut: 3500, fRes: 0.6, fKey: 0.4, vRate: 5.2, vDepth: 8, vDelay: 0.5, aA: 0.4, aD: 0.5, aS: 0.9, aR: 0.8 }),
    S("pizzicato", "Pizzicato", "Orchestral", 55, 1.66, { o1Wave: "triangle", o1Level: 0.5, o2Wave: "sawtooth", o2Level: 0.25,
      fType: "lowpass", fCut: 900, fRes: 1, fKey: 1, fEnv: 1.5, fD: 0.15, fS: 0, fR: 0.15, aA: 0.002, aD: 0.25, aS: 0, aR: 0.1 }),
    S("cello", "Cello", "Orchestral", 36, 1.585, { o1Wave: "sawtooth", o1Level: 0.55, o1Voices: 2, o1Spread: 8, fType: "lowpass", fCut: 1800, fRes: 1, fKey: 0.3,
      vRate: 5, vDepth: 12, vDelay: 0.35, aA: 0.15, aD: 0.3, aS: 0.9, aR: 0.4 }),
    S("flute", "Flute", "Orchestral", 72, 0.724, { o1Wave: "sine", o1Level: 0.75, o2Wave: "triangle", o2Level: 0.1, o2Pitch: 12, noise: 0.06,
      fType: "lowpass", fCut: 2500, fRes: 0.7, fKey: 0.5, vRate: 5, vDepth: 10, vDelay: 0.4, aA: 0.06, aD: 0.2, aS: 0.9, aR: 0.15 }),
    S("french-horn", "French Horn", "Orchestral", 48, 0.966, { o1Wave: "sawtooth", o1Level: 0.45, o2Wave: "triangle", o2Level: 0.35,
      fType: "lowpass", fCut: 1100, fRes: 0.8, fKey: 0.6, vRate: 4.5, vDepth: 5, vDelay: 0.5, aA: 0.1, aD: 0.4, aS: 0.85, aR: 0.3 }),
    // ---- FX ----
    S("laser-zap", "Laser Zap", "FX", 72, 1.884, { o1Wave: "sine", o1Level: 0.8, pDrop: 36, pTime: 0.25, aA: 0.001, aD: 0.25, aS: 0, aR: 0.05 }),
    S("wind", "Wind", "FX", 60, 2.917, { o1Wave: "off", noise: 1, fType: "bandpass", fCut: 800, fRes: 3, fKey: 0, lTarget: "cutoff", lSync: "free", lRate: 0.2, lDepth: 0.7,
      aA: 0.5, aD: 0.5, aS: 1, aR: 1, minDur: 0.5 }),
    S("sweep-up", "Sweep Up", "FX", 60, 1.274, { o1Wave: "sawtooth", o1Level: 0.35, o1Voices: 3, o1Spread: 25, noise: 0.5,
      fType: "lowpass", fCut: 9000, fRes: 3, fKey: 0, fEnv: -5, fNote: true, fS: 0, aNote: true, aS: 1, aR: 0.1, minDur: 0.5 }),
    S("impact-boom", "Impact Boom", "FX", 36, 0.966, { o1Wave: "sine", o1Level: 1, pDrop: 24, pTime: 0.6, noise: 0.3, drive: 3,
      fType: "lowpass", fCut: 2500, fRes: 0.7, fKey: 0, fEnv: -2, fD: 0.5, aA: 0.001, aD: 1.6, aS: 0, aR: 0.4 }),
    S("siren", "Siren", "FX", 60, 0.881, { o1Wave: "square", o1Level: 0.4, lTarget: "pitch", lSync: "free", lRate: 0.6, lDepth: 0.5, aA: 0.05, aD: 0.1, aS: 1, aR: 0.2 }),
    S("robot-blips", "Robot Blips", "FX", 72, 0.977, { o1Wave: "square", o1Level: 0.4, lTarget: "pitch", lSync: "1/16", lDepth: 0.3, aA: 0.002, aD: 0.1, aS: 0.9, aR: 0.05 }),
  );
})();

SoundPad.synthPreset = (id) =>
  SoundPad.SYNTH_PRESETS.find((p) => p.id === id) || SoundPad.SYNTH_PRESETS[0];

// --- The flat controls --------------------------------------------------

SoundPad.SYNTH_WAVES = [["sawtooth", "Saw"], ["square", "Square"], ["triangle", "Triangle"], ["sine", "Sine"], ["off", "Off"]];
SoundPad.SYNTH_SYNC = [["free", "Free (Hz)"], ["1/1", "1 bar"], ["1/2", "1/2"], ["1/4", "1/4"], ["1/8", "1/8"], ["1/8t", "1/8 triplet"], ["1/16", "1/16"]];
SoundPad.SYNTH_SYNC_BEATS = { "1/1": 4, "1/2": 2, "1/4": 1, "1/8": 0.5, "1/8t": 1 / 3, "1/16": 0.25 };
SoundPad.ORGAN_PARTIALS = [[0.5, 0.6], [1, 0.8], [2, 0.6], [3, 0.3], [4, 0.35], [6, 0.12], [8, 0.18]];

/**
 * Every control (seconds, Hz, semitones…). Hidden ones (no slider) carry
 * what a preset needs that you rarely touch: gain (measured level trim),
 * base (keyboard), fMin / fMax (cutoff limits), aNote / fNote / pNote
 * ("the attack / filter sweep / pitch move lasts the whole note"), partials, tine.
 */
SoundPad.SYNTH_DEFAULTS = {
  engine: "sub", level: 0, mono: false, glide: 0,
  o1Wave: "sawtooth", o1Level: 0.5, o1Pitch: 0, o1Fine: 0, o1Voices: 1, o1Spread: 0, o1Width: 0,
  o2Wave: "off", o2Level: 0.5, o2Pitch: 0, o2Fine: 0, o2Voices: 1, o2Spread: 0, o2Width: 0,
  o3Wave: "off", o3Level: 0.5, o3Pitch: 0, o3Fine: 0, o3Voices: 1, o3Spread: 0, o3Width: 0,
  sub: 0, noise: 0, drive: 0,
  fmRatio: 1, fmIndex: 2, fmIndexEnd: 0.3, fmTime: 1, fmDetune: 0, fmVel: false, tRatio: 14, tIndex: 0, tTime: 0.06,
  fType: "off", fCut: 2000, fRes: 0.7, fKey: 0, fEnv: 0, fA: 0, fD: 0.3, fS: 0, fR: 0.3,
  aA: 0.005, aD: 0.1, aS: 1, aR: 0.05,
  pDrop: 0, pTime: 0.07,
  vRate: 5.5, vDepth: 0, vDelay: 0.25,
  lTarget: "off", lSync: "free", lRate: 4, lDepth: 0.4,
  // hidden
  gain: 1, base: 60, minDur: 0, fMin: 20, fMax: 18000, aNote: false, fNote: false, pNote: false, partials: null,
};

const C4 = 261.6256;      // key tracking reference: the cutoff you set is the cutoff at C4

/** A preset → its flat controls (cached: presets don't change). */
SoundPad.synthFlat = (pr) => {
  if (pr._flat) return pr._flat;
  const D = SoundPad.SYNTH_DEFAULTS;
  let f;
  if (pr.flat) {
    f = { ...D, ...pr.flat, gain: pr.flat.gain ?? pr.gain ?? 1, base: pr.flat.base ?? pr.base ?? 60 };
  } else {
    f = { ...D, engine: pr.engine || "sub", gain: pr.gain ?? 1, base: pr.base ?? 60, minDur: pr.minDur || 0 };
    ["o1", "o2", "o3"].forEach((k, i) => {
      const o = (pr.osc || [])[i];
      if (!o) { f[k + "Wave"] = "off"; return; }
      Object.assign(f, {
        [k + "Wave"]: o.type || "sawtooth", [k + "Level"]: o.gain ?? 0.5,
        [k + "Pitch"]: 12 * (o.octave || 0) + (o.semi || 0), [k + "Fine"]: o.detune || 0,
        [k + "Voices"]: o.unison || 1, [k + "Spread"]: o.spread || 0, [k + "Width"]: o.stereo || 0,
      });
    });
    f.sub = pr.sub || 0;
    f.noise = pr.noise || 0;
    f.drive = pr.drive || 0;
    const fl = pr.filter;
    if (fl) {
      const to = fl.to ?? fl.from;
      Object.assign(f, {
        fType: fl.type || "lowpass", fRes: fl.q ?? 0.7, fKey: fl.keyTrack ? 1 : 0,
        fCut: fl.keyTrack ? to * C4 : to, fEnv: Math.log2(fl.from / to),
        fA: 0, fS: 0, fNote: fl.time === "note", fMin: fl.min ?? 20, fMax: fl.max ?? 18000,
      });
      f.fD = fl.time === "note" ? 1 : fl.time ?? 0.1;
      f.fR = f.fD;
    }
    const a = pr.amp || {};
    Object.assign(f, { aA: a.a === "note" ? 0.005 : a.a ?? 0.005, aNote: a.a === "note", aD: a.d ?? 0.1, aS: a.s ?? 1, aR: a.r ?? 0.05 });
    if (pr.vibrato) Object.assign(f, { vRate: pr.vibrato.rate, vDepth: pr.vibrato.depth, vDelay: pr.vibrato.delay || 0 });
    if (pr.pitch) Object.assign(f, { pDrop: pr.pitch.from, pTime: pr.pitch.time === "note" ? 0.1 : pr.pitch.time, pNote: pr.pitch.time === "note" });
    if (pr.fm) {
      const m = pr.fm;
      Object.assign(f, { fmRatio: m.ratio, fmIndex: m.index, fmIndexEnd: m.indexEnd ?? m.index, fmTime: m.indexTime ?? 1, fmDetune: m.detune || 0, fmVel: !!m.velIndex });
      if (m.tine) Object.assign(f, { tRatio: m.tine.ratio, tIndex: m.tine.index, tTime: m.tine.time });
    }
    if (pr.partials) f.partials = pr.partials;
  }
  pr._flat = f;
  return f;
};

/** Preset + the track's own changes = what the synth plays. */
SoundPad.synthParams = (presetId, overrides) => ({ ...SoundPad.synthFlat(SoundPad.synthPreset(presetId)), ...(overrides || {}) });

/** The Sound controls for a synth track — only what its engine uses. */
SoundPad.synthSchema = (track) => {
  const p = SoundPad.synthParams(track.preset, track.params);
  const range = (group, id, label, min, max, step, unit, extra) => ({ group, id, label, type: "range", min, max, step, unit, ...extra });
  const s = [
    { group: "Voice", id: "engine", label: "Engine", type: "select", options: [["sub", "Analog"], ["fm", "FM"], ["additive", "Organ"]] },
    range("Voice", "level", "Level", -24, 12, 0.5, "dB"),
    { group: "Voice", id: "mono", label: "Mono", type: "toggle" },
    range("Voice", "glide", "Glide", 0, 1000, 5, "ms"),
  ];
  if (p.engine === "sub") {
    ["o1", "o2", "o3"].forEach((k, i) => {
      const g = `Osc ${i + 1}`;
      s.push({ group: g, id: k + "Wave", label: "Wave", type: "dropdown", options: SoundPad.SYNTH_WAVES });
      if (p[k + "Wave"] === "off") return;
      s.push(
        range(g, k + "Level", "Level", 0, 1, 0.01, "%"),
        range(g, k + "Pitch", "Pitch", -24, 24, 1, "st"),
        range(g, k + "Fine", "Fine", -50, 50, 1, "ct"),
        range(g, k + "Voices", "Unison", 1, 8, 1, ""),
        range(g, k + "Spread", "Detune", 0, 60, 1, "ct"),
        range(g, k + "Width", "Width", 0, 1, 0.01, "%"),
      );
    });
    s.push(range("Mix", "sub", "Sub osc", 0, 1, 0.01, "%"), range("Mix", "noise", "Noise", 0, 1, 0.01, "%"), range("Mix", "drive", "Drive", 0, 12, 0.1, ""));
  } else if (p.engine === "fm") {
    s.push(
      range("FM", "fmRatio", "Ratio", 0.5, 12, 0.25, "x"),
      range("FM", "fmIndex", "Brightness", 0, 10, 0.1, ""),
      range("FM", "fmIndexEnd", "Bright end", 0, 10, 0.05, ""),
      range("FM", "fmTime", "Bright time", 0.01, 5, 0.01, "sec", { scale: "log" }),
      range("FM", "fmDetune", "Detune", 0, 30, 1, "ct"),
      range("FM", "tIndex", "Tine", 0, 2, 0.05, ""),
    );
  }
  s.push({ group: "Filter", id: "fType", label: "Type", type: "select", options: [["off", "Off"], ["lowpass", "LP"], ["highpass", "HP"], ["bandpass", "BP"]] });
  if (p.fType !== "off") {
    s.push(
      range("Filter", "fCut", "Cutoff", 20, 18000, 1, "Hz", { scale: "log" }),
      range("Filter", "fRes", "Resonance", 0.3, 20, 0.1, ""),
      range("Filter", "fKey", "Key track", 0, 1, 0.01, "%"),
      range("Filter", "fEnv", "Env amount", -8, 8, 0.1, "oct"),
      range("Filter env", "fA", "Attack", 0, 4, 0.001, "sec", { scale: "log" }),
      range("Filter env", "fD", "Decay", 0.005, 8, 0.001, "sec", { scale: "log" }),
      range("Filter env", "fS", "Sustain", 0, 1, 0.01, "%"),
      range("Filter env", "fR", "Release", 0.005, 8, 0.001, "sec", { scale: "log" }),
    );
  }
  s.push(
    range("Amp", "aA", "Attack", 0.001, 4, 0.001, "sec", { scale: "log" }),
    range("Amp", "aD", "Decay", 0.005, 8, 0.001, "sec", { scale: "log" }),
    range("Amp", "aS", "Sustain", 0, 1, 0.01, "%"),
    range("Amp", "aR", "Release", 0.005, 8, 0.001, "sec", { scale: "log" }),
    range("Pitch", "pDrop", "Drop", -24, 24, 1, "st"),
    range("Pitch", "pTime", "Drop time", 0.005, 2, 0.001, "sec", { scale: "log" }),
    range("Vibrato", "vDepth", "Depth", 0, 100, 1, "ct"),
    range("Vibrato", "vRate", "Rate", 0.5, 12, 0.1, "Hz"),
    range("Vibrato", "vDelay", "Delay", 0, 2, 0.01, "sec"),
    { group: "LFO", id: "lTarget", label: "Target", type: "dropdown", options: [["off", "Off"], ["cutoff", "Filter cutoff (wobble)"], ["volume", "Volume (tremolo)"], ["pan", "Pan (auto-pan)"], ["pitch", "Pitch (siren)"]] },
  );
  if (p.lTarget !== "off") {
    s.push({ group: "LFO", id: "lSync", label: "Sync", type: "dropdown", options: SoundPad.SYNTH_SYNC });
    if (p.lSync === "free") s.push(range("LFO", "lRate", "Rate", 0.05, 20, 0.01, "Hz", { scale: "log" }));
    s.push(range("LFO", "lDepth", "Depth", 0, 1, 0.01, "%"));
  }
  // Pictures you can drag: the filter's curve and both envelopes.
  const at = (group, item) => { const i = s.findIndex((x) => x.group === group); s.splice(i < 0 ? s.length : i + 1, 0, item); };
  if (p.fType !== "off") {
    at("Filter", { group: "Filter", type: "graph", kind: "filter", id: "g.filter", ids: { type: "fType", cut: "fCut", res: "fRes" } });
    if (p.fEnv) s.splice(s.findIndex((x) => x.group === "Filter env"), 0, { group: "Filter env", type: "graph", kind: "adsr", id: "g.fenv", label: "filter envelope", ids: { a: "fA", d: "fD", s: "fS", r: "fR" } });
  }
  s.splice(s.findIndex((x) => x.group === "Amp"), 0, { group: "Amp", type: "graph", kind: "adsr", id: "g.amp", label: "volume envelope", ids: { a: "aA", d: "aD", s: "aS", r: "aR" } });
  // Tab pages: what makes the sound · the filter · the envelopes · movement.
  const TABS = { Voice: "Sound", "Osc 1": "Sound", "Osc 2": "Sound", "Osc 3": "Sound", Mix: "Sound", FM: "Sound",
    Filter: "Filter", "Filter env": "Filter", Amp: "Envelopes", Pitch: "Envelopes", Vibrato: "Modulation", LFO: "Modulation" };
  return s.map((x) => ({ ...x, tab: TABS[x.group] || "Sound" }));
};

// --- Instrument -------------------------------------------------------
SoundPad.Synth = class Synth {
  constructor(engine, channel, presetId, overrides) {
    this.engine = engine;
    this.channel = channel || null;
    this.curves = {};
    this.last = null;            // the previous note { freq, voice } (glide / mono)
    this.presetId = presetId;
    this.overrides = overrides || {};
    this.p = SoundPad.synthParams(presetId, this.overrides);
  }

  get ctx() { return this.engine.ctx; }
  get out() { return this.channel ? this.channel.input : this.engine.master; }
  get preset() { return SoundPad.synthPreset(this.presetId); }

  setPreset(id) {
    this.presetId = id;
    this.overrides = {};
    this.p = SoundPad.synthParams(id, this.overrides);
  }

  /** The track's own changes on top of the preset — live, also while playing (next notes). */
  setParams(overrides) {
    this.overrides = overrides || {};
    this.p = SoundPad.synthParams(this.presetId, this.overrides);
  }

  /** Instrument contract: key is a MIDI note number. */
  trigger(midi, time, durSec, vel = SoundPad.DEFAULT_VEL) {
    const p = this.p;
    const dur = Math.max(p.minDur || 0.08, durSec);
    const freq = SoundPad.midiToFreq(midi);
    // Glide starts at the previous note's pitch — for a chord, the note before the chord
    // (its notes arrive one after another at the same time and must not glide from each other).
    const last = this.last;
    const sameTime = last && Math.abs(last.t - time) < 1e-4;
    const from = sameTime ? last.from : last ? last.freq : null;
    const v = {
      ctx: this.ctx, t: time, dur, freq, vel,
      peak: SoundPad.velToGain(vel) * (p.gain ?? 1) * Math.pow(10, (p.level || 0) / 20),
      from: p.glide > 0 && from ? from : null,
    };
    // Mono: the new note takes over — the previous voice fades out quickly.
    if (p.mono && last && last.voice && last.voice.stopAt > time) this._cut(last.voice, time);
    const voice = this._voice(p, v);
    this.last = { t: time, freq, from, voice };
  }

  _cut(voice, time) {
    const g = voice.amp.gain;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(time); else g.cancelScheduledValues(time);
    g.setTargetAtTime(0, time, 0.006);
    voice.sources.forEach((s) => { try { s.stop(time + 0.05); } catch { /* already stopped */ } });
  }

  // --- Building blocks ---------------------------------------------

  /** Amp envelope on a gain param; returns when the voice can be stopped. */
  _ampEnv(param, v, p) {
    const t = v.t, end = t + v.dur;
    const a = p.aNote ? v.dur * 0.9 : Math.max(0.001, Math.min(p.aA, v.dur));
    const s = p.aS, d = p.aD, r = p.aR;
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(v.peak, t + a);
    if (s < 1) param.setTargetAtTime(v.peak * s, t + a, Math.max(0.002, d / 4));
    const off = Math.max(end, t + a);
    param.setTargetAtTime(0, off, Math.max(0.002, r / 4));
    return off + r * 1.5 + 0.02;
  }

  /**
   * The filter, with its envelope as points on the cutoff in octaves
   * (attack → decay → sustain, release from wherever it is at note off),
   * joined by exponential ramps = straight lines in octaves.
   */
  _filter(p, v) {
    if (p.fType === "off") return null;
    const node = v.ctx.createBiquadFilter();
    node.type = p.fType;
    node.Q.value = p.fRes;
    const base = p.fCut * Math.pow(v.freq / C4, p.fKey || 0);
    const hz = (oct) => Math.min(p.fMax, Math.max(p.fMin, base * Math.pow(2, oct)), v.ctx.sampleRate * 0.45);
    const E = p.fEnv || 0, t = v.t;
    if (!E) { node.frequency.value = hz(0); return node; }
    const A = Math.max(0, p.fA), D = Math.max(0.001, p.fNote ? v.dur : p.fD), S = p.fS, R = Math.max(0.001, p.fR);
    // Envelope level (0…1) at a time after the note start, before the release.
    const level = (x) => (x < A ? x / A : x < A + D ? 1 + (S - 1) * ((x - A) / D) : S);
    const f = node.frequency, off = v.dur;
    f.setValueAtTime(hz(A > 0 ? 0 : E), t);
    if (A > 0) f.exponentialRampToValueAtTime(hz(E * level(Math.min(A, off))), t + Math.min(A, off));
    if (off > A) f.exponentialRampToValueAtTime(hz(E * level(Math.min(A + D, off))), t + Math.min(A + D, off));
    if (off > A + D) f.setValueAtTime(hz(E * S), t + off);
    f.exponentialRampToValueAtTime(hz(0), t + off + R);
    return node;
  }

  _shaper(k) {
    if (!this.curves[k]) {
      const n = 1024, curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
      }
      this.curves[k] = curve;
    }
    const s = this.ctx.createWaveShaper();
    s.curve = this.curves[k];
    return s;
  }

  /** Vibrato LFO (cents) shared by a voice's oscillators; null if its depth is 0. */
  _vibrato(p, v, sources) {
    if (!p.vDepth) return null;
    const lfo = v.ctx.createOscillator();
    lfo.frequency.value = p.vRate;
    const depth = v.ctx.createGain();
    depth.gain.setValueAtTime(0, v.t);
    depth.gain.linearRampToValueAtTime(p.vDepth, v.t + Math.max(0.01, p.vDelay || 0.01));
    lfo.connect(depth);
    sources.push(lfo);
    return depth;
  }

  /** The LFO's rate in Hz: its own, or synced to the tempo. */
  _lfoRate(p) {
    const beats = SoundPad.SYNTH_SYNC_BEATS[p.lSync];
    return beats ? this.engine.bpm / 60 / beats : p.lRate;
  }

  /** Pitch at the note start: a glide from the previous note, or the pitch drop. */
  _pitchEnv(p, v, param, freq) {
    if (v.from) {
      param.setValueAtTime(freq * (v.from / v.freq), v.t);
      param.exponentialRampToValueAtTime(freq, v.t + p.glide / 1000);
      return;
    }
    if (!p.pDrop) { param.value = freq; return; }
    const time = p.pNote ? v.dur : p.pTime;
    param.setValueAtTime(freq * Math.pow(2, p.pDrop / 12), v.t);
    param.exponentialRampToValueAtTime(freq, v.t + Math.max(0.002, time));
  }

  // --- The voice ---------------------------------------------------------

  /**
   * One note: source (engine) → pre → [drive] → [filter] → amp → [LFO: tremolo / auto-pan] → track.
   * Returns { amp, sources, stopAt } (mono mode cuts it when the next note starts).
   */
  _voice(p, v) {
    const ctx = v.ctx, sources = [];
    const amp = ctx.createGain();
    let tail = amp;
    // LFO (one per voice, starting with the note — a wobble restarts on every note).
    let lfo = null;
    if (p.lTarget !== "off" && p.lDepth > 0) {
      lfo = ctx.createOscillator();
      lfo.type = p.lTarget === "pan" || p.lTarget === "volume" ? "sine" : "triangle";
      lfo.frequency.value = this._lfoRate(p);
      sources.push(lfo);
      if (p.lTarget === "volume") {
        const trem = ctx.createGain();
        trem.gain.value = 1 - p.lDepth / 2;
        const d = ctx.createGain();
        d.gain.value = p.lDepth / 2;
        lfo.connect(d).connect(trem.gain);
        tail.connect(trem);
        tail = trem;
      } else if (p.lTarget === "pan" && ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        const d = ctx.createGain();
        d.gain.value = p.lDepth;
        lfo.connect(d).connect(pan.pan);
        tail.connect(pan);
        tail = pan;
      }
    }
    tail.connect(this.out);

    const pre = ctx.createGain();
    let node = pre;
    if (p.drive) { const sh = this._shaper(p.drive); node.connect(sh); node = sh; }
    const filt = this._filter(p, v);
    if (filt) {
      node.connect(filt);
      node = filt;
      if (lfo && p.lTarget === "cutoff") {
        const d = ctx.createGain();
        d.gain.value = p.lDepth * 2400;           // up to ±2 octaves
        lfo.connect(d).connect(filt.detune);
      }
    }
    node.connect(amp);

    const vib = this._vibrato(p, v, sources);
    let pitchLfo = null;
    if (lfo && p.lTarget === "pitch") {
      pitchLfo = ctx.createGain();
      pitchLfo.gain.value = p.lDepth * 1200;      // up to ±1 octave
      lfo.connect(pitchLfo);
    }
    const mod = (osc) => { if (vib) vib.connect(osc.detune); if (pitchLfo) pitchLfo.connect(osc.detune); };

    if (p.engine === "fm") this._fm(p, v, pre, sources, mod);
    else if (p.engine === "additive") this._additive(p, v, pre, sources, mod);
    else this._subtractive(p, v, pre, amp, sources, mod);

    const stop = this._ampEnv(amp.gain, v, p);
    sources.forEach((s) => { s.start(v.t); s.stop(stop); });
    return { amp, sources, stopAt: stop };
  }

  _subtractive(p, v, pre, amp, sources, mod) {
    const ctx = v.ctx;
    ["o1", "o2", "o3"].forEach((k) => {
      const type = p[k + "Wave"];
      if (!type || type === "off") return;
      const n = Math.max(1, Math.round(p[k + "Voices"] || 1));
      const f = v.freq * Math.pow(2, (p[k + "Pitch"] || 0) / 12);
      const spread = p[k + "Spread"] || 0, width = p[k + "Width"] || 0;
      for (let u = 0; u < n; u++) {
        const spreadPos = n > 1 ? u / (n - 1) - 0.5 : 0;     // -0.5 … 0.5
        const osc = ctx.createOscillator();
        osc.type = type;
        this._pitchEnv(p, v, osc.frequency, f);
        osc.detune.value = (p[k + "Fine"] || 0) + spreadPos * spread;
        mod(osc);
        const g = ctx.createGain();
        g.gain.value = (p[k + "Level"] ?? 0.5) / Math.sqrt(n);
        osc.connect(g);
        if (width && n > 1 && ctx.createStereoPanner) {
          const pan = ctx.createStereoPanner();
          pan.pan.value = spreadPos * 2 * width;
          g.connect(pan).connect(pre);
        } else {
          g.connect(pre);
        }
        sources.push(osc);
      }
    });

    if (p.sub) {   // clean sine an octave down, bypasses drive + filter
      const sub = ctx.createOscillator();
      sub.type = "sine";
      this._pitchEnv(p, v, sub.frequency, v.freq / 2);
      const g = ctx.createGain();
      g.gain.value = p.sub;
      sub.connect(g).connect(amp);
      sources.push(sub);
    }

    if (p.noise) {
      const src = this.engine.noiseSource();
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = p.noise;
      src.connect(g).connect(pre);
      sources.push(src);
    }
  }

  _fm(p, v, pre, sources, mod) {
    const ctx = v.ctx;
    const velScale = p.fmVel ? 0.5 + 0.7 * v.vel : 1;
    const detunes = p.fmDetune ? [-p.fmDetune / 2, p.fmDetune / 2] : [0];

    detunes.forEach((cents) => {
      const car = ctx.createOscillator();
      car.type = "sine";
      this._pitchEnv(p, v, car.frequency, v.freq);
      car.detune.value = cents;
      mod(car);

      const addMod = (ratio, index, indexEnd, time) => {
        const m = ctx.createOscillator();
        this._pitchEnv(p, v, m.frequency, v.freq * ratio);
        m.detune.value = cents;
        const depth = ctx.createGain();
        const hz = v.freq * ratio;
        depth.gain.setValueAtTime(Math.max(0.01, index * hz * velScale), v.t);
        depth.gain.exponentialRampToValueAtTime(Math.max(0.01, indexEnd * hz * velScale), v.t + Math.max(0.005, time));
        m.connect(depth).connect(car.frequency);
        sources.push(m);
      };
      addMod(p.fmRatio, p.fmIndex, p.fmIndexEnd, p.fmTime);
      if (p.tIndex > 0) addMod(p.tRatio, p.tIndex, 0.001, p.tTime);

      const g = ctx.createGain();
      g.gain.value = 1 / detunes.length;
      car.connect(g).connect(pre);
      sources.push(car);
    });
  }

  _additive(p, v, pre, sources, mod) {
    const ctx = v.ctx;
    const partials = p.partials || SoundPad.ORGAN_PARTIALS;
    const total = partials.reduce((s, [, g]) => s + g, 0);
    partials.forEach(([ratio, gain]) => {
      const f = v.freq * ratio;
      if (f > 16000) return;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      this._pitchEnv(p, v, osc.frequency, f);
      mod(osc);
      const g = ctx.createGain();
      g.gain.value = gain / total;
      osc.connect(g).connect(pre);
      sources.push(osc);
    });
  }
};

// --- Your own presets ("My sounds") ----------------------------------------
// Kept in the storage folder by the server (presets.json) — in the browser's
// storage only without it. A song that uses one also carries a copy
// (record.userPresets), so it still sounds right on another computer.
SoundPad.SynthUser = {
  CATEGORY: "My sounds",

  /** Put user presets into the preset list (replacing older copies with the same id). */
  register(list) {
    (list || []).forEach((pr) => {
      if (!pr || !pr.id || !pr.flat) return;
      const entry = { id: pr.id, name: pr.name || "My sound", category: this.CATEGORY, base: pr.flat.base ?? 60, gain: pr.flat.gain ?? 1, flat: { ...pr.flat }, user: true };
      const i = SoundPad.SYNTH_PRESETS.findIndex((x) => x.id === pr.id);
      if (i >= 0) SoundPad.SYNTH_PRESETS[i] = entry; else SoundPad.SYNTH_PRESETS.push(entry);
    });
  },

  /** The user presets a song uses → { id: { id, name, flat } } (saved with the song). */
  usedBy(project) {
    const out = {};
    (project.tracks || project.lines || []).forEach((t) => {
      const pr = t.type === "synth" && SoundPad.SYNTH_PRESETS.find((x) => x.id === t.preset && x.user);
      if (pr) out[pr.id] = { id: pr.id, name: pr.name, flat: pr.flat };
    });
    return out;
  },

  async load() {
    this.register(await SoundPad.Store.presets());
  },

  /** Save a track's current sound as a new preset → its id. */
  async save(name, flat) {
    const clean = String(name || "").trim().slice(0, 40) || "My sound";
    const id = "user:" + clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const entry = { id, name: clean, flat: { ...flat } };
    await SoundPad.Store.savePreset(entry);
    this.register([entry]);
    return id;
  },
};

SoundPad.Instruments.register("synth", {
  label: "Synth",
  editor: "PianoRollView",
  presets: SoundPad.SYNTH_PRESETS,
  defaultPreset: "growl-bass",
  doubleable: true,
  paramsFor: (track) => SoundPad.synthSchema(track),
  effectiveParams: (track) => SoundPad.synthParams(track.preset, track.params),
  panel: { compact: false, collapsed: false },
  /** "Save as preset…" in the panel header: the current sound → "My sounds". */
  panelActions: (track, onSaved) => [{
    label: "Save as preset…",
    title: "Keep this sound as your own preset (My sounds) — for any track, in any song",
    onClick: async () => {
      const cur = SoundPad.synthPreset(track.preset);
      const name = await SoundPad.UI.prompt("Save as your own sound", cur.user ? cur.name : `${cur.name} (mine)`, { label: "It appears under “My sounds” — for any synth track, in any song.", ok: "Save" });
      if (name === null) return;
      try {
        const id = await SoundPad.SynthUser.save(name, SoundPad.synthParams(track.preset, track.params));
        onSaved(id);
      } catch (err) {
        SoundPad.UI.toast(`Saving the preset failed: ${err.message || err}`, { kind: "warn" });
      }
    },
  }],
  create: (engine, channel, preset, overrides) => new SoundPad.Synth(engine, channel, preset, overrides),
  // Wide roll (C1–C7) for every preset; the keyboard starts where the preset sits.
  editorOptions: (track) => ({ low: 24, high: 96, base: SoundPad.synthPreset(track.preset).base }),
});
