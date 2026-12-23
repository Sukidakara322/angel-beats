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
    this._held = new Map(); // notes a sounding slide moves to → when: they aren't hit (js/slides.js)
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

  /** `groups` = the group buses' runtimes [{ track: bus, channel }] (automation can move them too). */
  setProject(project, tracks, groups = []) {
    this.project = project;
    this.tracks = tracks;
    this.groups = groups;
    SoundPad.Meter.apply(project);
    // Tempo changes: the clock asks how long each transport step lasts.
    this.engine.stepDur = (step) => {
      const p = this.project;
      if (!p || !this.whole || !SoundPad.Tempo.changes(p)) return this.engine.secondsPerStep();
      return SoundPad.Tempo.spsAt(p, this._range().start + step);
    };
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
    if (next === "pattern" && changed) this.resetAutomation();   // a single part plays without the song's automation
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
    this._songPos = songStep;
    const sps = this.engine.stepDuration(step);
    const anySolo = p.tracks.some((t) => t.solo);
    const locals = {};
    // Tracks that duck (sidechain) when their source plays.
    const duckers = this.tracks.filter((rt) => rt.channel && rt.track.fx && rt.track.fx.duckSource && rt.track.fx.duck > 0);

    for (const rt of this.tracks) {
      const { track, instrument } = rt;
      // Audio tracks (recordings / imported audio) play their clips (whole-song playback only).
      if (track.type === "audio") {
        locals[track.id] = this.whole ? songStep : -1;
        const audible = this.whole && !track.mute && !(anySolo && !track.solo);
        if (audible) {
          try { this._playAudio(rt, songStep, step, time, sps, range); }
          catch (err) { this.engine._report("error", `${track.name}: ${err.message || err}`, `audio:${track.id}`); }
        }
        continue;
      }
      // room = steps until this part stops sounding here (notes are cut there,
      // so a long note can't ring over the next clip or past the loop's wrap).
      // `src` = what holds the notes: a part, or (Lines) the line itself.
      let src = null, local = -1, room = len - step;
      // A muted (or not-soloed) track plays nothing — but in a stem render (duckFromMuted)
      // it still fires its sidechain, so the ducked track's stem sounds like the mix.
      const audible = !this.whole || (!track.mute && !(anySolo && !track.solo));   // a track tab ignores mute / solo
      if (lines) {
        locals[track.id] = songStep;
        src = track;
        local = songStep;
        room = range.end - songStep;
      } else {
        if (song) {
          const clip = P.clipAt(p, track.id, songStep);
          if (clip) {
            src = P.part(p, clip.partId);
            local = (songStep - clip.start) % P.partLength(src);
            room = Math.min(P.clipStopAt(p, clip, songStep), range.end) - songStep;
          }
        } else if (track.id === this.trackId) {
          src = P.currentPart(p, track);
          if (src) local = step;             // the loop IS the part
        }
        locals[track.id] = audible && src && src.id === track.currentPartId ? local : -1;
      }
      if (!src) continue;
      const part = src;

      // Notes starting inside this step — on it, or between 16ths (triplets, 1/32s:
      // fractional steps). Notes starting together form a chord.
      const inStep = part.notes.filter((n) => n.step >= local - 1e-6 && n.step < local + 1 - 1e-6);
      if (!inStep.length) continue;
      const groups = new Map();
      inStep.forEach((n) => {
        const k = Math.round(n.step * 6);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(n);
      });
      for (const starts of groups.values()) this._playGroup(rt, part, starts, local, time, sps, room, audible, duckers, lines);
    }
    // Automation: every lane's ramp for this step (whole-song playback only).
    if (this.whole && p.automation && p.automation.length) {
      try {
        SoundPad.Automation.apply(p, this.tracks.concat(this.groups || []), this.engine, songStep, time, sps);
      } catch (err) {
        this.engine._report("error", `automation: ${err.message || err}`, "automation");
      }
    }
    return { step, songStep, locals };
  }

  /**
   * Notes that start together (`starts`, same position) inside step `local`.
   * Gate slightly short of the full length so repeated notes re-articulate.
   */
  _playGroup(rt, part, starts, local, time, sps, room, audible, duckers, lines) {
    const p = this.project, { track, instrument } = rt;
    const pos = starts[0].step, frac = pos - local;
    const gate = (n) => Math.max(0.02, Math.min(n.len, room - frac) * sps - sps * 0.05);
    const R = SoundPad.Perform;
    // Swing pushes off-beat 16ths late (only notes ON a 16th — not triplets).
    const onGrid = Math.abs(frac) < 1e-6;
    const swung = onGrid && local % 2 === 1 ? R.swingDelay(p.swing, sps) : 0;
    const t0 = time + frac * sps + swung;
    // Slide to next: notes a slide arrives at are already sounding; marked ones get their way.
    if (this._held.size) {
      starts = starts.filter((n) => {
        const at = this._held.get(n);
        this._held.delete(n);
        return at === undefined || Math.abs(at - t0) > sps * 0.75;     // (left over from before a stop / jump: hit it)
      });
      if (!starts.length) return;
    }
    const slides = starts.some(SoundPad.Slides.marked) ? this._slides(rt, part, starts, { local, room: room - frac, sps, swung, t0 }) : null;
    const artOf = (n) => (slides && slides.has(n) ? slides.get(n).art : n.art);
    const durOf = (n) => (slides && slides.has(n) ? slides.get(n).dur : gate(n));
    const kick = track.type !== "drums" || starts.some((n) => n.key === "kick");
    if (!audible) {
      if (this.duckFromMuted && duckers.length && kick) {
        for (const d of duckers) if (d.track.fx.duckSource === track.id) d.channel.duck(t0, d.track.fx.duck, d.track.fx.duckRelease / 1000);
      }
      return;
    }
    try {
      // Humanize: a fixed per-note spread of timing / velocity.
      const fx = track.fx, now = this.engine.ctx.currentTime;
      const at = (n) => {
        const h = R.humanize(fx, track.id, pos, n.key, n.vel);
        return { t: Math.max(now, t0 + h.dt), vel: h.vel };
      };
      let first;
      if (starts.length > 1 && instrument.triggerChord) {
        // Instruments that care (guitar strums) get the whole chord at once.
        first = at(starts[0]);
        const scale = first.vel / (starts[0].vel || SoundPad.DEFAULT_VEL);
        instrument.triggerChord(starts.map((n) => ({ key: n.key, dur: durOf(n), vel: Math.min(1, n.vel * scale), art: artOf(n) })), first.t);
      } else {
        for (const n of starts) {
          const a = at(n);
          if (!first) first = a;
          instrument.trigger(n.key, a.t, durOf(n), a.vel, artOf(n));
        }
      }
      // Sidechain: this track just played → duck the tracks keyed to it (a drum track: kicks only).
      if (duckers.length && kick) {
        for (const d of duckers) if (d.track.fx.duckSource === track.id) d.channel.duck(first.t, d.track.fx.duck, d.track.fx.duckRelease / 1000);
      }
    } catch (err) {
      // One track's bad note must not silence the others (or stop the clock).
      const n = starts[0];
      const where = lines ? track.name : `${track.name} › ${part.name}`;
      this.engine._report("error", `${where}: ${err.message || err} (note ${n.key} at step ${n.step}, len ${n.len}, vel ${n.vel})`,
        `error:${track.id}:${err.message}`);
    }
  }

  /** The marked notes of a group → Map(note → { art, dur }); the notes they slide to are remembered as held. */
  _slides(rt, part, starts, { local, room, sps, swung, t0 }) {
    const p = this.project, S = SoundPad.Slides, T = SoundPad.Tempo;
    if (!S.TYPES.has(rt.track.type)) return null;
    const pos = starts[0].step;
    const from = this.whole ? this._songPos + (pos - local) : 0;
    const secs = (steps) => (this.whole && T.changes(p) ? T.timeBetween(p, from, from + steps) : steps * sps);
    const swing = (step) => {
      const s = Math.round(step * 6) / 6;
      return Number.isInteger(s) && s % 2 === 1 ? SoundPad.Perform.swingDelay(p.swing, sps) : 0;
    };
    const out = new Map();
    for (const n of starts) {
      if (!S.marked(n)) continue;
      // `anchor` = the note whose swing counts (a note's end moves with its start).
      const v = S.voice(part.notes, n, { room, tail: sps * 0.05, after: (steps, anchor = steps) => secs(steps) + swing(pos + anchor) - swung });
      if (!v) continue;
      v.held.forEach((h) => this._held.set(h.note, t0 + h.at));
      out.set(n, v);
    }
    return out;
  }

  /**
   * An audio track at song step `songStep`: start the clips that begin in this
   * step; on the first step of the playback / loop, also the clips already
   * running there (from the right point). Every clip stops at the range's end.
   */
  _playAudio(rt, songStep, step, time, sps, range) {
    const p = this.project, T = SoundPad.Tempo;
    const clips = rt.track.audio || [];
    if (!clips.length || !rt.instrument.play) return;
    const untilEnd = T.timeBetween(p, songStep, range.end);
    for (const c of clips) {
      if (c.start >= songStep - 1e-6 && c.start < songStep + 1 - 1e-6) {
        const at = time + (c.start - songStep) * sps;
        rt.instrument.play(c, at, 0, untilEnd - (c.start - songStep) * sps);
      } else if (step === 0 && c.start < songStep) {
        const elapsed = T.timeBetween(p, c.start, songStep);
        if (elapsed < c.dur) rt.instrument.play(c, time, elapsed, untilEnd);
      }
    }
  }

  /** Stop recordings that are still sounding (transport stopped). */
  stopAudio() {
    this.tracks.forEach((rt) => { if (rt.instrument && rt.instrument.stopAll) rt.instrument.stopAll(); });
  }

  /** Back to the mixer's own values (on stop, or when only a part plays). */
  resetAutomation() {
    if (!this.engine.ctx) return;
    SoundPad.Automation.reset(this.tracks.concat(this.groups || []), this.engine);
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
