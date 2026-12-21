/* ------------------------------------------------------------------
 * Sound Pad — Musical time: time signature + tempo changes
 *
 * Time signature (one per song): project.meter = { num, den } — 4/4, 3/4,
 * 6/8, 7/8, 5/4… A step is always a 16th note, so a bar is
 * num × (16 / den) steps (3/4 = 12, 7/8 = 14, 5/4 = 20) and a beat is
 * 16 / den steps. SoundPad.Meter holds the OPEN song's meter; every view,
 * the player and the export read bar / beat lengths from it (Project.BAR
 * and Lines.BAR are getters on it). Meter.apply(project) when a song opens.
 *
 * Tempo changes: the automation lane "tempo:bpm" (edited like any lane:
 * points with straight lines between them = sudden changes or gradual
 * accelerando / ritardando). Without points the song plays at project.bpm.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Meter = {
  num: 4,
  den: 4,
  DENS: [2, 4, 8, 16],
  get bar() { return Math.round(this.num * (16 / this.den)); },
  get beat() { return Math.round(16 / this.den); },
  label() { return `${this.num}/${this.den}`; },

  /** A clean { num, den } (1…15 / 2, 4, 8, 16). */
  clean(m) {
    const num = Math.min(15, Math.max(1, Math.round((m && m.num) || 4)));
    const den = this.DENS.includes(m && m.den) ? m.den : 4;
    return { num, den };
  },

  /** Make a song's meter the current one. */
  apply(p) {
    const m = this.clean(p && p.meter);
    if (p) p.meter = m;
    this.num = m.num;
    this.den = m.den;
  },

  /** "3/4", "7/8" → { num, den } or null. */
  parse(text) {
    const m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(text || "");
    if (!m) return null;
    const num = +m[1], den = +m[2];
    return num >= 1 && num <= 15 && this.DENS.includes(den) ? { num, den } : null;
  },
};

SoundPad.Tempo = {
  TARGET: "tempo:bpm",
  MIN: 40,
  MAX: 240,

  /** Normalized lane value ↔ BPM. */
  bpmOf(v) { return Math.round(this.MIN + v * (this.MAX - this.MIN)); },
  vOf(bpm) { return (Math.min(this.MAX, Math.max(this.MIN, bpm)) - this.MIN) / (this.MAX - this.MIN); },

  lane(p) {
    const l = SoundPad.Automation.lane(p, this.TARGET);
    return l && l.points.length ? l : null;
  },

  /** Has the song any tempo changes? */
  changes(p) { return !!this.lane(p); },

  /** Tempo at a song step. */
  bpmAt(p, step) {
    const l = this.lane(p);
    return l ? this.bpmOf(SoundPad.Automation.valueAt(l, step)) : p.bpm || 120;
  },

  /** Seconds that song step `step` lasts. */
  spsAt(p, step) {
    return 60 / this.bpmAt(p, step) / 4;
  },

  /** The song step reached `seconds` after step `start` (fractional). */
  stepAfter(p, start, seconds) {
    if (!this.lane(p)) return start + (seconds * (p.bpm || 120) * 4) / 60;
    let s = start, left = seconds;
    for (let guard = 0; guard < 200000; guard++) {
      const next = Math.floor(s) + 1, d = (next - s) * this.spsAt(p, Math.floor(s));
      if (d >= left) return s + (left / d) * (next - s);
      left -= d;
      s = next;
    }
    return s;
  },

  /** Where an audio clip ends (song step). */
  clipEnd(p, clip) {
    return this.stepAfter(p, clip.start, clip.dur);
  },

  /** Seconds from song step a to song step b (a ≤ b, any fractions). */
  timeBetween(p, a, b) {
    if (!this.lane(p)) return ((b - a) * 60) / (p.bpm || 120) / 4;
    let t = 0, s = a;
    while (s < b - 1e-9) {
      const next = Math.min(b, Math.floor(s) + 1);
      t += (next - s) * this.spsAt(p, Math.floor(s));
      s = next;
    }
    return t;
  },
};
