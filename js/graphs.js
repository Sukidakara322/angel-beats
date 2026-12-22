/* ------------------------------------------------------------------
 * Sound Pad — Graphs inside the Sound / Effects panels (drag to edit)
 *
 *   adsr    an envelope: drag the attack peak (time), the decay corner (time
 *           + sustain level) and the release end (time)
 *   filter  a synth filter's response: drag left / right = cutoff,
 *           up / down = resonance
 *   eq      a channel EQ: the whole curve (low cut, low shelf, two bells, high
 *           shelf, high cut) — drag a dot (left / right = frequency, up / down
 *           = gain), mouse wheel on a bell = its width (Q)
 *   meter   a live bar (e.g. the compressor's gain reduction)
 * Curves come from real BiquadFilterNodes (getFrequencyResponse), so what you
 * see is exactly what the audio does.
 *
 *   SoundPad.Graphs.create(canvas, item, { get(id), set(id, value, commit) }) → { draw() }
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Graphs = {
  F_MIN: 20, F_MAX: 20000,
  N: 160,

  _ctx() {
    if (!this.ctx) this.ctx = new OfflineAudioContext(1, 128, 44100);
    return this.ctx;
  },

  _freqs() {
    if (!this.freqs) {
      this.freqs = new Float32Array(this.N);
      for (let i = 0; i < this.N; i++) this.freqs[i] = this.F_MIN * Math.pow(this.F_MAX / this.F_MIN, i / (this.N - 1));
    }
    return this.freqs;
  },

  /** Magnitude (dB) of a chain of biquads [{ type, f, q, g }] at the graph frequencies. */
  response(chain) {
    const ctx = this._ctx(), fr = this._freqs(), N = this.N;
    const total = new Float32Array(N), mag = new Float32Array(N), ph = new Float32Array(N);
    chain.forEach((b) => {
      const f = ctx.createBiquadFilter();
      f.type = b.type;
      f.frequency.value = Math.min(b.f, 21000);
      if (b.q !== undefined) f.Q.value = b.q;
      if (b.g !== undefined) f.gain.value = b.g;
      f.getFrequencyResponse(fr, mag, ph);
      for (let i = 0; i < N; i++) total[i] += 20 * Math.log10(Math.max(1e-6, mag[i]));
    });
    return total;
  },

  xOfF(f, w) { return (Math.log(f / this.F_MIN) / Math.log(this.F_MAX / this.F_MIN)) * w; },
  fOfX(x, w) { return this.F_MIN * Math.pow(this.F_MAX / this.F_MIN, Math.min(1, Math.max(0, x / w))); },

  _setup(canvas) {
    const dpr = SoundPad.UI.dpr(), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#0b0e12";
    g.fillRect(0, 0, w, h);
    return { g, w, h };
  },

  _freqGrid(g, w, h) {
    g.font = "10px Segoe UI, system-ui, sans-serif";
    [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((f) => {
      const x = Math.round(this.xOfF(f, w));
      g.fillStyle = "#1c222b";
      g.fillRect(x, 0, 1, h);
      g.fillStyle = "#4f5966";
      g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 3, h - 3);
    });
  },

  _dot(g, x, y, color, label, hot) {
    g.beginPath();
    g.arc(x, y, hot ? 7 : 5.5, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = "#0b0e12";
    g.lineWidth = 2;
    g.stroke();
    if (label) {
      g.fillStyle = "#e6ebf2";
      g.font = "bold 9px Segoe UI, system-ui, sans-serif";
      g.fillText(label, x - 3, y - 9);
    }
  },

  /** Shared pointer handling: handles() → [{ x, y, drag(px, py) }]; nearest within 14 px is dragged. */
  _interact(canvas, api, handles, redraw, onWheel) {
    let drag = null, changed = new Set();
    const pt = (e) => SoundPad.UI.pt(e, canvas);
    canvas.addEventListener("pointerdown", (e) => {
      const p = pt(e);
      let best = null, bd = 196;
      handles().forEach((h) => { const d = (h.x - p.x) ** 2 + (h.y - p.y) ** 2; if (d < bd) { bd = d; best = h; } });
      if (!best) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      drag = best;
      changed = new Set();
      canvas.dataset.hot = best.id;
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = pt(e);
      if (!drag) {
        const near = handles().some((h) => (h.x - p.x) ** 2 + (h.y - p.y) ** 2 < 196);
        canvas.style.cursor = near ? "grab" : "default";
        return;
      }
      canvas.style.cursor = "grabbing";
      drag.drag(Math.min(p.w, Math.max(0, p.x)), Math.min(p.h, Math.max(0, p.y)), (id, v) => { changed.add(id); api.set(id, v, false); });
      redraw();
    });
    const up = () => {
      if (!drag) return;
      drag = null;
      delete canvas.dataset.hot;
      const vals = [...changed];
      changed = new Set();
      vals.forEach((id, i) => api.set(id, api.get(id), i === vals.length - 1));
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    if (onWheel) canvas.addEventListener("wheel", (e) => {
      const p = pt(e);
      const h = handles().find((x) => (x.x - p.x) ** 2 + (x.y - p.y) ** 2 < 400);
      if (!h || !onWheel(h, e.deltaY < 0 ? 1 : -1)) return;
      e.preventDefault();
      redraw();
    }, { passive: false });
  },

  create(canvas, item, api) {
    const kind = this[item.kind];
    if (!kind) return { draw() {} };
    const g = kind.call(this, canvas, item, api);
    requestAnimationFrame(() => g.draw());
    return g;
  },

  // --- ADSR ---------------------------------------------------------------

  adsr(canvas, item, api) {
    const ids = item.ids, T = { min: 0.001, max: 8 };
    const seg = (w) => w * 0.25;
    const tw = (t, w) => 6 + (Math.log(Math.max(T.min, t) / T.min) / Math.log(T.max / T.min)) * (seg(w) - 6);
    const tOf = (px, w) => T.min * Math.pow(T.max / T.min, Math.min(1, Math.max(0, (px - 6) / (seg(w) - 6))));
    const pad = 8;
    const geo = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const top = pad + 10, bot = h - pad;
      const a = api.get(ids.a), d = api.get(ids.d), s = api.get(ids.s), r = api.get(ids.r);
      const x1 = pad + tw(a, w - 2 * pad), x2 = x1 + tw(d, w - 2 * pad), x3 = x2 + seg(w - 2 * pad), x4 = x3 + tw(r, w - 2 * pad);
      const ys = bot - s * (bot - top);
      return { w, h, top, bot, x1, x2, x3, x4, ys, iw: w - 2 * pad };
    };
    const handles = () => {
      const q = geo();
      return [
        { id: "a", x: q.x1, y: q.top, drag: (px, py, set) => set(ids.a, +tOf(px - pad, q.iw).toPrecision(3)) },
        { id: "d", x: q.x2, y: q.ys, drag: (px, py, set) => { set(ids.d, +tOf(px - q.x1, q.iw).toPrecision(3)); set(ids.s, +Math.min(1, Math.max(0, (q.bot - py) / (q.bot - q.top))).toFixed(2)); } },
        { id: "r", x: q.x4, y: q.bot, drag: (px, py, set) => set(ids.r, +tOf(px - q.x3, q.iw).toPrecision(3)) },
      ];
    };
    const draw = () => {
      const c = this._setup(canvas);
      if (!c) return;
      const { g } = c, q = geo();
      g.beginPath();
      g.moveTo(pad, q.bot);
      g.lineTo(q.x1, q.top);
      g.lineTo(q.x2, q.ys);
      g.lineTo(q.x3, q.ys);
      g.lineTo(q.x4, q.bot);
      g.fillStyle = "rgba(255, 180, 84, 0.18)";
      g.fill();
      g.strokeStyle = "#ffb454";
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = "#4f5966";
      g.font = "10px Segoe UI, system-ui, sans-serif";
      g.fillText(item.label || "", pad + 2, 12);
      g.fillText("held note →", q.x2 + 6, Math.max(q.top + 10, q.ys - 5));
      const hot = canvas.dataset.hot;
      handles().forEach((hd) => this._dot(g, hd.x, hd.y, "#ffb454", hd.id.toUpperCase(), hot === hd.id));
    };
    this._interact(canvas, api, handles, draw);
    return { draw };
  },

  // --- Synth filter -----------------------------------------------------------

  filter(canvas, item, api) {
    const ids = item.ids, RMAX = 20, RMIN = 0.3;
    const yOfDb = (db, h) => h / 2 - (db / 30) * (h / 2 - 8);
    const resY = (q, h) => 10 + (1 - (Math.log(q / RMIN) / Math.log(RMAX / RMIN))) * (h - 28);
    const resOf = (y, h) => RMIN * Math.pow(RMAX / RMIN, 1 - Math.min(1, Math.max(0, (y - 10) / (h - 28))));
    const handles = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      return [{ id: "c", x: this.xOfF(api.get(ids.cut), w), y: resY(api.get(ids.res), h), drag: (px, py, set) => {
        set(ids.cut, Math.round(this.fOfX(px, w)));
        set(ids.res, +resOf(py, h).toFixed(1));
      } }];
    };
    const draw = () => {
      const c = this._setup(canvas);
      if (!c) return;
      const { g, w, h } = c;
      this._freqGrid(g, w, h);
      const type = api.get(ids.type);
      g.fillStyle = "#1c222b";
      g.fillRect(0, Math.round(yOfDb(0, h)), w, 1);
      if (type && type !== "off") {
        const db = this.response([{ type, f: api.get(ids.cut), q: api.get(ids.res) }]);
        g.beginPath();
        for (let i = 0; i < this.N; i++) {
          const x = (i / (this.N - 1)) * w, y = Math.max(2, Math.min(h - 2, yOfDb(db[i], h)));
          if (i) g.lineTo(x, y); else g.moveTo(x, y);
        }
        g.strokeStyle = "#4dd0a7";
        g.lineWidth = 2;
        g.stroke();
        handles().forEach((hd) => this._dot(g, hd.x, hd.y, "#4dd0a7", "", canvas.dataset.hot === hd.id));
      } else {
        g.fillStyle = "#5f6977";
        g.font = "12px Segoe UI, system-ui, sans-serif";
        g.fillText("Filter off — pick LP / HP / BP", 10, h / 2 - 6);
      }
      g.fillStyle = "#4f5966";
      g.font = "10px Segoe UI, system-ui, sans-serif";
      g.fillText("drag: ← → cutoff · ↑ ↓ resonance", 8, 12);
    };
    this._interact(canvas, api, handles, draw);
    return { draw };
  },

  // --- Channel EQ ---------------------------------------------------------------

  eq(canvas, item, api) {
    const RANGE = 18;
    const yOf = (db, h) => h / 2 - (db / RANGE) * (h / 2 - 10);
    const dbOf = (y, h) => Math.max(-15, Math.min(15, Math.round(((h / 2 - y) / (h / 2 - 10)) * RANGE * 2) / 2));
    const fx = () => api.get(null);
    const chain = (f) => [
      { type: "highpass", f: f.lowCut, q: 0.707 },
      { type: "lowshelf", f: f.eqLowFreq, g: f.eqLow },
      { type: "peaking", f: f.eqMidFreq, q: f.eqMidQ, g: f.eqMid },
      { type: "peaking", f: f.eqMid2Freq, q: f.eqMid2Q, g: f.eqMid2 },
      { type: "highshelf", f: f.eqHighFreq, g: f.eqHigh },
      { type: "lowpass", f: f.highCut, q: 0.707 },
    ];
    const handles = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight, f = fx();
      const fq = (id, px, lo, hi) => Math.round(Math.min(hi, Math.max(lo, this.fOfX(px, w))));
      return [
        { id: "lc", label: "LC", color: "#8a94a3", x: this.xOfF(f.lowCut, w), y: h - 14, drag: (px, py, set) => set("lowCut", fq("lowCut", px, 20, 1000)) },
        { id: "ls", label: "L", color: "#ff9f5a", x: this.xOfF(f.eqLowFreq, w), y: yOf(f.eqLow, h), drag: (px, py, set) => { set("eqLowFreq", fq("", px, 40, 600)); set("eqLow", dbOf(py, h)); } },
        { id: "b1", label: "1", color: "#ffb454", q: "eqMidQ", x: this.xOfF(f.eqMidFreq, w), y: yOf(f.eqMid, h), drag: (px, py, set) => { set("eqMidFreq", fq("", px, 40, 16000)); set("eqMid", dbOf(py, h)); } },
        { id: "b2", label: "2", color: "#4dd0a7", q: "eqMid2Q", x: this.xOfF(f.eqMid2Freq, w), y: yOf(f.eqMid2, h), drag: (px, py, set) => { set("eqMid2Freq", fq("", px, 40, 16000)); set("eqMid2", dbOf(py, h)); } },
        { id: "hs", label: "H", color: "#4da3ff", x: this.xOfF(f.eqHighFreq, w), y: yOf(f.eqHigh, h), drag: (px, py, set) => { set("eqHighFreq", fq("", px, 1500, 16000)); set("eqHigh", dbOf(py, h)); } },
        { id: "hc", label: "HC", color: "#8a94a3", x: this.xOfF(f.highCut, w), y: h - 14, drag: (px, py, set) => set("highCut", fq("", px, 1000, 20000)) },
      ];
    };
    const draw = () => {
      const c = this._setup(canvas);
      if (!c) return;
      const { g, w, h } = c, f = fx();
      this._freqGrid(g, w, h);
      [-12, -6, 6, 12].forEach((d) => { g.fillStyle = "#161b22"; g.fillRect(0, Math.round(yOf(d, h)), w, 1); });
      g.fillStyle = "#2a323d";
      g.fillRect(0, Math.round(yOf(0, h)), w, 1);
      const db = this.response(chain(f));
      g.beginPath();
      g.moveTo(0, yOf(0, h));
      for (let i = 0; i < this.N; i++) g.lineTo((i / (this.N - 1)) * w, Math.max(1, Math.min(h - 1, yOf(db[i], h))));
      g.lineTo(w, yOf(0, h));
      g.closePath();
      g.fillStyle = "rgba(255, 180, 84, 0.14)";
      g.fill();
      g.beginPath();
      for (let i = 0; i < this.N; i++) {
        const x = (i / (this.N - 1)) * w, y = Math.max(1, Math.min(h - 1, yOf(db[i], h)));
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.strokeStyle = "#ffb454";
      g.lineWidth = 2;
      g.stroke();
      const hot = canvas.dataset.hot;
      handles().forEach((hd) => this._dot(g, hd.x, hd.y, hd.color, hd.label, hot === hd.id));
      g.fillStyle = "#4f5966";
      g.font = "10px Segoe UI, system-ui, sans-serif";
      g.fillText("drag the dots · wheel on 1 / 2 = width", 8, 12);
    };
    this._interact(canvas, api, handles, draw, (h, dir) => {
      if (!h.q) return false;
      const q = api.get(h.q);
      api.set(h.q, +Math.min(12, Math.max(0.2, q * (dir > 0 ? 1.15 : 1 / 1.15))).toFixed(2), true);
      return true;
    });
    return { draw };
  },

  // --- Live meter -------------------------------------------------------------------

  meter(canvas, item) {
    let raf = null;
    const draw = () => {
      const c = this._setup(canvas);
      if (!c) return;
      const { g, w, h } = c;
      const v = Math.min(item.max || 24, Math.max(0, Math.abs(item.read() || 0)));
      g.fillStyle = v > (item.hot || 12) ? "#ff5d5d" : "#ffb454";
      g.fillRect(0, 0, (v / (item.max || 24)) * w, h);
      if (canvas._val) canvas._val.textContent = `−${v.toFixed(1)} dB`;
    };
    const loop = () => {
      if (!canvas.isConnected) { raf = null; return; }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return { draw };
  },
};
