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

/** The instrument for a track — double-tracked if its type allows it. */
SoundPad.makeInstrument = (engine, channel, track) => {
  const def = SoundPad.Instruments.get(track.type);
  if (!def.doubleable) return def.create(engine, channel, track.preset, track.params);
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

  trigger(key, time, dur, vel) {
    this._placeTakes();
    this.a.trigger(key, time, dur, vel);
    if (this.amount > 0) {
      const b = this._bTake(time, key, vel ?? SoundPad.DEFAULT_VEL);
      this.b.trigger(key, b.t, dur, b.vel);
    }
  }

  triggerChord(notes, time) {
    this._placeTakes();
    const play = (inst, ns, t) => (inst.triggerChord ? inst.triggerChord(ns, t) : ns.forEach((n) => inst.trigger(n.key, t, n.dur, n.vel)));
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
