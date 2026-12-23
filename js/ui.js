/* ------------------------------------------------------------------
 * Sound Pad — UI helpers shared by every view
 *
 *   UI size      the whole app is scaled with CSS zoom on <body> (80…175 %,
 *                remembered; "auto" picks a bigger size on a large monitor).
 *                Canvas code must use UI.pt(e, el) for mouse positions and
 *                UI.dpr() for its pixel ratio — under zoom, getBoundingClientRect
 *                and clientX are in zoomed pixels while clientWidth is not.
 *   UI.menu      a pop-up / context menu: [{ label, hint, onClick, disabled, danger } | "-"]
 *   UI.prompt / UI.confirm / UI.choose   small in-page dialogs (Promises), instead of the browser's
 *   UI.toast     a message at the bottom, optionally with an action button ("Undo")
 *   UI.splitter  drag a bar to resize a panel
 *   UI.help      the help + shortcuts overlay
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.UI = {
  SIZES: [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.75],
  KEY: "soundpad.uiScale",
  zoom: 1,

  // --- UI size ------------------------------------------------------------

  /** A good size for this screen: bigger on a large monitor with no OS scaling (27" at 2560 px…). */
  autoScale() {
    const w = Math.max(window.screen ? window.screen.width : 0, window.innerWidth);
    if (w >= 3200) return 1.35;
    if (w >= 2400) return 1.2;
    if (w >= 1900) return 1.1;
    return 1;
  },

  initScale() {
    let saved = null;
    try { saved = localStorage.getItem(this.KEY); } catch { /* blocked */ }
    this.setScale(saved && saved !== "auto" ? parseFloat(saved) : this.autoScale(), false);
  },

  setScale(z, remember = true) {
    this.zoom = Math.min(1.75, Math.max(0.8, Math.round(z * 100) / 100));
    document.body.style.zoom = this.zoom;
    document.documentElement.style.setProperty("--z", this.zoom);
    if (remember) { try { localStorage.setItem(this.KEY, String(this.zoom)); } catch { /* blocked */ } }
    const v = document.getElementById("uiSizeVal");
    if (v) v.textContent = Math.round(this.zoom * 100) + "%";
    window.dispatchEvent(new Event("resize"));            // every canvas view re-measures
  },

  step(dir) {
    const i = this.SIZES.findIndex((s) => s >= this.zoom - 0.001);
    const next = this.SIZES[Math.min(this.SIZES.length - 1, Math.max(0, (i < 0 ? this.SIZES.length - 1 : i) + dir))];
    this.setScale(next);
  },

  /** Pixel ratio for canvases: the screen's × the UI size (crisp at any size). */
  dpr() {
    return (window.devicePixelRatio || 1) * this.zoom;
  },

  /** A mouse event's position inside `el`, in el's own CSS pixels (correct at any UI size). */
  pt(e, el) {
    const r = el.getBoundingClientRect();
    const z = el.currentCSSZoom || this.zoom || 1;
    return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z, w: r.width / z, h: r.height / z };
  },

  /** An element's box in the zoomed page's own coordinates (to place pop-ups next to it). */
  box(el) {
    const r = el.getBoundingClientRect(), z = this.zoom;
    return { left: r.left / z, top: r.top / z, right: r.right / z, bottom: r.bottom / z, width: r.width / z, height: r.height / z };
  },

  // --- Pop-up menus -----------------------------------------------------------

  /**
   * Open a menu at an element (below it) or at a mouse event's position.
   * items: [{ label, hint, onClick, disabled, danger, checked, sub: [items] } | "-" | { heading }]
   */
  menu(at, items) {
    this.closeMenu();
    const box = document.createElement("div");
    box.className = "ui-menu";
    const fill = (host, list) => {
      list.filter(Boolean).forEach((it) => {
        if (it === "-") { const s = document.createElement("div"); s.className = "ui-menu-sep"; host.appendChild(s); return; }
        if (it.heading) { const h = document.createElement("div"); h.className = "ui-menu-head"; h.textContent = it.heading; host.appendChild(h); return; }
        const b = document.createElement("button");
        b.className = "ui-menu-item" + (it.danger ? " danger" : "") + (it.checked ? " checked" : "");
        b.disabled = !!it.disabled;
        b.innerHTML = `<span class="mi-label"></span><span class="mi-hint"></span>`;
        b.querySelector(".mi-label").textContent = (it.checked ? "✓ " : "") + it.label + (it.sub ? " ▸" : "");
        b.querySelector(".mi-hint").textContent = it.hint || "";
        if (it.title) b.title = it.title;
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          if (it.sub) { this.menu(b, it.sub); return; }
          this.closeMenu();
          if (it.onClick) it.onClick();
        });
        host.appendChild(b);
      });
    };
    fill(box, items);
    document.body.appendChild(box);
    const z = this.zoom, vw = window.innerWidth / z, vh = window.innerHeight / z;
    let x, y;
    if (at instanceof Element) { const r = this.box(at); x = r.left; y = r.bottom + 4; if (at.closest(".ui-menu")) { x = r.right + 2; y = r.top; } }
    else { x = at.clientX / z; y = at.clientY / z; }
    const mw = box.offsetWidth, mh = box.offsetHeight;
    box.style.left = Math.max(4, Math.min(vw - mw - 4, x)) + "px";
    box.style.top = Math.max(4, Math.min(vh - mh - 4, y)) + "px";
    this._menu = box;
    const away = (e) => { if (!box.contains(e.target)) this.closeMenu(); };
    const esc = (e) => { if (e.key === "Escape") this.closeMenu(); };
    setTimeout(() => { document.addEventListener("pointerdown", away, true); document.addEventListener("keydown", esc, true); }, 0);
    box._off = () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc, true); };
    return box;
  },

  closeMenu() {
    if (!this._menu) return;
    this._menu._off();
    this._menu.remove();
    this._menu = null;
  },

  // --- Dialogs ------------------------------------------------------------------

  _dialog(build) {
    return new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "ui-modal";
      const box = document.createElement("div");
      box.className = "ui-dialog";
      wrap.appendChild(box);
      document.body.appendChild(wrap);
      const done = (v) => { wrap.remove(); document.removeEventListener("keydown", key, true); resolve(v); };
      const key = (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(null); }
      };
      document.addEventListener("keydown", key, true);
      wrap.addEventListener("pointerdown", (e) => { if (e.target === wrap) done(null); });
      build(box, done);
    });
  },

  /** Ask for text (or a number with { number: true, min }) → the value, or null if cancelled. */
  prompt(title, value = "", { label = "", ok = "OK", number = false, min = null, placeholder = "" } = {}) {
    return this._dialog((box, done) => {
      box.innerHTML = `<h3></h3><p class="ui-dlg-label"></p><input class="ui-dlg-input" /><div class="ui-dlg-btns">
        <button class="tbtn small" data-a="cancel">Cancel</button><button class="tbtn small save" data-a="ok"></button></div>`;
      box.querySelector("h3").textContent = title;
      box.querySelector(".ui-dlg-label").textContent = label;
      if (!label) box.querySelector(".ui-dlg-label").remove();
      const input = box.querySelector("input");
      input.type = number ? "number" : "text";
      if (number && min !== null) input.min = min;
      input.value = value ?? "";
      input.placeholder = placeholder;
      box.querySelector('[data-a="ok"]').textContent = ok;
      const submit = () => {
        if (number) {
          const n = parseInt(input.value, 10);
          if (!Number.isFinite(n) || (min !== null && n < min)) { input.classList.add("bad"); input.focus(); return; }
          done(n);
        } else done(input.value);
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
      box.querySelector('[data-a="ok"]').addEventListener("click", submit);
      box.querySelector('[data-a="cancel"]').addEventListener("click", () => done(null));
      setTimeout(() => { input.focus(); input.select(); }, 0);
    });
  },

  /** Yes / no → true / false. */
  confirm(title, text = "", { ok = "OK", danger = false, cancel = "Cancel" } = {}) {
    return this._dialog((box, done) => {
      box.innerHTML = `<h3></h3><p class="ui-dlg-text"></p><div class="ui-dlg-btns">
        <button class="tbtn small" data-a="cancel"></button><button class="tbtn small" data-a="ok"></button></div>`;
      box.querySelector("h3").textContent = title;
      box.querySelector(".ui-dlg-text").textContent = text;
      if (!text) box.querySelector(".ui-dlg-text").remove();
      const okb = box.querySelector('[data-a="ok"]');
      okb.textContent = ok;
      okb.classList.add(danger ? "danger-fill" : "save");
      box.querySelector('[data-a="cancel"]').textContent = cancel;
      okb.addEventListener("click", () => done(true));
      box.querySelector('[data-a="cancel"]').addEventListener("click", () => done(false));
      setTimeout(() => okb.focus(), 0);
    }).then((v) => !!v);
  },

  /** Several answers: options = [{ id, label, primary, danger }] → the picked id, or null (Cancel / Esc). */
  choose(title, text, options) {
    return this._dialog((box, done) => {
      box.innerHTML = `<h3></h3><p class="ui-dlg-text"></p><div class="ui-dlg-btns"></div>`;
      box.querySelector("h3").textContent = title;
      box.querySelector(".ui-dlg-text").textContent = text;
      const row = box.querySelector(".ui-dlg-btns");
      [{ id: null, label: "Cancel" }, ...options].forEach((o) => {
        const b = document.createElement("button");
        b.className = "tbtn small" + (o.danger ? " danger-fill" : o.primary ? " save" : "");
        b.textContent = o.label;
        b.addEventListener("click", () => done(o.id));
        row.appendChild(b);
        if (o.primary) setTimeout(() => b.focus(), 0);
      });
    });
  },

  // --- Toasts ----------------------------------------------------------------------

  /** A short message at the bottom. action = { label, onClick } (e.g. Undo). */
  toast(text, { action = null, timeout = 5000, kind = "" } = {}) {
    let host = document.querySelector(".ui-toasts");
    if (!host) { host = document.createElement("div"); host.className = "ui-toasts"; document.body.appendChild(host); }
    const t = document.createElement("div");
    t.className = "ui-toast " + kind;
    const span = document.createElement("span");
    span.textContent = text;
    t.appendChild(span);
    if (action) {
      const b = document.createElement("button");
      b.className = "tbtn small";
      b.textContent = action.label;
      b.addEventListener("click", () => { t.remove(); action.onClick(); });
      t.appendChild(b);
    }
    const x = document.createElement("button");
    x.className = "ui-toast-x";
    x.textContent = "✕";
    x.addEventListener("click", () => t.remove());
    t.appendChild(x);
    host.appendChild(t);
    while (host.children.length > 3) host.firstChild.remove();
    setTimeout(() => t.remove(), timeout);
    return t;
  },

  // --- Splitters ---------------------------------------------------------------------

  /**
   * Drag `bar` to resize: axis "x" (a side panel) or "y" (a bottom panel).
   * get() → current size, set(px), invert = growing when dragging up / left.
   */
  splitter(bar, { axis = "x", get, set, min = 120, max = () => 2000, invert = false, onDblClick = null }) {
    bar.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      const z = this.zoom, start = axis === "x" ? e.clientX : e.clientY, size0 = get();
      bar.classList.add("dragging");
      const move = (ev) => {
        const d = ((axis === "x" ? ev.clientX : ev.clientY) - start) / z;
        set(Math.max(min, Math.min(max(), size0 + (invert ? -d : d))));
      };
      const up = () => {
        bar.classList.remove("dragging");
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        window.dispatchEvent(new Event("resize"));
      };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up);
    });
    if (onDblClick) bar.addEventListener("dblclick", onDblClick);
  },

  // --- Help ------------------------------------------------------------------------------

  help() {
    const rows = [
      ["Play / stop", "Space"], ["Record (arm)", "R"], ["Undo / redo", "Ctrl+Z · Ctrl+Y"], ["Save", "Ctrl+S"],
      ["Show / hide the browser", "B"], ["Fold / unfold the bottom panel", "P"], ["UI size", "Ctrl + = / Ctrl + −  (or A− / A+)"],
      ["Lines: copy / cut / paste / duplicate", "Ctrl+C · X · V · D"], ["Lines: select all in the line", "Ctrl+A"],
      ["Lines: transpose selection", "Shift+↑/↓ (Ctrl: octave)"], ["Lines: move selection", "Shift+←/→"], ["Lines: loop on / off", "L"],
      ["Notes: delete", "right-click a note (or Delete)"], ["More options", "right-click a selection, a line, a track tab"],
    ];
    return this._dialog((box, done) => {
      box.classList.add("ui-help");
      box.innerHTML = `<h3>How Sound Pad works</h3>
        <ul class="help-list">
          <li><b>Patterns</b>: every track has parts (riffs, beats); arrange them on <b>♫ Song</b>. <b>Lines</b>: every instrument is one line on one timeline — write everything in place.</li>
          <li><b>▶ Song / Part</b> (next to play): the whole song, or only the open track's part, on a loop.</li>
          <li><b>Browser</b> (left): <b>Sounds</b> — click to hear, <b>+</b> adds a track; <b>Parts</b> — your library of riffs; <b>Songs</b> — saved songs.</li>
          <li><b>Panel</b> (bottom): <b>Sound</b> of the selected track, its mixer <b>Effects</b>. Drag its top edge to resize it.</li>
          <li>The <b>song bar</b> under the top bar: the song's length, its sections (click one to loop it), where you are, and how loud it is.</li>
        </ul>
        <table class="help-keys">${rows.map(([a, k]) => `<tr><td>${a}</td><td><kbd>${k}</kbd></td></tr>`).join("")}</table>
        <div class="ui-dlg-btns"><button class="tbtn small save" data-a="ok">Got it</button></div>`;
      box.querySelector('[data-a="ok"]').addEventListener("click", () => done(true));
    });
  },
};
