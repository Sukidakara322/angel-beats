/* ------------------------------------------------------------------
 * Sound Pad — Performance: humanize, swing, double-tracking
 *
 * Humanize and swing are applied by the Player when it schedules a note.
 * Their "randomness" is a hash of (track, position, key), so a song plays
 * exactly the same every time — and the WAV export matches what you heard.
 *
 * Double-tracking (track.fx.double 0…1): the classic metal / grunge rhythm
 * sound — the same part played twice, one take hard left, one hard right.
 * The track gets TWO independent instruments (a guitar's string noise,
 * pick attack… differ every time), the second one a few ms late with
 * slightly different dynamics, panned apart by `double`. At 0 the second
 * instrument isn't even built.
 *
 *   SoundPad.makeInstrument(engine, channel, track) — use instead of def.create(…)
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Perform = {
  /** Deterministic pseudo-random number in −1…1 from any values. */
  rand(...vals) {
    let h = 2166136261;
    const s = vals.join("|");
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return ((h >>> 0) / 4294967295) * 2 - 1;
  },

  /** Seconds an off-beat 16th is pushed late. swing = 50 (straight) … 75 (hard shuffle), in %. */
  swingDelay(swing, sps) {
    const s = Math.min(75, Math.max(50, swing || 50));
    return ((s * 2) / 100 - 1) * sps;
  },

  /** Humanize one note: → { dt seconds, vel }. humTime in ms, humVel 0…1 (fraction of the velocity). */
  humanize(fx, trackId, pos, key, vel) {
    if (!fx) return { dt: 0, vel };
    const dt = fx.humTime ? (this.rand(trackId, pos, key, "t") * fx.humTime) / 1000 : 0;
    const v = fx.humVel ? Math.min(1, Math.max(0.05, vel * (1 + this.rand(trackId, pos, key, "v") * fx.humVel))) : vel;
    return { dt, vel: v };
  },
};

/**
 * Per-note articulations (note.art), for instruments that play a buffer
 * (guitar, bass, sampler):
 *   pm: true          palm mute (the instrument picks its muted string sound)
 *   bend: semitones   bend up after the attack (1 = half step, 2 = whole step)
 *   vib: true         finger vibrato, fading in
 *   slide: "in"       slide into the note from 3 semitones below
 *   slide: "out"      slide down off the end of the note (an octave drop feel)
 *   glide: true       slide to the next note without hitting it (js/slides.js; the
 *                     Player adds `path`, the pitches to move to — never saved)
 */
SoundPad.ARTICULATIONS = [
  { id: "pm", label: "PM", title: "Palm mute — short, chunky (metal chugs)", mark: "PM" },
  { id: "bend1", label: "Bend ½", title: "Bend up a half step after the attack", mark: "↗½" },
  { id: "bend2", label: "Bend 1", title: "Bend up a whole step after the attack", mark: "↗1" },
  { id: "vib", label: "Vibrato", title: "Finger vibrato that fades in", mark: "~" },
  { id: "slideIn", label: "Slide in", title: "Slide into the note from below", mark: "⟋" },
  { id: "slideOut", label: "Slide out", title: "Slide down off the end of the note", mark: "⟍" },
  { id: "glide", label: "Slide to next", title: "Hit once, then slide to the note / chord that starts where this one ends (it isn't hit again)", mark: "→" },
];

/** Does `art` have the articulation `id` (as listed above)? */
SoundPad.hasArt = (art, id) => {
  if (!art) return false;
  if (id === "pm") return !!art.pm;
  if (id === "vib") return !!art.vib;
  if (id === "bend1") return art.bend === 1;
  if (id === "bend2") return art.bend === 2;
  if (id === "slideIn") return art.slide === "in";
  if (id === "slideOut") return art.slide === "out";
  if (id === "glide") return !!art.glide;
  return false;
};

/** `art` with `id` switched on / off (null when nothing is left). */
SoundPad.setArt = (art, id, on) => {
  const a = { ...(art || {}) };
  if (id === "pm") on ? (a.pm = true) : delete a.pm;
  if (id === "vib") on ? (a.vib = true) : delete a.vib;
  if (id === "bend1" || id === "bend2") on ? (a.bend = id === "bend1" ? 1 : 2) : delete a.bend;
  if (id === "slideIn" || id === "slideOut") on ? (a.slide = id === "slideIn" ? "in" : "out") : delete a.slide;
  if (id === "glide") on ? (a.glide = true) : delete a.glide;
  // Both say how the note ends: only the latest one counts.
  if (on && id === "glide" && a.slide === "out") delete a.slide;
  if (on && id === "slideOut") delete a.glide;
  return Object.keys(a).length ? a : null;
};

/** Short text drawn on a note ("PM ↗1 ~"). */
SoundPad.artMarks = (art) =>
  art ? SoundPad.ARTICULATIONS.filter((x) => SoundPad.hasArt(art, x.id)).map((x) => x.mark).join(" ") : "";

/**
 * Schedule a note's pitch articulations on a buffer source (playbackRate +
 * detune). `rate` = the source's normal playback rate (the sampler's pitch).
 */
