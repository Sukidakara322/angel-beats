/* ------------------------------------------------------------------
 * Sound Pad — Param panel ("Sound controls")
 * Renders an instrument's adjustable parameters from a plain schema, in
 * groups (e.g. Amp / Guitar / Playing):
 *
 *   { group, id, label, type: "toggle" }
 *   { group, id, label, type: "range", min, max, step, unit: "%"|"dB"|"ms" }
 *   { group, id, label, type: "select", options: [[value, label], …] }     (buttons)
 *   { group, id, label, type: "dropdown", options: [[value, label], …] }   (a <select>, for long lists)
 *   range units: "%" | "dB" | "ms" | "Hz" | "s" | "ct" | "st" | "oct" | "x" | "note"
 *   { group, tab?, type: "graph", kind: "adsr" | "filter" | "eq", ids, label }   a draggable graph (js/graphs.js)
 *   { group, tab?, type: "meter", label, read: () => dB }                    a live bar
 *   Items with `tab` are split into tab pages ("Oscillators", "Filter"…).
 *   Options: fold (key → foldable header, remembered), folded (first state), compact,
 *   actions: [{ label, title, onClick }] extra header buttons.
 *
 *   new ParamPanel(host, {
 *     schema (array, or () => array for options that change),
 *     values: () => effective values, edited: () => bool,
 *     onChange(id, value, commit),   // commit = false while a slider drags
 *     onReset(),
 *     title, texts: { edited, clean, reset }   // optional wording
 *   })
 * Any instrument that registers a `params` schema gets this panel; the
 * mixer uses it for track effects and the Reverb / Delay buses.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.ParamPanel = class ParamPanel {
  constructor(host, { schema, values, edited, onChange, onReset, title = "Sound controls", texts = {}, fold = null, folded = false, compact = false, actions = [], onDefault = null }) {
    this.host = host;
    this.schema = schema;
    this.values = values;
    this.edited = edited || (() => false);
    this.onChange = onChange;
    this.onReset = onReset || (() => {});
    this.title = title;
    this.texts = { edited: "edited — saved with this track", clean: "preset values", reset: "Reset to preset", ...texts };
    // fold = a key → the panel can be folded to its header (remembered per key, `folded` = the first state).
    this.fold = fold;
    if (fold && !ParamPanel.folds.has(fold)) ParamPanel.folds.set(fold, !!folded);
    this.compact = compact;          // narrower columns (many small groups, e.g. drum pads)
    this.actions = actions;          // extra header buttons: [{ label, title, onClick }]
    this.onDefault = onDefault;      // (id) → put one control back to its preset value (double-click a slider)
  }

  /** Instrument sound-control panel options from a registry entry: def.panel = { compact, collapsed }. */
  static optionsFor(def, type) {
    const o = def.panel || {};
    return { fold: "inst:" + type, folded: !!o.collapsed, compact: !!o.compact };
  }

  _fmt(item, v) {
    if (item.unit === "%") return Math.round(v * 100) + "%";
    if (item.unit === "dB") return (v > 0 ? "+" : "") + v + " dB";
    if (item.unit === "ms") return (v < 10 ? +v.toFixed(1) : Math.round(v)) + " ms";
    if (item.unit === "Hz") return v >= 1000 ? +(v / 1000).toFixed(v >= 10000 ? 1 : 2) + " kHz" : (v < 100 ? +v.toFixed(1) : Math.round(v)) + " Hz";
    if (item.unit === "s") return v.toFixed(1) + " s";
    if (item.unit === "sec") return v < 1 ? Math.round(v * 1000) + " ms" : v.toFixed(v < 10 ? 2 : 1) + " s";
    if (item.unit === "note") return SoundPad.midiName ? SoundPad.midiName(v) : String(v);
    if (item.unit === "ct") return (v > 0 ? "+" : "") + v + " ct";
    if (item.unit === "st") return (v > 0 ? "+" : "") + v + " st";
    if (item.unit === "oct") return (v > 0 ? "+" : "") + +v.toFixed(1) + " oct";
    if (item.unit === "x") return "×" + v;
    if (item.unit === "ratio") return (v >= 20 ? "∞" : +v.toFixed(1)) + ":1";
    return String(typeof v === "number" ? +v.toFixed(2) : v);
  }

  render() {
    const vals = this.values();
    const schema = typeof this.schema === "function" ? this.schema() : this.schema;
    this.host.innerHTML = "";
    this.host.classList.add("param-panel");

    const head = document.createElement("div");
    head.className = "pp-head";
    head.innerHTML = `<h3></h3><span class="pp-edited"></span>`;
    head.querySelector("h3").textContent = this.title;
    head.querySelector(".pp-edited").textContent = this.edited() ? this.texts.edited : this.texts.clean;
    const folded = this.fold ? ParamPanel.folds.get(this.fold) : false;
    this.host.classList.toggle("folded", !!folded);
    this.host.classList.toggle("compact", !!this.compact);
    if (this.fold) {
      const h3 = head.querySelector("h3");
      h3.classList.add("pp-fold");
      h3.textContent = (folded ? "▸ " : "▾ ") + this.title;
      h3.title = folded ? "Show the controls" : "Fold the controls away";
      h3.addEventListener("click", () => { ParamPanel.folds.set(this.fold, !folded); this.render(); });
    }
    this.actions.forEach((a) => {
      const b = document.createElement("button");
      b.className = "tbtn small";
      b.textContent = a.label;
      if (a.title) b.title = a.title;
      b.addEventListener("click", a.onClick);
      head.appendChild(b);
    });
    const reset = document.createElement("button");
    reset.className = "tbtn small";
    reset.textContent = this.texts.reset;
    reset.disabled = !this.edited();
    reset.addEventListener("click", () => this.onReset());
    head.appendChild(reset);
    this.host.appendChild(head);
    if (folded) return;

    // Tabs: items with `tab` are split into pages (the chosen page is remembered per set of tabs).
    const tabs = [...new Set(schema.filter((i) => i.tab).map((i) => i.tab))];
    let shown = schema;
    if (tabs.length > 1) {
      const key = tabs.join("|");
      let cur = ParamPanel.tabs.get(key);
      if (!tabs.includes(cur)) cur = tabs[0];
      const bar = document.createElement("div");
      bar.className = "pp-tabs";
      tabs.forEach((t) => {
        const b = document.createElement("button");
        b.textContent = t;
        b.classList.toggle("on", t === cur);
        b.addEventListener("click", () => { ParamPanel.tabs.set(key, t); this.render(); });
        bar.appendChild(b);
      });
      this.host.appendChild(bar);
      shown = schema.filter((i) => !i.tab || i.tab === cur);
    }

    const body = document.createElement("div");
    body.className = "pp-body";
    const groups = new Map();
    this._graphs = [];
    this._pending = [];
    this._graphCanvases = [];
    shown.forEach((item) => {
      if (!groups.has(item.group)) {
        const g = document.createElement("div");
        g.className = "pp-group";
        g.innerHTML = `<h4></h4>`;
        g.querySelector("h4").textContent = item.group;
        groups.set(item.group, g);
        body.appendChild(g);
      }
      groups.get(item.group).appendChild(this._control(item, vals[item.id]));
    });
    this.host.appendChild(body);
    this._graphs = this._pending.map(([canvas, item]) => SoundPad.Graphs.create(canvas, item, {
      get: (id) => (id === null ? this.values() : this.values()[id]),
      set: (id, v, commit) => {
        this.onChange(id, v, commit);
        if (!commit) this._redraw(canvas);
      },
    }));
    this._pending = [];
  }

  /** Redraw every graph (a slider moved) — except `skip` (the graph being dragged redraws itself). */
  _redraw(skip = null) {
    (this._graphs || []).forEach((g, i) => { if (!skip || this._graphCanvases[i] !== skip) g.draw(); });
  }

  _control(item, value) {
    if (item.type === "graph") {
      const c = document.createElement("canvas");
      c.className = "pp-graph" + (item.tall ? " tall" : "");
      this._pending.push([c, item]);
      this._graphCanvases.push(c);
      return c;
    }
    if (item.type === "meter") {
      const row = document.createElement("div");
      row.className = "pp-meter";
      row.innerHTML = `<span class="pp-label"></span><canvas></canvas><span class="pp-value"></span>`;
      row.querySelector(".pp-label").textContent = item.label;
      const c = row.querySelector("canvas");
      c._val = row.querySelector(".pp-value");
      this._pending.push([c, { ...item, kind: "meter" }]);
      this._graphCanvases.push(c);
      return row;
    }
    const row = document.createElement("div");
    row.className = "pp-row pp-" + item.type;
    row.dataset.param = item.id;
    const label = document.createElement("span");
    label.className = "pp-label";
    label.textContent = item.label;
    row.appendChild(label);

    if (item.type === "toggle") {
      const b = document.createElement("button");
      b.className = "pp-switch" + (value ? " on" : "");
      b.textContent = value ? "ON" : "OFF";
      b.addEventListener("click", () => this.onChange(item.id, !value, true));
      row.appendChild(b);
    } else if (item.type === "select") {
      const seg = document.createElement("div");
      seg.className = "pp-seg";
      item.options.forEach(([v, text]) => {
        const b = document.createElement("button");
        b.textContent = text;
        b.classList.toggle("on", v === value);
        b.addEventListener("click", () => { if (v !== value) this.onChange(item.id, v, true); });
        seg.appendChild(b);
      });
      row.appendChild(seg);
    } else if (item.type === "dropdown") {
      const sel = document.createElement("select");
      sel.className = "pp-select";
      item.options.forEach(([v, text]) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = text;
        sel.appendChild(o);
      });
      sel.value = value;
      sel.addEventListener("change", () => this.onChange(item.id, sel.value, true));
      row.appendChild(sel);
    } else {
      const input = document.createElement("input");
      input.type = "range";
      // A "log" range (frequencies, times): the slider moves in ratios, so 20 Hz…200 Hz gets as much room as 2…20 kHz.
      const log = item.scale === "log";
      const read = () => (log ? ParamPanel.fromLog(item, parseFloat(input.value)) : parseFloat(input.value));
      if (log) { input.min = 0; input.max = 1000; input.step = 1; input.value = ParamPanel.toLog(item, value); }
      else { input.min = item.min; input.max = item.max; input.step = item.step; input.value = value; }
      const out = document.createElement("span");
      out.className = "pp-value";
      out.textContent = this._fmt(item, value);
      input.addEventListener("input", () => {
        const v = read();
        out.textContent = this._fmt(item, v);
        this.onChange(item.id, v, false);
        this._redraw();
      });
      input.addEventListener("change", () => this.onChange(item.id, read(), true));
      input.addEventListener("dblclick", () => {         // double-click = the preset's value
        if (this.onDefault) this.onDefault(item.id);
      });
      row.append(input, out);
    }
    return row;
  }
};

/** Folded / open state of panels, per fold key (kept while the page is open). */
SoundPad.ParamPanel.folds = new Map();

/** Log-scale ranges: value ↔ slider position 0…1000 (a range starting at 0 keeps 0 at the very left). */
SoundPad.ParamPanel.toLog = (item, v) => {
  const lo = Math.max(item.min, 1e-3), hi = item.max;
  if (v <= lo) return 0;
  return Math.round((1000 * Math.log(Math.min(hi, v) / lo)) / Math.log(hi / lo));
};
SoundPad.ParamPanel.fromLog = (item, pos) => {
  if (pos <= 0) return item.min;
  const lo = Math.max(item.min, 1e-3), hi = item.max;
  const v = lo * Math.pow(hi / lo, pos / 1000);
  const digits = Math.max(0, 2 - Math.floor(Math.log10(v)));       // ~3 significant figures
  return +v.toFixed(Math.min(4, digits));
};
/** The open tab of tabbed panels, per set of tabs. */
SoundPad.ParamPanel.tabs = new Map();
