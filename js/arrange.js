/* ------------------------------------------------------------------
 * Sound Pad — Arranging: insert / delete bars, Lines ⇄ Patterns
 *
 * insertBars / deleteBars work on either kind of project and move
 * EVERYTHING after the edit point together: notes (Lines) or clips
 * (Patterns), automation points, markers and the loop region.
 *
 * toPatterns(lines project) → a Patterns project: every line becomes a
 * track (same sound + mixer settings, same ids so automation / buses /
 * sidechains still point at it). The song is cut into sections — at the
 * markers, or every 4 bars without markers — and each section of each
 * line becomes a part; identical sections share ONE part (so a riff that
 * repeats is one part placed several times, ready to edit once).
 *
 * toLines(patterns project) → a Lines project: every clip written out
 * into its track's line (repeats and cuts exactly as they play).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Arrange = {
  get P() { return SoundPad.Project; },
  get L() { return SoundPad.Lines; },
  get A() { return SoundPad.Automation; },

  /** Shift automation points / markers / the loop for an edit at `at` by `delta` steps (delta < 0 = removed [at, at−delta)). */
  _shiftShared(p, at, delta) {
    const end = delta < 0 ? at - delta : at;
    const move = (s) => (s >= end ? s + delta : s);
    this.A.lanes(p).forEach((lane) => {
      if (delta < 0) {
        // Keep the value the curve had at the cut, so what follows starts from it.
        const vAt = this.A.valueAt(lane, end);
        lane.points = lane.points.filter((pt) => pt.s < at || pt.s >= end);
        if (lane.points.some((pt) => pt.s >= end) && !lane.points.some((pt) => pt.s === end)) lane.points.push({ s: end, v: vAt });
      }
      lane.points.forEach((pt) => { pt.s = move(pt.s); });
      lane.points.sort((a, b) => a.s - b.s);
    });
    this.A.prune(p);
    p.markers = this.P.markers(p)
      .filter((m) => delta > 0 || m.step < at || m.step >= end)
      .map((m) => ({ ...m, step: move(m.step) }));
    const loop = this.L.isLines(p) ? p.loop : p.timeline.loop;
    if (loop) {
      const s = loop.start >= end ? loop.start + delta : delta < 0 && loop.start >= at ? at : loop.start;
      let e = loop.end >= end ? loop.end + delta : delta < 0 && loop.end > at ? at : loop.end;
      if (delta > 0 && loop.start < at && loop.end > at) e = loop.end + delta;   // inserted inside the loop: it grows
      const next = e > s ? { ...loop, start: s, end: e } : null;
      if (this.L.isLines(p)) p.loop = next;
      else p.timeline.loop = next ? { start: next.start, end: next.end } : null;
    }
  },

  /** Insert `bars` empty bars at bar index `atBar` (0 = before bar 1). */
  insertBars(p, atBar, bars) {
    const at = atBar * SoundPad.Meter.bar, d = bars * SoundPad.Meter.bar;
    if (d <= 0) return;
    p.tracks.forEach((t) => (t.audio || []).forEach((c) => { if (c.start >= at) c.start += d; }));
    if (this.L.isLines(p)) {
      p.tracks.forEach((t) => t.notes.forEach((n) => { if (n.step >= at) n.step += d; }));
    } else {
      p.timeline.clips.forEach((c) => { if (c.start >= at) c.start += d; });
    }
    this._shiftShared(p, at, d);
  },

  /** Delete bars [fromBar, fromBar + bars): their content goes, everything after moves left. */
  deleteBars(p, fromBar, bars) {
    const a = fromBar * SoundPad.Meter.bar, b = a + bars * SoundPad.Meter.bar, d = b - a;
    if (d <= 0) return;
    // Audio clips: ones starting inside the cut go, later ones move left.
    p.tracks.forEach((t) => {
      if (!t.audio) return;
      t.audio = t.audio.filter((c) => c.start < a || c.start >= b);
      t.audio.forEach((c) => { if (c.start >= b) c.start -= d; });
    });
    if (this.L.isLines(p)) {
      p.tracks.forEach((t) => {
        t.notes = t.notes.filter((n) => n.step < a || n.step >= b);
        t.notes.forEach((n) => {
          if (n.step >= b) n.step -= d;
          else if (n.step + n.len > a) n.len = Math.max(1, a - n.step);     // ran into the cut: ends there
        });
      });
    } else {
      const P = this.P;
      p.timeline.clips = p.timeline.clips.filter((c) => {
        const len = P.clipLength(p, c), e = c.start + len;
        if (c.start >= a && e <= b) return false;                           // fully inside: gone
        if (c.start >= b) { c.start -= d; return true; }                    // after: moves left
        if (c.start < a && e > a) {                                         // starts before the cut
          P.setClipLength(p, c, e <= b ? a - c.start : len - d);
          return true;
        }
        if (c.start < b && e > b) {                                         // starts inside, ends after
          c.start = a;
          P.setClipLength(p, c, e - b);
        }
        return true;
      });
    }
    this._shiftShared(p, a, -d);
  },

  // --- Lines ⇄ Patterns ----------------------------------------------------

  /** Section starts for a Lines song: the markers, or every 4 bars. */
  _sections(p, end) {
    const marks = this.P.markers(p).map((m) => m.step).filter((s) => s > 0 && s < end);
    const starts = marks.length ? [0, ...marks] : Array.from({ length: Math.ceil(end / (4 * SoundPad.Meter.bar)) }, (_, i) => i * 4 * SoundPad.Meter.bar);
    const uniq = [...new Set(starts)].sort((x, y) => x - y);
    return uniq.map((s, i) => [s, i + 1 < uniq.length ? uniq[i + 1] : end]);
  },

  toPatterns(lp) {
    const P = this.P, L = this.L;
    const end = L.length(lp);
    const p = {
      version: P.VERSION, name: lp.name, bpm: lp.bpm, swing: lp.swing, meter: { ...(lp.meter || {}) },
      tracks: [], parts: [], timeline: { clips: [], loop: lp.loop && lp.loop.on ? { start: lp.loop.start, end: lp.loop.end } : null },
      mix: { ...lp.mix },
      buses: JSON.parse(JSON.stringify(lp.buses || [])),
      automation: JSON.parse(JSON.stringify(lp.automation || [])),
      markers: JSON.parse(JSON.stringify(lp.markers || [])),
    };
    const sections = this._sections(lp, end);
    lp.tracks.forEach((line) => {
      const track = {
        id: line.id, name: line.name, type: line.type, preset: line.preset, params: { ...line.params },
        volume: line.volume, pan: line.pan, mute: line.mute, solo: line.solo, fx: { ...line.fx }, bus: line.bus || "",
        ...(line.audio ? { audio: line.audio.map((c) => ({ ...c })) } : {}),
        currentPartId: null,
      };
      p.tracks.push(track);
      const bySig = new Map();
      let n = 0;
      sections.forEach(([a, b]) => {
        const notes = line.notes.filter((x) => x.step >= a && x.step < b)
          .map((x) => ({ ...x, step: x.step - a, ...(x.art ? { art: { ...x.art } } : {}) }))
          .sort((x, y) => x.step - y.step || String(x.key).localeCompare(String(y.key)));
        if (!notes.length) return;
        const len = b - a;
        const sig = len + "|" + JSON.stringify(notes);
        let part = bySig.get(sig);
        if (!part) {
          part = { id: P.uid("prt"), trackId: track.id, name: `${line.name} ${++n}`, minLength: 0, notes };
          P.setPartLength(part, len);
          p.parts.push(part);
          bySig.set(sig, part);
        }
        p.timeline.clips.push({ id: P.uid("clp"), trackId: track.id, partId: part.id, start: a, length: len });
      });
      if (!n) {
        const part = { id: P.uid("prt"), trackId: track.id, name: `${line.name} 1`, minLength: 0, notes: [] };
        p.parts.push(part);
      }
      track.currentPartId = p.parts.find((x) => x.trackId === track.id).id;
    });
    // Clip lengths equal to their part's length become "follow the part".
    p.timeline.clips.forEach((c) => P.setClipLength(p, c, c.length));
    return P.fromRecord(p);
  },

  toLines(pp) {
    const P = this.P, L = this.L;
    const lp = {
      kind: L.KIND, version: L.VERSION, name: pp.name, bpm: pp.bpm, swing: pp.swing, meter: { ...(pp.meter || {}) }, mix: { ...pp.mix },
      loop: pp.timeline.loop ? { ...pp.timeline.loop, on: true } : null,
      lines: [],
      buses: JSON.parse(JSON.stringify(pp.buses || [])),
      automation: JSON.parse(JSON.stringify(pp.automation || [])),
      markers: JSON.parse(JSON.stringify(pp.markers || [])),
    };
    pp.tracks.forEach((t) => {
      const notes = [];
      P.clipsOf(pp, t.id).forEach((c) => {
        const part = P.part(pp, c.partId);
        if (!part) return;
        const plen = P.partLength(part), clen = P.clipLength(pp, c);
        for (let rep = 0; rep * plen < clen; rep++) {
          part.notes.forEach((n) => {
            const s = c.start + rep * plen + n.step;
            if (n.step + rep * plen >= clen) return;
            if (P.clipAt(pp, t.id, s) !== c) return;                 // a later clip took over here
            const stop = P.clipStopAt(pp, c, s);
            notes.push({ ...n, step: s, len: Math.max(1, Math.min(n.len, stop - s)), ...(n.art ? { art: { ...n.art } } : {}) });
          });
        }
      });
      lp.lines.push({
        id: t.id, name: t.name, type: t.type, preset: t.preset, params: { ...t.params },
        volume: t.volume, pan: t.pan, mute: t.mute, solo: t.solo, fx: { ...t.fx }, bus: t.bus || "", size: "m", notes,
        ...(t.audio ? { audio: t.audio.map((c) => ({ ...c })) } : {}),
      });
    });
    return L.fromRecord(lp);
  },
};
