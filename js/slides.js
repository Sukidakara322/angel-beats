/* ------------------------------------------------------------------
 * Sound Pad — Slide to next (note.art.glide; guitar, bass guitar, sampler)
 * A marked note is hit once; towards its end the ringing sound moves to the
 * note that starts there, which isn't hit again (a tab's "/" or "\" between two
 * numbers). Chords slide string by string, low to high. If the next note is
 * marked too, the same sound moves on.
 *
 * Only marked notes come through here. A marked note with nothing to slide to
 * plays normally — and so does the second note if the first one didn't play
 * (e.g. a loop that starts between them).
 *
 *   Slides.next(notes, n)                 the note `n` slides to, or null
 *   Slides.voice(notes, n, o)             → { art, dur, held: [{ note, at }] } or null
 *   Slides.flat(notes, sps, type)         a whole phrase for a preview
 *   Slides.glide(src, time, dur, art, …)  the pitch moves (called by Perform.articulate)
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Slides = {
  TYPES: new Set(["guitar", "bass-guitar", "sampler"]),
  GAP: 6,               // how far (1/6 steps) the next note may start from the marked one's end: one 16th

  marked: (n) => !!(n.art && n.art.glide),

  /** Where the note that `n` slides to starts (in 1/6 steps), or null: the start nearest to n's end. */
  _target(notes, n) {
    const from = Math.round(n.step * 6), end = Math.round((n.step + n.len) * 6);
    let best = null;
    for (const x of notes) {
      const s = Math.round(x.step * 6), d = Math.abs(s - end);
      if (s > from && d <= this.GAP && (best === null || d < Math.abs(best - end))) best = s;
    }
    return best;
  },

  /** The note `n` slides to. Every note sliding to the same place is matched, low to high. */
  next(notes, n) {
    if (!this.marked(n)) return null;
    const at = this._target(notes, n);
    if (at === null) return null;
    const low = (a, b) => a.key - b.key;
    const from = notes.filter((x) => this.marked(x) && this._target(notes, x) === at).sort(low);
    const to = notes.filter((x) => Math.round(x.step * 6) === at).sort(low);
    if (from.length === to.length) return to[from.indexOf(n)];
    // Different numbers of notes: the closest pairs first, until one side runs out.
    const pairs = from.flatMap((a) => to.map((b) => ({ a, b, d: Math.abs(a.key - b.key) }))).sort((x, y) => x.d - y.d);
    const used = new Set();
    for (const { a, b } of pairs) {
      if (used.has(a) || used.has(b)) continue;
      if (a === n) return b;
      used.add(a).add(b);
    }
    return null;
  },

  /**
   * How `n` plays with its slides, or null if it has nowhere to slide.
   *   room            steps after n's start that can sound (loop / clip end)
   *   after(steps)    seconds from n's start to `steps` later (tempo, swing)
   *   tail            seconds every note stops short of its full length
   * `held` = the notes it slides to, which must not be hit: { note, at: seconds after n's start }.
   */
  voice(notes, n, { room = Infinity, after, tail = 0 }) {
    const path = [], held = [];
    let last = n;
    for (let to = this.next(notes, n); to; to = this.next(notes, to)) {
      if (to.step - n.step >= room - 1e-6) break;
      const at = after(to.step - n.step);
      path.push({ at, semis: to.key - n.key, art: to.art || null });
      held.push({ note: to, at });
      last = to;
    }
    if (!path.length) return null;
    const end = after(Math.min(room, last.step + last.len - n.step), last.step - n.step);
    return { art: { ...n.art, path }, dur: Math.max(0.02, end - tail), held };
  },

  /** Notes ready to preview at a constant tempo: [{ note, art, dur }], slides worked out. */
  flat(notes, sps, type) {
    const plain = (note) => ({ note, art: note.art, dur: note.len * sps * 0.95 });
    if (!this.TYPES.has(type) || !notes.some(this.marked)) return notes.map(plain);
    const held = new Set(), out = [];
    notes.slice().sort((a, b) => a.step - b.step).forEach((n) => {
      if (held.has(n)) return;
      const v = this.marked(n) && this.voice(notes, n, { after: (s) => s * sps, tail: sps * 0.05 });
      if (v) v.held.forEach((h) => held.add(h.note));
      out.push(v ? { note: n, art: v.art, dur: v.dur } : plain(n));
    });
    return out;
  },

  /** Move a sounding source along art.path; `cur` = its playback rate now, `rate` = the first note's. */
  glide(ctx, src, time, dur, art, rate, cur) {
    const pr = src.playbackRate, semis = (n) => Math.pow(2, n / 12);
    let from = time;
    art.path.forEach((p, i) => {
      const at = time + p.at, to = rate * semis(p.semis);
      const until = i + 1 < art.path.length ? time + art.path[i + 1].at : time + dur;
      // The hand needs longer for a longer way, and arrives when the next note is due.
      const move = Math.min(0.25, 0.04 + 0.012 * Math.abs(12 * Math.log2(to / cur)), (at - from) * 0.35);
      pr.setValueAtTime(cur, at - move);
      pr.exponentialRampToValueAtTime(to, at);
      cur = to;
      const a = p.art, len = until - at;
      if (a && a.bend) {
        const t0 = at + Math.min(0.09, len * 0.25);
        cur = to * semis(a.bend);
        pr.setValueAtTime(to, t0);
        pr.exponentialRampToValueAtTime(cur, t0 + Math.min(0.2, len * 0.35));
      }
      if (a && a.slide === "out" && i === art.path.length - 1) {
        pr.setValueAtTime(cur, at + Math.max(Math.min(0.12, len * 0.5), len - 0.18));
        pr.exponentialRampToValueAtTime(cur * semis(-7), at + Math.max(len, 0.05) + 0.02);
      }
      if (a && a.vib) SoundPad.Perform.vibrato(ctx, src, at, len, a.bend ? 32 : 24);
      from = at;
    });
  },
};
