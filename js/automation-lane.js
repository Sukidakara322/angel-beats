/* ------------------------------------------------------------------
 * Sound Pad — Automation lane (editor strip under a timeline)
 * Shows one automation lane (picked by the host: a line's volume, the
 * master fade…) as a curve of points on the host's timeline.
 *
 *   click            → add a point (and drag it)
 *   drag a point     → move it (time snaps to the grid; Alt = free)
 *   right-click / double-click a point → delete it
 *   Shift + drag     → draw: points every grid step along the mouse
 *
 *   new AutomationLane(canvas, {
 *     project, target: () => "trk:param",
 *     x: (step) => px, toStep: (px) => step, clipLeft, snap: () => steps,
 *     maxStep: () => steps, onChange() })
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.AutomationLane = class AutomationLane {
  constructor(canvas, o) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d");
    this.o = o;
    this.H = 72;
    this.PAD = 6;
    this.W = 0;
    this.drag = null;
    this.hover = null;       // { i } point under the mouse
    this.color = "#c79bff";

    canvas.addEventListener("pointerdown", (e) => this._down(e));
    canvas.addEventListener("pointermove", (e) => this._move(e));
    canvas.addEventListener("pointerup", () => this._up());
    canvas.addEventListener("pointercancel", () => this._up());
    canvas.addEventListener("pointerleave", () => { if (!this.drag) { this.hover = null; this.draw(); } });
    canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); this._deleteAt(e); });
    canvas.addEventListener("dblclick", (e) => this._deleteAt(e));
  }

  get A() { return SoundPad.Automation; }
  get lane() { return this.A.lane(this.o.project, this.o.target()); }
  get spec() { return this.A.spec(this.o.target(), this.o.project); }

  resize(width) {
    if (!width) return;
    const dpr = window.devicePixelRatio || 1;
    this.W = width;
    this.dpr = dpr;
    this.canvas.style.width = width + "px";
    this.canvas.style.height = this.H + "px";
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.draw();
  }

  _y(v) { return this.H - this.PAD - v * (this.H - this.PAD * 2); }
  _v(y) { return Math.min(1, Math.max(0, 1 - (y - this.PAD) / (this.H - this.PAD * 2))); }

  draw() {
    if (!this.W) return;
    const g = this.g, H = this.H, L = this.o.clipLeft, W = this.W;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath();
    g.rect(L, 0, W - L, H);
    g.clip();
    g.fillStyle = "#141920";
    g.fillRect(L, 0, W - L, H);

    // Bars / beats.
    const s0 = Math.max(0, Math.floor(this.o.toStep(L))), s1 = Math.ceil(this.o.toStep(W));
    const beatPx = this.o.x(SoundPad.Meter.beat) - this.o.x(0);
    const bt = SoundPad.Meter.beat, br = SoundPad.Meter.bar;
    for (let s = s0 - (s0 % bt); s <= s1; s += bt) {
      if (s % br && beatPx < 8) continue;
      g.fillStyle = s % br === 0 ? "#39424f" : "#222932";
      g.fillRect(Math.round(this.o.x(s)), 0, 1, H);
    }

    const lane = this.lane, spec = this.spec;
    const pts = lane ? lane.points : [];
    if (!pts.length) {
      // Empty: the default value as a dashed line + how to start.
      g.strokeStyle = "#4b5563";
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(L, Math.round(this._y(spec.def)) + 0.5);
      g.lineTo(W, Math.round(this._y(spec.def)) + 0.5);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "#6b7684";
      g.font = "12px Segoe UI, system-ui, sans-serif";
      g.fillText(`Click to add ${spec.label.toLowerCase()} points · Shift + drag to draw`, L + 10, 16);
      g.restore();
      return;
    }

    // Area + curve: flat before the first / after the last point.
    const path = () => {
      g.beginPath();
      g.moveTo(L, this._y(pts[0].v));
      pts.forEach((p) => g.lineTo(this.o.x(p.s), this._y(p.v)));
      g.lineTo(W, this._y(pts[pts.length - 1].v));
    };
    path();
    g.lineTo(W, H);
    g.lineTo(L, H);
    g.closePath();
    g.fillStyle = "rgba(199, 155, 255, 0.14)";
    g.fill();
    path();
    g.strokeStyle = this.color;
    g.lineWidth = 2;
    g.stroke();
    g.lineWidth = 1;

    pts.forEach((p, i) => {
      const x = this.o.x(p.s), y = this._y(p.v);
      if (x < L - 6 || x > W + 6) return;
      const hot = (this.hover && this.hover.i === i) || (this.drag && this.drag.i === i);
      g.fillStyle = hot ? "#ffffff" : this.color;
      g.beginPath();
      g.arc(x, y, hot ? 5 : 4, 0, Math.PI * 2);
      g.fill();
    });

    // Value of the point being touched.
    const show = this.drag ? this.drag.i : this.hover ? this.hover.i : -1;
    if (show >= 0 && pts[show]) {
      const p = pts[show], x = this.o.x(p.s), y = this._y(p.v);
      const text = `${spec.fmt(p.v)} · ${SoundPad.Lines.fmtPos(Math.floor(p.s))}`;
      g.font = "11px Segoe UI, system-ui, sans-serif";
      const tw = g.measureText(text).width + 10;
      const tx = Math.min(W - tw - 2, Math.max(L + 2, x + 8)), ty = y < 22 ? y + 8 : y - 22;
      g.fillStyle = "rgba(10, 13, 18, 0.9)";
      g.fillRect(tx, ty, tw, 16);
      g.fillStyle = "#e6ebf2";
      g.fillText(text, tx + 5, ty + 12);
    }
    g.restore();
  }

  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _hitPoint(x, y) {
    const lane = this.lane;
    if (!lane) return -1;
    let best = -1, bd = 8;
    lane.points.forEach((p, i) => {
      const d = Math.hypot(this.o.x(p.s) - x, this._y(p.v) - y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  _snapStep(x, free) {
    const raw = Math.max(0, Math.min(this.o.maxStep(), this.o.toStep(x)));
    if (free) return Math.round(raw * 4) / 4;
    const u = this.o.snap();
    return Math.round(raw / u) * u;
  }

  _down(e) {
    if (e.button !== 0) return;
    const { x, y } = this._pos(e);
    if (x < this.o.clipLeft) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    const lane = this.A.ensure(this.o.project, this.o.target());
    if (e.shiftKey) {
      this.drag = { draw: true, i: -1 };
      this._drawAt(lane, x, y, e.altKey);
      return;
    }
    let i = this._hitPoint(x, y);
    if (i < 0) {
      const s = this._snapStep(x, e.altKey);
      lane.points.push({ s, v: this._v(y) });
      lane.points.sort((a, b) => a.s - b.s);
      i = lane.points.findIndex((p) => p.s === s && Math.abs(p.v - this._v(y)) < 1e-9);
    }
    this.drag = { i };
    this._changed();
  }

  /** Shift + drag: one point per grid step, replacing what was there. */
  _drawAt(lane, x, y, free) {
    const s = this._snapStep(x, free);
    const v = this._v(y);
    const hit = lane.points.find((p) => Math.abs(p.s - s) < 1e-6);
    if (hit) hit.v = v;
    else { lane.points.push({ s, v }); lane.points.sort((a, b) => a.s - b.s); }
    this._changed();
  }

  _move(e) {
    const { x, y } = this._pos(e);
    if (!this.drag) {
      const i = this._hitPoint(x, y);
      const h = i >= 0 ? { i } : null;
      if ((h && h.i) !== (this.hover && this.hover.i)) { this.hover = h; this.draw(); }
      this.canvas.style.cursor = h ? "grab" : "crosshair";
      return;
    }
    const lane = this.lane;
    if (!lane) return;
    if (this.drag.draw) { this._drawAt(lane, x, y, e.altKey); return; }
    const pts = lane.points, i = this.drag.i, p = pts[i];
    if (!p) return;
    // A point stays between its neighbours (equal is fine: a sudden jump).
    const lo = i > 0 ? pts[i - 1].s : 0, hi = i < pts.length - 1 ? pts[i + 1].s : this.o.maxStep();
    p.s = Math.min(hi, Math.max(lo, this._snapStep(x, e.altKey)));
    p.v = this._v(y);
    this._changed();
  }

  _up() {
    if (!this.drag) return;
    this.drag = null;
    this.A.prune(this.o.project);
    this.draw();
    this.o.onChange();
  }

  _deleteAt(e) {
    const { x, y } = this._pos(e);
    const i = this._hitPoint(x, y);
    const lane = this.lane;
    if (i < 0 || !lane) return;
    lane.points.splice(i, 1);
    this.hover = null;
    this.A.prune(this.o.project);
    this._changed();
  }

  _changed() {
    this.draw();
    this.o.onChange();
  }
};
