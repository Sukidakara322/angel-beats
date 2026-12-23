/* ------------------------------------------------------------------
 * Sound Pad — Project model
 * Pure data + helpers (no audio, no DOM). A project is what gets saved.
 *
 *   Project {
 *     version: 3, name, bpm,
 *     tracks:   [{ id, name, type, preset, params, volume, pan, mute, solo, fx, currentPartId }],
 *               type = instrument engine ("drums" | "synth" | "guitar" | "bass-guitar"),
 *               preset = its sound, params = this track's tweaks on top of the preset,
 *               volume = fader (linear gain, 1 = 0 dB), pan -1…1,
 *               fx = the track's mixer effects (see TRACK_FX_DEFAULTS)
 *     mix:      { master, reverbReturn, reverbSize, delayReturn, delayTime, delayFeedback }
 *               — the shared effect buses + master fader (see MIX_DEFAULTS)
 *     parts:    [{ id, trackId, name, minLength, notes: [{ step, len, key, vel }] }],
 *     timeline: { clips: [{ id, trackId, partId, start, length }],
 *                 loop: { start, end } | null }
 *   }
 *
 * Everything is measured in 16th-note steps (BAR = 16 steps, 4/4).
 *
 * Parts have no fixed length: a part is as long as its content, rounded
 * up to whole bars (min 1 bar). `minLength` (0 = auto) lets you keep it
 * longer, e.g. to leave an empty bar at the end.
 *
 * The timeline is free: a clip places a part on its track's lane at any
 * `start`. `length` null = the clip follows the part's length; a number
 * = the clip repeats the part (longer) or cuts it short (shorter).
 * If clips overlap in a lane, the one that starts later wins.
 *
 * Notes: `key` is a drum id ("kick") or a MIDI number (33), `len` is in
 * steps, `vel` is 0..1 (SoundPad.DEFAULT_VEL = normal).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Project = {
  VERSION: 3,
  get BAR() { return SoundPad.Meter.bar; },   // steps per bar (time signature, js/timing.js)
  MAX_PART_STEPS: 32 * 16,        // 32 bars
  MAX_SONG_STEPS: 999 * 16,
  MAX_TRACKS: 32,
  // Every track type (a sampler's preset is its audio file, so it has no default).
  DEFAULT_PRESETS: { drums: "hard", synth: "growl-bass", guitar: "clean", "bass-guitar": "metal-bass", sampler: null, audio: "audio" },

  /**
   * A track's mixer effects. Every value at its default = no effect.
   *   EQ / compressor / de-esser / width: see the comments in the object
   *   chorus 0…1 · reverb/delay = send amounts 0…1
   *   duckSource = track id that ducks this one ("" = off; a drum track ducks on kicks only)
   *   duck 0…1 = how deep · duckRelease ms = how fast it comes back
   *   Performance (applied when notes are played, see js/perform.js):
   *   humTime ms = timing spread · humVel 0…1 = velocity spread
   *   double 0…1 = double-tracking: a second take, the two panned apart by this much (0 = off)
   *   drive 0…1 = saturation (tape-like warmth / grit) before the EQ
   */
  TRACK_FX_DEFAULTS: {
    // Parametric EQ: low cut / high cut (Hz) · low + high shelves (dB, Hz) · two bell bands (dB, Hz, Q)
    lowCut: 20, highCut: 20000,
    eqLow: 0, eqLowFreq: 120, eqHigh: 0, eqHighFreq: 6000,
    eqMid: 0, eqMidFreq: 1000, eqMidQ: 0.9, eqMid2: 0, eqMid2Freq: 3000, eqMid2Q: 1.2,
    // Compressor: threshold dB (0 = off) · ratio · attack / release ms · make-up dB
    compThresh: 0, compRatio: 4, compAttack: 5, compRelease: 200, compMakeup: 0,
    chorus: 0, reverb: 0, delay: 0,
    duckSource: "", duck: 0.6, duckRelease: 180,
    humTime: 0, humVel: 0, double: 0, drive: 0,
    // gate dB (−80 = off) · tAttack / tSustain −1…1 = transient shaper (js/dynamics-worklet.js)
    gate: -80, tAttack: 0, tSustain: 0,
    // de-esser: amount 0…1 (0 = off) on the band above deEssFreq · width: stereo 0 (mono) … 1 … 2 (wider)
    deEss: 0, deEssFreq: 6500, width: 1,
  },

  /**
   * A saved fx object → a complete, current one. Songs from before the full
   * compressor had one "comp" knob (0…1): it becomes the same threshold /
   * ratio / make-up on the new controls, so they sound as they did.
   */
  cleanFx(fx) {
    const src = fx && typeof fx === "object" ? fx : {};
    const out = { ...this.TRACK_FX_DEFAULTS, ...src };
    if (src.comp > 0 && src.compThresh === undefined) {
      const c = Math.min(1, src.comp);
      out.compThresh = Math.round(-30 * c * 10) / 10;
      out.compRatio = Math.round((1 + 7 * c) * 10) / 10;
      out.compMakeup = Math.round(6 * c * 10) / 10;
    }
    delete out.comp;
    return out;
  },

  /** Shared buses + master. Returns/master are linear gains; reverbSize in seconds. */
  MIX_DEFAULTS: {
    master: 1,
    // reverbIr: "" = synthetic room, "algo:hall" / "algo:plate" / "algo:room" = algorithmic, else an IR file
    reverbReturn: 0.8, reverbSize: 2.2, reverbIr: "",
    reverbDamp: 0.35, reverbPre: 12, reverbLowCut: 20, reverbHighCut: 20000,
    delayReturn: 0.7, delayTime: "1/8d", delayFeedback: 0.35,
    // Master section: glue = bus compressor 0…1, loudness = dB pushed into the limiter (0…12)
    glue: 0, loudness: 0, multiband: 0,
  },

  /** Delay times, synced to the tempo: [id, length in beats]. */
  DELAY_TIMES: [["1/16", 0.25], ["1/8", 0.5], ["1/8d", 0.75], ["1/4", 1], ["1/4d", 1.5], ["1/2", 2]],

  uid(prefix) {
    return prefix + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  },

  /** A fresh project with the default Drums + Bass tracks. */
  create(name = "") {
    const p = {
      version: this.VERSION,
      name,
      bpm: 120,
      swing: 50,
      meter: { num: 4, den: 4 },
      tracks: [],
      parts: [],
      timeline: { clips: [], loop: null },
      mix: { ...this.MIX_DEFAULTS },
      buses: [],
      automation: [],
      markers: [],
    };
    this.addTrack(p, "drums", "Drums", "hard");
    this.addTrack(p, "synth", "Bass", "growl-bass");
    return p;
  },

  // --- Tracks --------------------------------------------------------

  /** Add a track (with one empty part) and return it. Names are made unique ("Pad", "Pad 2"). */
  addTrack(p, type, name, preset) {
    const track = {
      id: this.uid("trk"),
      name: this._uniqueTrackName(p, name),
      type,
      preset: preset || this.DEFAULT_PRESETS[type] || null,
      params: {},
      volume: 1,
      pan: 0,
      mute: false,
      solo: false,
      fx: { ...this.TRACK_FX_DEFAULTS },
      bus: "",
      currentPartId: null,
    };
    p.tracks.push(track);
    this.addPart(p, track.id);
    return track;
  },

  track(p, id) {
    return p.tracks.find((t) => t.id === id) || null;
  },

  _uniqueTrackName(p, base, exceptId) {
    const names = new Set(p.tracks.filter((t) => t.id !== exceptId).map((t) => t.name));
    if (!names.has(base)) return base;
    for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
  },

  renameTrack(p, trackId, name) {
    const track = this.track(p, trackId);
    const clean = (name || "").trim().slice(0, 30);
    if (track && clean) track.name = this._uniqueTrackName(p, clean, trackId);
  },

  /** Change a track's sound (same engine type keeps all its parts playable). Tweaks reset. */
  setTrackPreset(p, trackId, preset) {
    const track = this.track(p, trackId);
    if (!track) return;
    track.preset = preset;
    track.params = {};
  },

  /** Tweak one sound control of a track (stored on top of its preset). */
  setTrackParam(p, trackId, id, value) {
    const track = this.track(p, trackId);
    if (track) track.params = { ...track.params, [id]: value };
  },

  resetTrackParams(p, trackId) {
    const track = this.track(p, trackId);
    if (track) track.params = {};
  },

  // --- Mixer ---------------------------------------------------------

  setTrackFx(p, trackId, id, value) {
    const track = this.track(p, trackId);
    if (track && id in this.TRACK_FX_DEFAULTS) track.fx = { ...track.fx, [id]: value };
  },

  resetTrackFx(p, trackId) {
    const track = this.track(p, trackId);
    if (track) track.fx = { ...this.TRACK_FX_DEFAULTS };
  },

  /** Does the track use any effect (anything off its default)? Sidechain counts once a source is set. */
  hasFx(track) {
    const d = this.TRACK_FX_DEFAULTS, fx = track.fx || {};
    return Object.keys(d).some((k) => k !== "duck" && k !== "duckRelease" && fx[k] !== undefined && fx[k] !== d[k]);
  },

  setMix(p, id, value) {
    if (id in this.MIX_DEFAULTS) p.mix = { ...p.mix, [id]: value };
  },

  /** Swing in % of an 8th note: 50 = straight … 75 = hard shuffle. */
  clampSwing(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(75, Math.max(50, Math.round(n))) : 50;
  },

  delayBeats(id) {
    const hit = this.DELAY_TIMES.find(([k]) => k === id);
    return hit ? hit[1] : 0.75;
  },

  /**
   * Delete a track with all its parts and clips. The last track can't be
   * deleted (returns false).
   */
  deleteTrack(p, trackId) {
    if (p.tracks.length <= 1 || !this.track(p, trackId)) return false;
    p.tracks = p.tracks.filter((t) => t.id !== trackId);
    p.parts = p.parts.filter((x) => x.trackId !== trackId);
    p.timeline.clips = p.timeline.clips.filter((c) => c.trackId !== trackId);
    p.tracks.forEach((t) => { if (t.fx && t.fx.duckSource === trackId) t.fx = { ...t.fx, duckSource: "" }; });
    SoundPad.Automation.dropTrack(p, trackId);
    return true;
  },

  // --- Group buses (both kinds of projects) ----------------------------
  // A bus is a mixer channel that tracks can be sent to instead of the master
  // ("Drums", "Guitars"…): one fader + one effect chain for the whole group.
  // It has the same mixer fields as a track (volume, pan, mute, fx), type "bus".

  MAX_BUSES: 8,

  buses(p) {
    if (!Array.isArray(p.buses)) p.buses = [];
    return p.buses;
  },

  bus(p, id) {
    return this.buses(p).find((b) => b.id === id) || null;
  },

  addBus(p, name = "Bus") {
    if (this.buses(p).length >= this.MAX_BUSES) return null;
    const names = new Set(this.buses(p).map((b) => b.name));
    let n = name;
    for (let i = 2; names.has(n); i++) n = `${name} ${i}`;
    const bus = { id: this.uid("bus"), name: n, type: "bus", volume: 1, pan: 0, mute: false, solo: false, fx: { ...this.TRACK_FX_DEFAULTS } };
    this.buses(p).push(bus);
    return bus;
  },

  renameBus(p, id, name) {
    const bus = this.bus(p, id), clean = (name || "").trim().slice(0, 30);
    if (bus && clean) bus.name = clean;
  },

  deleteBus(p, id) {
    p.buses = this.buses(p).filter((b) => b.id !== id);
    p.tracks.forEach((t) => { if (t.bus === id) t.bus = ""; });
    SoundPad.Automation.dropTrack(p, id);
  },

  /** Send a track to a bus ("" = straight to the master). */
  setTrackBus(p, trackId, busId) {
    const t = this.track(p, trackId);
    if (t) t.bus = busId && this.bus(p, busId) ? busId : "";
  },

  /** Clean up buses + each track's bus + automation (used by both kinds' loaders). */
  normalizeRouting(p) {
    p.buses = (Array.isArray(p.buses) ? p.buses : []).slice(0, this.MAX_BUSES).map((b) => ({
      id: b.id || this.uid("bus"),
      name: (b.name || "Bus").slice(0, 30),
      type: "bus",
      volume: b.volume ?? 1,
      pan: b.pan ?? 0,
      mute: !!b.mute,
      solo: false,
      fx: { ...this.cleanFx(b.fx), duckSource: "", double: 0, humTime: 0, humVel: 0 },
    }));
    const busIds = new Set(p.buses.map((b) => b.id));
    p.tracks.forEach((t) => { t.bus = busIds.has(t.bus) ? t.bus : ""; });
    const ids = new Set([...p.tracks.map((t) => t.id), ...busIds]);
    p.automation = SoundPad.Automation.normalize(p.automation, ids);
    p.markers = SoundPad.Project.normalizeMarkers(p.markers);
  },

  // --- Markers (both kinds): named song positions ("Verse", "Chorus"…) ----------

  normalizeMarkers(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((m) => m && Number.isFinite(m.step) && m.step >= 0)
      .map((m) => ({ id: m.id || this.uid("mrk"), step: Math.round(m.step), name: String(m.name || "Marker").slice(0, 24) }))
      .sort((a, b) => a.step - b.step);
  },

  markers(p) {
    if (!Array.isArray(p.markers)) p.markers = [];
    return p.markers;
  },

  addMarker(p, step, name) {
    const m = { id: this.uid("mrk"), step: Math.max(0, Math.round(step)), name: (name || "Marker").slice(0, 24) };
    this.markers(p).push(m);
    p.markers.sort((a, b) => a.step - b.step);
    return m;
  },

  removeMarker(p, id) {
    p.markers = this.markers(p).filter((m) => m.id !== id);
  },

  // --- Parts ---------------------------------------------------------

  part(p, id) {
    return p.parts.find((x) => x.id === id) || null;
  },

  partsOf(p, trackId) {
    return p.parts.filter((x) => x.trackId === trackId);
  },

  /** The part currently open in a track's editor (and looped in pattern mode). */
  currentPart(p, track) {
    return this.part(p, track.currentPartId);
  },

  setCurrentPart(p, trackId, partId) {
    const part = this.part(p, partId);
    if (part && part.trackId === trackId) this.track(p, trackId).currentPartId = partId;
  },

  /** "Drums 1", "Drums 2"… — first name not already used on this track. */
  _uniqueName(p, trackId, base, numbered) {
    const names = new Set(this.partsOf(p, trackId).map((x) => x.name));
    if (!numbered && !names.has(base)) return base;
    for (let n = numbered ? 1 : 2; ; n++) {
      const candidate = `${base} ${n}`;
      if (!names.has(candidate)) return candidate;
    }
  },

  /** Add an empty part to a track and make it the current part. */
  addPart(p, trackId, name) {
    const track = this.track(p, trackId);
    const part = {
      id: this.uid("prt"),
      trackId,
      name: name || this._uniqueName(p, trackId, track.name, true),
      minLength: 0,
      notes: [],
    };
    p.parts.push(part);
    track.currentPartId = part.id;
    return part;
  },

  /** Copy a part (notes included), place it right after the original, make it current. */
  duplicatePart(p, partId) {
    const src = this.part(p, partId);
    if (!src) return null;
    const copy = {
      id: this.uid("prt"),
      trackId: src.trackId,
      name: this._uniqueName(p, src.trackId, `${src.name} copy`, false),
      minLength: src.minLength || 0,
      notes: src.notes.map((n) => ({ ...n })),
    };
    p.parts.splice(p.parts.indexOf(src) + 1, 0, copy);
    this.track(p, src.trackId).currentPartId = copy.id;
    return copy;
  },

  renamePart(p, partId, name) {
    const part = this.part(p, partId);
    const clean = (name || "").trim().slice(0, 40);
    if (part && clean) part.name = clean;
  },

  /**
   * Delete a part and every clip that uses it. A track always keeps at
   * least one part, so deleting the last one is refused (returns false).
   */
  deletePart(p, partId) {
    const part = this.part(p, partId);
    if (!part) return false;
    const siblings = this.partsOf(p, part.trackId);
    if (siblings.length <= 1) return false;

    const idx = siblings.indexOf(part);
    p.parts.splice(p.parts.indexOf(part), 1);
    p.timeline.clips = p.timeline.clips.filter((c) => c.partId !== partId);

    const track = this.track(p, part.trackId);
    if (track.currentPartId === partId) {
      const next = siblings[idx + 1] || siblings[idx - 1];
      track.currentPartId = next.id;
    }
    return true;
  },

  // --- Part length ---------------------------------------------------

  _ceilBar(steps) {
    return Math.ceil(steps / this.BAR) * this.BAR;
  },

  /** Step just past the last note's end (0 for an empty part). */
  contentEnd(part) {
    let end = 0;
    for (const n of part.notes) end = Math.max(end, n.step + n.len);
    return end;
  },

  /** Shortest length the part can have: its content rounded up to a bar (min 1 bar). */
  autoLength(part) {
    return Math.min(this.MAX_PART_STEPS, Math.max(this.BAR, this._ceilBar(this.contentEnd(part))));
  },

  /** The part's length in steps: content (rounded to bars) or its fixed minimum, whichever is longer. */
  partLength(part) {
    return Math.min(this.MAX_PART_STEPS, Math.max(this.autoLength(part), part.minLength || 0));
  },

  /** Is the part longer than its content on purpose? */
  isFixedLength(part) {
    return (part.minLength || 0) > this.autoLength(part);
  },

  /**
   * Set the length (rounded to bars). It can't be shorter than the
   * content; setting it to the content length (or 0) means "auto".
   */
  setPartLength(part, steps) {
    const want = Math.min(this.MAX_PART_STEPS, this._ceilBar(Math.max(0, steps)));
    part.minLength = want > this.autoLength(part) ? want : 0;
  },

  // --- Timeline (song) ----------------------------------------------

  clipsOf(p, trackId) {
    return p.timeline.clips.filter((c) => c.trackId === trackId);
  },

  /** How long a clip is on the timeline (its own length, or its part's). */
  clipLength(p, clip) {
    if (clip.length) return clip.length;
    const part = this.part(p, clip.partId);
    return part ? this.partLength(part) : this.BAR;
  },

  /** Place a part on its track's lane. */
  addClip(p, partId, start, length = null) {
    const part = this.part(p, partId);
    if (!part) return null;
    const clip = {
      id: this.uid("clp"),
      trackId: part.trackId,
      partId,
      start: Math.max(0, Math.round(start)),
      length: length ? Math.max(1, Math.round(length)) : null,
    };
    p.timeline.clips.push(clip);
    return clip;
  },

  removeClip(p, clip) {
    const i = p.timeline.clips.indexOf(clip);
    if (i !== -1) p.timeline.clips.splice(i, 1);
  },

  /** Set a clip's length; matching its part's length switches back to "follow the part". */
  setClipLength(p, clip, steps) {
    const part = this.part(p, clip.partId);
    const len = Math.max(1, Math.round(steps));
    clip.length = part && len === this.partLength(part) ? null : len;
  },

  /** The clip sounding at `step` in a lane (later-starting clips win overlaps). */
  clipAt(p, trackId, step) {
    let hit = null;
    for (const c of p.timeline.clips) {
      if (c.trackId !== trackId || c.start > step) continue;
      if (step < c.start + this.clipLength(p, c) && (!hit || c.start >= hit.start)) hit = c;
    }
    return hit;
  },

  /**
   * Song step where `clip` stops sounding, seen from `step` (a step it is
   * playing): its own end, or where a later-starting clip on the same lane
   * takes over — whichever comes first. Notes are cut there.
   */
  clipStopAt(p, clip, step) {
    let stop = clip.start + this.clipLength(p, clip);
    for (const c of p.timeline.clips) {
      if (c !== clip && c.trackId === clip.trackId && c.start > step && c.start < stop) stop = c.start;
    }
    return stop;
  },

  /** Step just past the end of the last clip (0 for an empty song). */
  songEnd(p) {
    let end = 0;
    for (const c of p.timeline.clips) end = Math.max(end, c.start + this.clipLength(p, c));
    for (const t of p.tracks) for (const c of t.audio || []) end = Math.max(end, SoundPad.Tempo.clipEnd(p, c));
    return end;
  },

  /** Step range the song plays: the loop if set, else 0 → song end rounded up to a bar (min 1 bar). */
  songRange(p) {
    const loop = p.timeline.loop;
    if (loop) return { start: loop.start, end: loop.end };
    return { start: 0, end: Math.max(this.BAR, this._ceilBar(this.songEnd(p))) };
  },

  setLoop(p, start, end) {
    const s = Math.max(0, Math.round(Math.min(start, end)));
    const e = Math.min(this.MAX_SONG_STEPS, Math.round(Math.max(start, end)));
    p.timeline.loop = e > s ? { start: s, end: e } : null;
  },

  clearLoop(p) {
    p.timeline.loop = null;
  },

  clearTimeline(p) {
    p.timeline.clips = [];
    p.timeline.loop = null;
  },

  // --- Notes ---------------------------------------------------------

  /** Note that starts exactly at (step, key). */
  findNote(part, step, key) {
    return part.notes.find((n) => n.step === step && n.key === key) || null;
  },

  /** Note of `key` that is sounding at `step` (covers it), latest start wins. */
  noteAt(part, step, key) {
    let hit = null;
    for (const n of part.notes) {
      if (n.key === key && n.step <= step && step < n.step + n.len && (!hit || n.step > hit.step)) hit = n;
    }
    return hit;
  },

  /** Add a note, replacing any note that starts at the same step & key. */
  addNote(part, { step, key, len = 1, vel = SoundPad.DEFAULT_VEL }) {
    part.notes = part.notes.filter((n) => !(n.step === step && n.key === key));
    const note = { step, len, key, vel };
    part.notes.push(note);
    return note;
  },

  removeNote(part, note) {
    const i = part.notes.indexOf(note);
    if (i !== -1) part.notes.splice(i, 1);
  },

  /** After a move/resize: drop other notes that now start at the same step & key. */
  dedupe(part, keep) {
    part.notes = part.notes.filter((n) => n === keep || !(n.step === keep.step && n.key === keep.key));
  },

  /** Turn the note at (step, key) on or off. Returns true if anything changed. */
  setNote(part, step, key, on, { len = 1, vel = SoundPad.DEFAULT_VEL } = {}) {
    const existing = this.findNote(part, step, key);
    if (on && !existing) {
      part.notes.push({ step, len, key, vel });
      return true;
    }
    if (!on && existing) {
      this.removeNote(part, existing);
      return true;
    }
    return false;
  },

  clearPart(part) {
    part.notes.length = 0;
  },

  /** An audio track's saved clips → valid ones (see js/audio-track.js). */
  cleanAudio(list) {
    return (Array.isArray(list) ? list : [])
      .filter((c) => c && typeof c.path === "string" && Number.isFinite(c.start) && c.start >= 0 && c.dur > 0)
      .map((c) => ({
        id: c.id || this.uid("aud"), path: c.path, start: Math.round(c.start * 6) / 6,
        offset: Math.max(0, +c.offset || 0), dur: +c.dur, gain: Number.isFinite(c.gain) ? Math.max(0, Math.min(4, c.gain)) : 1,
      }));
  },

  /** A saved note → a valid one (keeps its articulations, see SoundPad.ARTICULATIONS). */
  cleanNote(n, max) {
    // Positions / lengths on a 1/6-step lattice: 16ths, 1/32s (½) and triplets (⅔, 4⁄3) are exact.
    const q = (x) => Math.round(x * 6) / 6;
    const note = {
      step: q(n.step),
      len: Math.max(1 / 6, Math.min(q(n.len || 1), max - q(n.step))),
      key: n.key,
      vel: n.vel ?? SoundPad.DEFAULT_VEL,
    };
    const a = n.art;
    if (a && typeof a === "object") {
      const art = {};
      if (a.pm) art.pm = true;
      if (a.vib) art.vib = true;
      if (a.bend === 1 || a.bend === 2) art.bend = a.bend;
      if (a.slide === "in" || a.slide === "out") art.slide = a.slide;
      if (a.glide) art.glide = true;
      if (Object.keys(art).length) note.art = art;
    }
    return note;
  },

  // --- Loading -------------------------------------------------------

  /** Turn a saved record into a valid project (fills missing fields). */
  fromRecord(rec) {
    return this._normalize(JSON.parse(JSON.stringify(rec || {})));
  },

  _normalize(p) {
    const MAX = this.MAX_PART_STEPS;
    p.version = this.VERSION;
    p.name = p.name || "";
    p.bpm = p.bpm || 120;
    p.swing = this.clampSwing(p.swing);
    p.meter = SoundPad.Meter.clean(p.meter);
    p.tracks = Array.isArray(p.tracks) ? p.tracks : [];
    p.parts = Array.isArray(p.parts) ? p.parts : [];

    p.parts.forEach((part) => {
      part.notes = (part.notes || [])
        .filter((n) => n.step >= 0 && n.step < MAX)
        .map((n) => this.cleanNote(n, MAX));
      part.minLength = Math.min(MAX, this._ceilBar(Math.max(0, part.minLength || 0)));
    });

    p.tracks.forEach((t) => {
      if (t.type === "bass") { t.type = "synth"; t.preset = "growl-bass"; }   // pre-Phase-3 bass track
      if (!(t.type in this.DEFAULT_PRESETS)) t.type = "synth";
      t.preset = t.preset || this.DEFAULT_PRESETS[t.type];
      t.params = t.params && typeof t.params === "object" && !Array.isArray(t.params) ? t.params : {};
      t.volume = t.volume ?? 1;
      t.pan = t.pan ?? 0;
      t.mute = !!t.mute;
      t.solo = !!t.solo;
      t.fx = this.cleanFx(t.fx);
      if (t.type === "audio") t.audio = this.cleanAudio(t.audio);
      else delete t.audio;
    });
    // A sidechain source must be another track that exists.
    p.tracks.forEach((t) => {
      if (t.fx.duckSource && (t.fx.duckSource === t.id || !this.track(p, t.fx.duckSource))) t.fx.duckSource = "";
    });
    p.mix = { ...this.MIX_DEFAULTS, ...(p.mix && typeof p.mix === "object" ? p.mix : {}) };

    // Timeline: keep only clips whose part exists on the same track.
    const tl = p.timeline && Array.isArray(p.timeline.clips) ? p.timeline : { clips: [], loop: p.timeline?.loop };
    p.timeline = tl;
    tl.clips = tl.clips
      .filter((c) => {
        const part = this.part(p, c.partId);
        return part && part.trackId === c.trackId && this.track(p, c.trackId) && c.start >= 0;
      })
      .map((c) => ({
        id: c.id || this.uid("clp"),
        trackId: c.trackId,
        partId: c.partId,
        start: Math.round(c.start),
        length: c.length ? Math.max(1, Math.round(c.length)) : null,
      }));
    const loop = tl.loop;
    tl.loop = loop && loop.start >= 0 && loop.end > loop.start ? { start: loop.start, end: loop.end } : null;
    delete tl.slots;
    delete tl.cells;
    delete p.partSteps;

    if (!p.tracks.length) {
      this.addTrack(p, "drums", "Drums", "hard");
      this.addTrack(p, "synth", "Bass", "growl-bass");
    }
    p.tracks.forEach((t) => {
      if (!this.part(p, t.currentPartId)) {
        const first = this.partsOf(p, t.id)[0];
        if (first) t.currentPartId = first.id;
        else this.addPart(p, t.id);
      }
    });
    this.normalizeRouting(p);
    return p;
  },
};
