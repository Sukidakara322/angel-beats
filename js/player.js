/* ------------------------------------------------------------------
 * Sound Pad — Player
 * Turns transport steps into notes. The engine only counts steps; the
 * player decides what each track plays at that moment.
 *
 * What plays follows the open tab (there is no separate mode switch):
 *   "pattern" — a track tab: ONLY that track's open part loops, at the
 *               part's own length. Nothing else plays, so you hear just
 *               the part you are writing. (Mute / solo are song controls
 *               and don't apply here.)
 *   "song"    — the Song / Mixer tab: every track plays the clip under the
 *               playhead on its lane (repeating the part if the clip is
 *               longer than it). The song loops over the loop region, or
 *               0 → song end (or a fixed `range`, for the WAV export).
 *   "lines"   — a Lines project (no parts / clips): every line plays its own
 *               notes from bar 1, all together, over the loop region or
 *               bar 1 → the last note's bar (or a fixed `range`).
 *
 * Sidechain: when a track plays (a drum track: a kick), every track whose
 * fx.duckSource is that track gets its channel ducked at that moment.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Player = class Player {
  constructor(engine) {
    this.engine = engine;
    this.project = null;
    this.tracks = [];      // [{ track, instrument }]
    this.mode = "pattern";
    this.trackId = null;   // pattern mode: the track whose open part plays
    this.range = null;     // song mode: fixed { start, end } (WAV export) instead of loop / song end
  }

  /** The song steps that play: a fixed range, the loop region, or 0 → song end. */
  _range() {
    if (this.range) return this.range;
    return this.mode === "lines" ? SoundPad.Lines.range(this.project) : SoundPad.Project.songRange(this.project);
  }

  /** Playing a whole song (Song / Mixer tab, or a Lines project) rather than one part? */
  get whole() {
    return this.mode !== "pattern";
  }

  setProject(project, tracks) {
    this.project = project;
    this.tracks = tracks;
    // A Lines project only plays as "lines"; a Patterns project never does.
    const lines = SoundPad.Lines.isLines(project);
    if (lines && this.mode !== "lines") { this.mode = "lines"; this.trackId = null; }
    else if (!lines && this.mode === "lines") this.mode = "song";
    this.sync();
  }

  /**
   * Switch what plays: setMode("song"), setMode("lines") or setMode("pattern", trackId).
   * A real change while playing starts the new loop from its beginning.
   */
  setMode(mode, trackId = null) {
    const next = mode === "song" || mode === "lines" ? mode : "pattern";
    const id = next === "pattern" ? trackId : null;
    const changed = next !== this.mode || id !== this.trackId;
    this.mode = next;
    this.trackId = id;
    this.sync();
    if (changed && this.engine.isPlaying) this.engine.currentStep = 0;
  }

  /** The open part that plays in pattern mode (null in song mode). */
  patternPart() {
    const p = this.project;
    if (!p || this.mode !== "pattern") return null;
    const track = SoundPad.Project.track(p, this.trackId);
    return track ? SoundPad.Project.currentPart(p, track) : null;
  }

  /** How many steps the transport loops over: the open part, or the song range. */
  loopLength() {
    const p = this.project;
    const P = SoundPad.Project;
    if (!p) return P.BAR;
    if (this.whole) {
      const r = this._range();
      return r.end - r.start;
    }
    const part = this.patternPart();
    return part ? P.partLength(part) : P.BAR;
  }

  /** Keep the engine's loop length in step with the mode / content. */
  sync() {
    const len = this.loopLength();
    if (this.engine.loopSteps !== len) this.engine.setLoopSteps(len);
  }

  /**
   * Called by the engine for every 16th-note step. Returns, for the UI:
   *   { step, songStep, locals: { trackId: step inside its open part, or -1 } }
   * songStep is -1 in pattern mode.
   */
  onStep(step, time) {
    const p = this.project;
    if (!p) return null;
    const P = SoundPad.Project;

    // Edits while playing can change the loop length: self-correct.
    const len = this.loopLength();
    if (this.engine.loopSteps !== len) {
      this.engine.setLoopSteps(len);
      step %= len;
    }

    const song = this.mode === "song", lines = this.mode === "lines";
    const range = this.whole ? this._range() : null;
    const songStep = this.whole ? range.start + step : -1;
    const sps = this.engine.secondsPerStep();
    const anySolo = p.tracks.some((t) => t.solo);
    const locals = {};
    // Tracks that duck (sidechain) when their source plays.
    const duckers = this.tracks.filter((rt) => rt.channel && rt.track.fx && rt.track.fx.duckSource && rt.track.fx.duck > 0);

    for (const { track, instrument } of this.tracks) {
      // room = steps until this part stops sounding here (notes are cut there,
      // so a long note can't ring over the next clip or past the loop's wrap).
      // `src` = what holds the notes: a part, or (Lines) the line itself.
      let src = null, local = -1, room = len - step;
      if (lines) {
        locals[track.id] = songStep;
        if (!track.mute && !(anySolo && !track.solo)) {
          src = track;
          local = songStep;
          room = range.end - songStep;
        }
      } else {
        if (song) {
          const clip = P.clipAt(p, track.id, songStep);
          if (clip && !track.mute && !(anySolo && !track.solo)) {
            src = P.part(p, clip.partId);
            local = (songStep - clip.start) % P.partLength(src);
            room = Math.min(P.clipStopAt(p, clip, songStep), range.end) - songStep;
          }
        } else if (track.id === this.trackId) {
          src = P.currentPart(p, track);
          if (src) local = step;             // the loop IS the part
        }
        locals[track.id] = src && src.id === track.currentPartId ? local : -1;
      }
      if (!src) continue;
      const part = src;

      // Gate slightly short of the full length so repeated notes re-articulate.
      const gate = (n) => Math.min(n.len, room) * sps - sps * 0.05;
      const starts = part.notes.filter((n) => n.step === local);
      if (!starts.length) continue;
      try {
        // Feel: swing pushes off-beat 16ths late; humanize adds a fixed per-note spread.
        const R = SoundPad.Perform, fx = track.fx;
        const swung = local % 2 === 1 ? R.swingDelay(p.swing, sps) : 0;
        const now = this.engine.ctx.currentTime;
        const at = (n) => {
          const h = R.humanize(fx, track.id, local, n.key, n.vel);
          return { t: Math.max(now, time + swung + h.dt), vel: h.vel };
        };
        let first;
        if (starts.length > 1 && instrument.triggerChord) {
          // Instruments that care (guitar strums) get the whole chord at once.
          first = at(starts[0]);
          const scale = first.vel / (starts[0].vel || SoundPad.DEFAULT_VEL);
          instrument.triggerChord(starts.map((n) => ({ key: n.key, dur: gate(n), vel: Math.min(1, n.vel * scale) })), first.t);
        } else {
          for (const n of starts) {
            const a = at(n);
            if (!first) first = a;
            instrument.trigger(n.key, a.t, gate(n), a.vel);
          }
        }
        // Sidechain: this track just played → duck the tracks keyed to it (a drum track: kicks only).
        if (duckers.length && (track.type !== "drums" || starts.some((n) => n.key === "kick"))) {
          for (const d of duckers) {
            if (d.track.fx.duckSource === track.id) d.channel.duck(first.t, d.track.fx.duck, d.track.fx.duckRelease / 1000);
          }
        }
      } catch (err) {
        // One track's bad note must not silence the others (or stop the clock).
        const n = starts[0];
        const where = lines ? track.name : `${track.name} › ${part.name}`;
        this.engine._report("error", `${where}: ${err.message || err} (note ${n.key} at step ${n.step}, len ${n.len}, vel ${n.vel})`,
          `error:${track.id}:${err.message}`);
      }
    }
    return { step, songStep, locals };
  }

  /**
   * Where a note played live at transport `step` lands inside the track's
   * open part (for recording), or -1 if that part isn't the one looping.
   */
  localStep(track, step) {
    if (this.mode === "lines") return this._range().start + step;    // a line runs from bar 1
    if (this.mode !== "pattern" || track.id !== this.trackId) return -1;
    const part = SoundPad.Project.currentPart(this.project, track);
    return part ? step % SoundPad.Project.partLength(part) : -1;
  }
};
