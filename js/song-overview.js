/* ------------------------------------------------------------------
 * Sound Pad — Song overview (under the transport, in every tab)
 *
 *   Length 2:34 · 64 bars        [ Intro | Verse | Chorus | … ▮ … ]   −13.2 LUFS
 *   Position 1:02 · bar 25
 *
 * The whole song at a glance: how long it is (time with tempo changes,
 * and bars), the sections (markers), the loop region and where the
 * playhead is. Click the strip to loop the section under the mouse
 * (click outside any section = loop off). On the right: the master's
 * loudness, and a warning when the limiter is squashing the mix
 * (its AVERAGE gain reduction over ~3 s, not the odd transient).
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.SongOverview = class SongOverview {
  constructor(root, { engine, onLoop }) {
    this.root = root;
    this.engine = engine;
    this.onLoop = onLoop || (() => {});
    this.project = null;
    this.pos = null;           // song step under the playhead (null = stopped)
    this._next = 0;            // when the layout (length, sections) is recomputed next
    root.innerHTML = `
      <div class="sb-info"><b data-r="len">0:00</b><span data-r="pos">empty song</span></div>
      <canvas class="sb-canvas" data-r="cv"></canvas>
      <span class="master-chip" data-r="chip" title="Loudness of the master output while playing (short-term LUFS)">— LUFS</span>`;
    this.lenEl = root.querySelector('[data-r="len"]');
    this.posEl = root.querySelector('[data-r="pos"]');
    this.cv = root.querySelector('[data-r="cv"]');
    this.chip = root.querySelector('[data-r="chip"]');
    this.cv.addEventListener("click", (e) => this._click(e));
    this.cv.addEventListener("mousemove", (e) => this._hover(e));
  }

  setProject(project) {
    this.project = project;
    this.pos = null;
    this._next = 0;
  }

  get L() { return SoundPad.Lines; }
  get P() { return SoundPad.Project; }

  /** The song's own length in steps (last note / clip, rounded up to a bar) and its exact end. */
  _length() {
    const p = this.project;
    const lines = this.L.isLines(p);
    const end = lines ? this.L.end(p) : this.P.songEnd(p);
    const bar = SoundPad.Meter.bar;
    return { end, steps: end ? Math.ceil(end / bar) * bar : 0 };
  }

  /** "2:34" (or "1:02.5" with tenths). */
  static fmt(sec, tenths = false) {
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return `${m}:${tenths ? s.toFixed(1).padStart(4, "0") : String(Math.floor(s)).padStart(2, "0")}`;
  }

  /** The loop region (Lines: only while it's on), or null. */
  _loop() {
    const p = this.project;
    if (this.L.isLines(p)) return this.L.looping(p) ? p.loop : null;
    return p.timeline && p.timeline.loop;
  }

  /** Sections: markers → [{ name, start, end }]. */
  _sections(total) {
    const ms = this.P.markers(this.project).filter((m) => m.step < total);
    return ms.map((m, i) => ({ name: m.name, start: m.step, end: i + 1 < ms.length ? ms[i + 1].step : total }));
  }

  /** Every frame: `info` = the player's position info while playing (null when stopped). */
  tick(info) {
    if (!this.project) return;
    const now = performance.now();
    const step = info ? (info.songStep >= 0 ? info.songStep : null) : null;
    const changed = step !== this.pos;
    this.pos = step;
    if (now >= this._next) {
      this._next = now + 400;
      this._layout();
      this._draw();
      this._chip();
    } else if (changed) {
      this._draw();
    }
    if (changed) this._showPos();
  }

  _layout() {
    const p = this.project, T = SoundPad.Tempo;
    const { end, steps } = this._length();
    this.total = Math.max(steps, SoundPad.Meter.bar);
    this.sections = this._sections(this.total);
    const sec = steps ? T.timeBetween(p, 0, steps) : 0;
    const bars = steps / SoundPad.Meter.bar;
    this.lenEl.textContent = steps ? `${SongOverview.fmt(sec)} · ${bars} bar${bars === 1 ? "" : "s"}` : "0:00 · empty";
    this.lenEl.title = steps
      ? `The song is ${SongOverview.fmt(sec)} long (${bars} bars of ${SoundPad.Meter.label()}${T.changes(p) ? ", tempo changes included" : ` at ${p.bpm} BPM`}) — from bar 1 to the end of the last ${this.L.isLines(p) ? "note" : "clip"}`
      : "Nothing written yet";
    this.empty = !end;
    if (this.pos === null) this._showPos();
  }

  _showPos() {
    const p = this.project;
    if (this.pos === null) {
      const lp = this._loop();
      this.posEl.textContent = lp ? `loop ${this.L.fmtPos(lp.start)} → ${this.L.fmtPos(lp.end)}` : this.empty ? "write some notes" : "stopped";
      return;
    }
    const t = SoundPad.Tempo.timeBetween(p, 0, this.pos);
    this.posEl.textContent = `${SongOverview.fmt(t, true)} · bar ${Math.floor(this.pos / SoundPad.Meter.bar) + 1}`;
  }

  _xOf(step, w) { return (step / this.total) * w; }

  _draw() {
    const c = this.cv, dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (!w || !h || !this.total) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#0b0e12";
    g.fillRect(0, 0, w, h);
    const bar = SoundPad.Meter.bar, bars = this.total / bar;
    // Sections (markers): coloured blocks with their names.
    const colors = SoundPad.PART_COLORS || ["#4dd0a7", "#ffb454", "#8fb3ff", "#ff7aa8", "#c79bff"];
    this.sections.forEach((s, i) => {
      const x0 = this._xOf(s.start, w), x1 = this._xOf(s.end, w);
      g.fillStyle = colors[i % colors.length] + "33";
      g.fillRect(x0, 0, x1 - x0, h);
      g.fillStyle = colors[i % colors.length];
      g.fillRect(x0, 0, 2, h);
      g.font = "11px Segoe UI, system-ui, sans-serif";
      g.save();
      g.beginPath();
      g.rect(x0, 0, Math.max(0, x1 - x0 - 2), h);
      g.clip();
      g.fillText(s.name, x0 + 5, 13);
      g.restore();
    });
    // Bar lines: every bar if there's room, else every 4 / 8 / 16.
    const every = [1, 2, 4, 8, 16, 32, 64].find((n) => (w / bars) * n >= 12) || 64;
    g.fillStyle = "#2a323d";
    for (let b = 0; b <= bars; b += every) g.fillRect(Math.round(this._xOf(b * bar, w)), h - 6, 1, 6);
    // Loop region.
    const lp = this._loop();
    if (lp) {
      const x0 = this._xOf(lp.start, w), x1 = this._xOf(Math.min(lp.end, this.total), w);
      g.fillStyle = "rgba(77, 163, 255, 0.18)";
      g.fillRect(x0, h - 10, x1 - x0, 10);
      g.fillStyle = "#4da3ff";
      g.fillRect(x0, h - 2, x1 - x0, 2);
    }
    // Playhead.
    if (this.pos !== null) {
      const x = Math.round(this._xOf(Math.min(this.pos, this.total), w));
      g.fillStyle = "#4da3ff";
      g.fillRect(x - 1, 0, 2, h);
    }
    if (this.empty) {
      g.fillStyle = "#5f6977";
      g.font = "12px Segoe UI, system-ui, sans-serif";
      g.fillText("The song's length shows here as you write it", 10, h / 2 + 4);
    }
  }

  _stepAt(e) {
    const r = this.cv.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * this.total;
  }

  _hover(e) {
    if (!this.total) return;
    const s = this._stepAt(e), sec = this.sections && this.sections.find((x) => s >= x.start && s < x.end);
    const t = SoundPad.Tempo.timeBetween(this.project, 0, Math.max(0, s));
    this.cv.title = `${SongOverview.fmt(t, true)} · bar ${Math.floor(s / SoundPad.Meter.bar) + 1}${sec ? ` · ${sec.name} — click to loop it` : " — click: loop off"}`;
  }

  _click(e) {
    if (!this.total) return;
    const s = this._stepAt(e), sec = this.sections.find((x) => s >= x.start && s < x.end);
    this.onLoop(sec ? { start: sec.start, end: sec.end, name: sec.name } : null);
    this._next = 0;
  }

  /** Loudness + limiter warning (4× a second). */
  _chip() {
    const e = this.engine;
    if (!e.isPlaying || !e.loudness) {
      this.chip.classList.remove("hot");
      this.chip.textContent = "— LUFS";
      this.chip.title = "Loudness of the master output while playing (short-term LUFS) — and a warning when the limiter squashes the mix";
      return;
    }
    const st = e.loudness.read().shortTerm;
    const lim = e.limitingDb();
    const lu = Number.isFinite(st) ? `${st.toFixed(1)} LUFS` : "— LUFS";
    const hot = lim > 3;
    this.chip.classList.toggle("hot", hot);
    this.chip.textContent = hot ? `⚠ Limiter −${lim.toFixed(1)} dB · ${lu}` : `${lu}${lim > 0.5 ? ` · limiter −${lim.toFixed(1)} dB` : ""}`;
    this.chip.title = hot
      ? `The master limiter is constantly pulling the mix down by ${lim.toFixed(1)} dB on average — that flattens punch and pumps. ` +
        "Pull the loudest tracks' faders down (or Master → Loudness back) until this goes away; then use Loudness to get level on purpose."
      : "Loudness of the master output (short-term LUFS) and the limiter's average gain reduction. Streaming: about −14 LUFS; loud rock / metal: −9…−7.";
  }
};