SoundPad.Perform.articulate = (ctx, src, time, dur, art, rate = 1) => {
  if (!art) return;
  const pr = src.playbackRate, semis = (n) => Math.pow(2, n / 12);
  const total = dur;
  if (art.path) dur = art.path[0].at;            // the first note's own techniques end where the slide goes on
  pr.setValueAtTime(rate, time);
  let top = rate;
  if (art.slide === "in") {
    pr.setValueAtTime(rate * semis(-3), time);
    pr.exponentialRampToValueAtTime(rate, time + Math.min(0.09, dur * 0.4));
  }
  if (art.bend) {
    const t0 = time + Math.min(0.09, dur * 0.25), t1 = t0 + Math.min(0.2, dur * 0.4);
    top = rate * semis(art.bend);
    pr.setValueAtTime(rate, t0);
    pr.exponentialRampToValueAtTime(top, t1);
  }
  if (art.path) SoundPad.Slides.glide(ctx, src, time, total, art, rate, top);
  else if (art.slide === "out") {
    const t0 = time + Math.max(Math.min(0.12, dur * 0.5), dur - 0.18);
    pr.setValueAtTime(top, t0);
    pr.exponentialRampToValueAtTime(top * semis(-7), time + Math.max(dur, 0.05) + 0.02);
  }
  if (art.vib) SoundPad.Perform.vibrato(ctx, src, time, dur, art.bend ? 32 : 24);
};

/** Finger vibrato on a source, fading in to `cents`. */
SoundPad.Perform.vibrato = (ctx, src, time, dur, cents) => {
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 5.6;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, time);
  depth.gain.linearRampToValueAtTime(cents, time + Math.min(0.4, Math.max(0.05, dur * 0.5)));
  lfo.connect(depth).connect(src.detune);
  lfo.start(time);
  lfo.stop(time + dur + 0.4);
};

/** The instrument for a track — double-tracked if its type allows it. */
SoundPad.makeInstrument = (engine, channel, track) => {
  const def = SoundPad.Instruments.get(track.type);
  if (!def.doubleable) return def.create(engine, channel, track.preset, track.params, track);
  return new SoundPad.DoubleTracker(engine, channel, track, def).proxy;
};

/**
 * Two instruments of the same kind behind one: `a` (the original, used for
 * everything) and `b` (the double, built the first time it's needed).
 * Everything the app / views read from the instrument goes to `a`.
 */
SoundPad.DoubleTracker = class DoubleTracker {
  constructor(engine, channel, track, def) {
    this.engine = engine;
    this.channel = channel;
    this.track = track;
    this.def = def;
    this.pans = {};
    this.a = def.create(engine, this._side("a"), track.preset, track.params);
    this.b = null;
    const self = this;
    this.proxy = new Proxy(this.a, {
      get(target, prop) {
        if (prop in DoubleTracker.OWN) return self[prop].bind(self);
        const v = target[prop];
        return typeof v === "function" ? v.bind(target) : v;
      },
      set(target, prop, value) {
        target[prop] = value;
        if (self.b) self.b[prop] = value;
        return true;
      },
    });
  }

  get amount() {
    return Math.min(1, Math.max(0, (this.track.fx && this.track.fx.double) || 0));
  }

  /** A stand-in channel for one take: its own panner into the track's channel. */
  _side(id) {
    const self = this;
    return {
      get input() {
        if (!self.pans[id]) {
          const p = self.engine.ctx.createStereoPanner();
          p.connect(self.channel.input);
          self.pans[id] = p;
        }
        return self.pans[id];
      },
    };
  }

  _placeTakes() {
    const d = this.amount;
    if (this.pans.a) this.pans.a.pan.value = -d;
    if (this.pans.b) this.pans.b.pan.value = d;
    if (d > 0 && !this.b) this.b = this.def.create(this.engine, this._side("b"), this.track.preset, this.track.params);
  }

  /** The double's own small differences for one note. */
  _bTake(time, key, vel) {
    const R = SoundPad.Perform;
    const dt = 0.006 + 0.012 * (R.rand(this.track.id, time.toFixed(3), key, "dt") * 0.5 + 0.5);
    const v = Math.min(1, Math.max(0.05, vel * (1 + 0.12 * R.rand(this.track.id, time.toFixed(3), key, "dv"))));
    return { t: time + dt, vel: v };
  }

  trigger(key, time, dur, vel, art) {
    this._placeTakes();
    this.a.trigger(key, time, dur, vel, art);
    if (this.amount > 0) {
      const b = this._bTake(time, key, vel ?? SoundPad.DEFAULT_VEL);
      this.b.trigger(key, b.t, dur, b.vel, art);
    }
  }

  triggerChord(notes, time) {
    this._placeTakes();
    const play = (inst, ns, t) => (inst.triggerChord ? inst.triggerChord(ns, t) : ns.forEach((n) => inst.trigger(n.key, t, n.dur, n.vel, n.art)));
    play(this.a, notes, time);
    if (this.amount > 0) {
      const b = this._bTake(time, notes[0].key, notes[0].vel ?? SoundPad.DEFAULT_VEL);
      const scale = b.vel / (notes[0].vel ?? SoundPad.DEFAULT_VEL);
      play(this.b, notes.map((n) => ({ ...n, vel: Math.min(1, (n.vel ?? SoundPad.DEFAULT_VEL) * scale) })), b.t);
    }
  }

  setPreset(id) {
    this.a.setPreset(id);
    if (this.b) this.b.setPreset(id);
  }

  setParams(overrides) {
    if (this.a.setParams) this.a.setParams(overrides);
    if (this.b && this.b.setParams) this.b.setParams(overrides);
  }

  /** Re-read track.fx.double (after a mixer change). */
  updateDouble() {
    this._placeTakes();
  }
};
SoundPad.DoubleTracker.OWN = { trigger: 1, triggerChord: 1, setPreset: 1, setParams: 1, updateDouble: 1 };
