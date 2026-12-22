/* ------------------------------------------------------------------
 * Sound Pad — Standard MIDI files (.mid): import and export
 *
 * Export: a type-1 file — a tempo / time-signature track, then one track
 * per Sound Pad track or line (drums on channel 10 with the General MIDI
 * drum map, everything else on its own channel). 96 ticks per quarter
 * note = 24 per 16th, so triplets and 1/32 notes (1/6-step lattice) are exact.
 * Tempo changes (the Song · Tempo lane) are written as tempo events.
 *
 * Import: type 0 or 1, any resolution. Every channel that plays notes
 * becomes one track of notes (channel 10 = drums, mapped onto the pads);
 * positions snap to the 1/6-step lattice. The first tempo and time
 * signature are read too.
 *
 *   SoundPad.MidiFile.write({ bpm, meter, tempo, tracks: [{ name, drums, notes }] }) → Uint8Array
 *   SoundPad.MidiFile.read(arrayBuffer) → { bpm, meter, tracks: [{ name, drums, channel, program, notes }] }
 *   SoundPad.MidiFile.fromProject(project) / partToMidi(part, track, project)   → Uint8Array
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.MidiFile = {
  PPQ: 96,
  /** Sound Pad pad → General MIDI percussion note. */
  DRUM_NOTES: { kick: 36, snare: 38, clap: 39, hat: 42, open: 46, ltom: 45, mtom: 47, htom: 50, rim: 37, cow: 56, ride: 51, crash: 49 },

  // --- Writing ---------------------------------------------------------------

  _vlq(n) {
    const out = [n & 0x7f];
    while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80);
    return out;
  },

  _track(events) {
    // events: [{ tick, data: [bytes] }] — sorted by tick, note-offs before note-ons at the same tick.
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const bytes = [];
    let last = 0;
    for (const e of events) {
      bytes.push(...this._vlq(Math.max(0, e.tick - last)), ...e.data);
      last = e.tick;
    }
    bytes.push(0, 0xff, 0x2f, 0);       // end of track
    return [0x4d, 0x54, 0x72, 0x6b, (bytes.length >>> 24) & 255, (bytes.length >>> 16) & 255, (bytes.length >>> 8) & 255, bytes.length & 255, ...bytes];
  },

  _text(type, s) {
    const b = [...new TextEncoder().encode(String(s).slice(0, 100))];
    return [0xff, type, ...this._vlq(b.length), ...b];
  },

  _tempo(bpm) {
    const us = Math.round(60000000 / bpm);
    return [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255];
  },

  /**
   * tracks: [{ name, drums, notes: [{ step, len, key, vel }] }] (steps = 16ths)
   * tempo: [{ step, bpm }] tempo changes (optional, besides `bpm` at the start)
   */
  write({ bpm = 120, meter = { num: 4, den: 4 }, tempo = [], tracks = [], name = "" }) {
    const T = this.PPQ / 4;          // ticks per step
    const tick = (s) => Math.max(0, Math.round(s * T));
    const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length + 1, 0, this.PPQ];
    const meta = [{ tick: 0, order: 0, data: this._text(0x03, name || "Sound Pad") }];
    meta.push({ tick: 0, order: 1, data: [0xff, 0x58, 4, meter.num, Math.round(Math.log2(meter.den)), 24, 8] });
    meta.push({ tick: 0, order: 2, data: this._tempo(bpm) });
    tempo.forEach((t) => meta.push({ tick: tick(t.step), order: 3, data: this._tempo(t.bpm) }));
    const chunks = [this._track(meta)];
    let ch = 0;
    tracks.forEach((tr) => {
      let c = 9;                                   // drums: channel 10
      if (!tr.drums) { c = ch % 15; if (c >= 9) c++; ch++; }     // the others: 1…9, 11…16
      const ev = [{ tick: 0, order: 0, data: this._text(0x03, tr.name || "Track") }];
      tr.notes.forEach((n) => {
        const key = tr.drums ? this.DRUM_NOTES[n.key] : n.key;
        if (typeof key !== "number" || key < 0 || key > 127) return;
        const v = Math.max(1, Math.min(127, Math.round((n.vel ?? SoundPad.DEFAULT_VEL) * 127)));
        const on = tick(n.step), off = Math.max(on + 1, tick(n.step + (tr.drums ? Math.min(1, n.len) : n.len)));
        ev.push({ tick: on, order: 2, data: [0x90 | c, key, v] });
        ev.push({ tick: off, order: 1, data: [0x80 | c, key, 0] });
      });
      chunks.push(this._track(ev));
    });
    return new Uint8Array([...head, ...chunks.flat()]);
  },

  /** Tempo changes of a song as { step, bpm } (from the Song · Tempo lane), one per bar where it moves. */
  _tempoEvents(project) {
    const T = SoundPad.Tempo;
    if (!T.changes(project)) return [];
    const end = SoundPad.Lines.isLines(project) ? SoundPad.Lines.length(project) : SoundPad.Project.songRange(project).end;
    const out = [];
    let last = T.bpmAt(project, 0);
    for (let s = 1; s < end; s++) {
      const b = T.bpmAt(project, s);
      if (b !== last) { out.push({ step: s, bpm: b }); last = b; }
    }
    return out;
  },

  /** The whole song (every track / line that plays notes, as heard: clips written out). */
  fromProject(project) {
    const P = SoundPad.Project, L = SoundPad.Lines;
    const lines = L.isLines(project) ? project : SoundPad.Arrange.toLines(project);
    const tracks = lines.tracks
      .filter((t) => t.type !== "audio" && t.notes && t.notes.length)
      .map((t) => ({ name: t.name, drums: t.type === "drums", notes: t.notes }));
    return this.write({ bpm: project.bpm, meter: project.meter || { num: 4, den: 4 }, tempo: this._tempoEvents(project), tracks, name: project.name });
  },

  /** One part (Patterns) as a one-track file. */
  partToMidi(part, track, project) {
    return this.write({
      bpm: project.bpm, meter: project.meter || { num: 4, den: 4 }, name: part.name,
      tracks: [{ name: part.name, drums: track.type === "drums", notes: part.notes }],
    });
  },

  // --- Reading ---------------------------------------------------------------

  read(buffer) {
    const d = new DataView(buffer);
    let pos = 0;
    const str = (n) => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(pos + i)); return s; };
    if (str(4) !== "MThd") throw new Error("not a MIDI file");
    const hlen = d.getUint32(4);
    const ntracks = d.getUint16(10), division = d.getUint16(12);
    if (division & 0x8000) throw new Error("SMPTE-timed MIDI files aren't supported");
    const ppq = division;
    pos = 8 + hlen;
    let bpm = null, meter = null;
    const byChannel = new Map();        // "track:channel" → { name, channel, program, notes }
    for (let t = 0; t < ntracks && pos < d.byteLength; t++) {
      if (str(4) !== "MTrk") break;
      const len = d.getUint32(pos + 4);
      let p = pos + 8;
      const end = p + len;
      pos = end;
      let tick = 0, running = 0, name = "";
      const open = new Map();           // channel|key → [{ tick, vel }]
      const vlq = () => { let n = 0, b; do { b = d.getUint8(p++); n = (n << 7) | (b & 0x7f); } while (b & 0x80); return n; };
      const chan = (c) => {
        const k = t + ":" + c;
        if (!byChannel.has(k)) byChannel.set(k, { name: "", channel: c, program: 0, notes: [], trackName: () => name });
        return byChannel.get(k);
      };
      while (p < end) {
        tick += vlq();
        let status = d.getUint8(p);
        if (status & 0x80) p++; else status = running;
        if (status === 0xff) {
          const type = d.getUint8(p++), n = vlq();
          if (type === 0x51 && bpm === null && n === 3) bpm = 60000000 / ((d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2));
          if (type === 0x58 && meter === null && n >= 2) meter = { num: d.getUint8(p), den: Math.pow(2, d.getUint8(p + 1)) };
          if (type === 0x03 && !name) name = new TextDecoder().decode(new Uint8Array(buffer, p, n)).trim();
          p += n;
          continue;
        }
        if (status === 0xf0 || status === 0xf7) { p += vlq(); continue; }
        running = status;
        const type = status & 0xf0, c = status & 0x0f;
        const a = d.getUint8(p++);
        const b = type === 0xc0 || type === 0xd0 ? 0 : d.getUint8(p++);
        if (type === 0xc0) chan(c).program = a;
        if (type === 0x90 && b > 0) {
          const k = c + "|" + a;
          if (!open.has(k)) open.set(k, []);
          open.get(k).push({ tick, vel: b });
        } else if (type === 0x80 || (type === 0x90 && b === 0)) {
          const k = c + "|" + a, q = open.get(k);
          if (q && q.length) {
            const on = q.shift();
            chan(c).notes.push({ on: on.tick, off: tick, key: a, vel: on.vel });
          }
        }
      }
    }
    // Ticks → steps on the 1/6-step lattice (16ths, 1/32s and triplets stay exact).
    const q = (ticks) => Math.round((ticks / ppq) * 4 * 6) / 6;
    const tracks = [...byChannel.values()].filter((c) => c.notes.length).map((c) => {
      const drums = c.channel === 9;
      const notes = c.notes.map((n) => {
        const step = q(n.on);
        const key = drums ? SoundPad.Midi.GM_DRUMS[n.key] : n.key;
        return key === undefined ? null : { step, len: drums ? 1 : Math.max(1 / 6, q(n.off) - step), key, vel: +(n.vel / 127).toFixed(3) };
      }).filter(Boolean).sort((x, y) => x.step - y.step);
      return { name: c.trackName() || (drums ? "Drums" : `Channel ${c.channel + 1}`), drums, channel: c.channel, program: c.program, notes };
    }).filter((t) => t.notes.length);
    return { bpm: bpm ? Math.round(bpm) : null, meter, tracks };
  },

  /** A Sound Pad instrument for an imported track: { type, preset } from its General MIDI program (0…127). */
  soundFor(program, drums, name = "") {
    if (drums) return { type: "drums", preset: "hard" };
    // No program set (0): guess from the track's name.
    if (!program && name) {
      if (/bass/i.test(name)) return { type: "synth", preset: "pluck-bass" };
      if (/pad|string|choir/i.test(name)) return { type: "synth", preset: "warm-pad" };
      if (/lead|melod|solo/i.test(name)) return { type: "synth", preset: "saw-lead" };
      if (/guitar|gtr/i.test(name)) return { type: "guitar", preset: "clean" };
    }
    const g = Math.floor((program || 0) / 8);
    if (g === 3) return { type: "guitar", preset: program >= 29 ? "crunch" : "clean" };
    if (g === 4) return { type: "bass-guitar", preset: "finger-bass" };
    const synth = ["e-piano", "mallet", "organ", "pluck", "pluck-bass", "strings", "strings", "brass-stab",
      "square-lead", "whistle-lead", "saw-lead", "warm-pad", "riser", "bell", "mallet", "riser"][g] || "e-piano";
    return { type: "synth", preset: synth };
  },
};
