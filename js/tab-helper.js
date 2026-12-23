/* ------------------------------------------------------------------
 * Sound Pad — Tab helper (the browser's "Tab" pane)
 * Translates a guitar / bass tab (Songsterr…) into the notes of our editors:
 * the strings are listed like in a tab (thin string on top), you type the
 * fret next to its letter and read the note to place on the right. Several
 * strings at once = a chord, which is named below.
 *
 *   TabHelper.notes(tuning, frets)   → MIDI notes per string (null = not played)
 *   TabHelper.chordName(midis)       → "F# power chord", "C major"… or ""
 *   new TabHelper(element)           the pane
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.TabHelper = class TabHelper {
  static KEY = "soundpad.tabHelper";
  static MAX_FRET = 24;

  /** Open strings, low to high (MIDI). */
  static TUNINGS = {
    guitar: [
      ["Standard (E A D G B E)", [40, 45, 50, 55, 59, 64]],
      ["Half step down (Eb)", [39, 44, 49, 54, 58, 63]],
      ["Whole step down (D)", [38, 43, 48, 53, 57, 62]],
      ["Drop D", [38, 45, 50, 55, 59, 64]],
      ["Drop C#", [37, 44, 49, 54, 58, 63]],
      ["Drop C", [36, 43, 48, 53, 57, 62]],
      ["Drop B", [35, 42, 47, 52, 56, 61]],
    ],
    bass: [
      ["Standard (E A D G)", [28, 33, 38, 43]],
      ["Half step down (Eb)", [27, 32, 37, 42]],
      ["Whole step down (D)", [26, 31, 36, 41]],
      ["Drop D", [26, 33, 38, 43]],
      ["Drop C#", [25, 32, 37, 42]],
      ["Drop C", [24, 31, 36, 41]],
      ["Drop B", [23, 30, 35, 40]],
    ],
  };

  /** Rows above the root (within one octave) → the chord. */
  static CHORDS = {
    "7": "power chord", "4,7": "major", "3,7": "minor", "2,7": "sus2", "5,7": "sus4",
    "4,7,10": "7", "3,7,10": "m7", "4,7,11": "maj7", "2,4,7": "add9", "2,3,7": "minor add9",
    "3,6": "dim", "4,8": "aug",
  };

  static notes(tuning, frets) {
    return tuning.map((open, i) => (frets[i] === null || frets[i] === undefined ? null : open + frets[i]));
  }

  /** The chord's name; the lowest note is tried as its root first. */
  static chordName(midis) {
    const list = midis.filter((m) => m !== null).sort((a, b) => a - b);
    if (list.length < 2) return "";
    const letter = (m) => SoundPad.NAMES[m % 12];
    const low = list[0];
    const roots = [...new Set(list.map((m) => m % 12))];
    if (roots.length === 1) return `${letter(low)} octave`;
    for (const root of [low % 12, ...roots.filter((r) => r !== low % 12)]) {
      const name = this.CHORDS[roots.map((r) => (r - root + 12) % 12).filter(Boolean).sort((a, b) => a - b).join()];
      if (name) return `${letter(root)} ${name}${root === low % 12 ? "" : ` (lowest note ${letter(low)})`}`;
    }
    return "";
  }

  constructor(el) {
    this.el = el;
    this.inst = "guitar";
    this.tuning = { guitar: 0, bass: 0 };
    this.frets = [];
    try {
      const s = JSON.parse(localStorage.getItem(TabHelper.KEY)) || {};
      if (s.inst in TabHelper.TUNINGS) this.inst = s.inst;
      ["guitar", "bass"].forEach((k) => { if (TabHelper.TUNINGS[k][s.tuning?.[k]]) this.tuning[k] = s.tuning[k]; });
    } catch { /* first time */ }
    this.render();
  }

  get open() { return TabHelper.TUNINGS[this.inst][this.tuning[this.inst]][1]; }

  _save() {
    try { localStorage.setItem(TabHelper.KEY, JSON.stringify({ inst: this.inst, tuning: this.tuning })); } catch { /* blocked */ }
  }

  render() {
    this.el.innerHTML = `
      <p class="br-hint">Copy the numbers from a tab (Songsterr…): type each <b>fret</b> next to its string, then place the <b>note</b> on the right in your line. An empty string isn't played.</p>
      <div class="th-top">
        <div class="scope-switch"><button data-inst="guitar">Guitar</button><button data-inst="bass">Bass</button></div>
        <select class="th-tuning" title="The tuning written next to the tab — the letters on its left"></select>
      </div>
      <div class="th-head"><span>String</span><span>Fret</span><span>Note to place</span></div>
      <div class="th-rows"></div>
      <div class="th-result" role="status"></div>
      <button class="tbtn small th-clear">Clear</button>`;
    this.el.querySelectorAll("[data-inst]").forEach((b) => {
      b.classList.toggle("on", b.dataset.inst === this.inst);
      b.addEventListener("click", () => { this.inst = b.dataset.inst; this.frets = []; this._save(); this.render(); });
    });
    const sel = this.el.querySelector(".th-tuning");
    TabHelper.TUNINGS[this.inst].forEach(([name], i) => sel.add(new Option(name, i)));
    sel.value = this.tuning[this.inst];
    sel.addEventListener("change", () => { this.tuning[this.inst] = +sel.value; this._save(); this.render(); });
    this.el.querySelector(".th-clear").addEventListener("click", () => { this.frets = []; this.render(); this.inputs[0].focus(); });

    // Like a tab: the thinnest string on top.
    const rows = this.el.querySelector(".th-rows");
    this.inputs = [];
    this.outs = [];
    for (let s = this.open.length - 1; s >= 0; s--) {
      const row = document.createElement("label");
      row.className = "th-row";
      row.innerHTML = `<b></b><input type="text" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="–" /><output></output>`;
      const letter = SoundPad.NAMES[this.open[s] % 12], thickness = s === 0 ? "thickest string" : s === this.open.length - 1 ? "thinnest string" : "";
      row.querySelector("b").textContent = letter;
      row.title = `Open string: ${SoundPad.midiName(this.open[s])}${thickness ? ` (${thickness})` : ""}`;
      const input = row.querySelector("input");
      input.setAttribute("aria-label", `Fret on the ${letter} string${thickness ? `, ${thickness}` : ""}`);
      input.value = this.frets[s] ?? "";
      input.addEventListener("focus", () => input.select());
      input.addEventListener("input", () => {
        input.value = input.value.replace(/\D/g, "");
        const n = input.value === "" ? null : parseInt(input.value, 10);
        const bad = n !== null && n > TabHelper.MAX_FRET;
        input.classList.toggle("bad", bad);
        this.frets[s] = bad ? null : n;
        this.update();
      });
      const at = this.inputs.length;
      input.addEventListener("keydown", (e) => {
        const to = e.key === "ArrowDown" || e.key === "Enter" ? at + 1 : e.key === "ArrowUp" ? at - 1 : null;
        if (to === null) return;
        e.preventDefault();
        if (this.inputs[to]) this.inputs[to].focus();
      });
      this.inputs.push(input);
      this.outs[s] = row.querySelector("output");
      rows.appendChild(row);
    }
    this.update();
  }

  update() {
    const midis = TabHelper.notes(this.open, this.frets);
    midis.forEach((m, s) => { this.outs[s].textContent = m === null ? "" : SoundPad.midiName(m); });
    const box = this.el.querySelector(".th-result");
    const played = midis.filter((m) => m !== null).sort((a, b) => a - b);
    box.classList.toggle("empty", !played.length);
    if (!played.length) { box.textContent = "Type a fret number to see its note."; return; }
    box.innerHTML = `<b></b><span></span>`;
    box.querySelector("b").textContent = played.map((m) => SoundPad.midiName(m)).join(" + ");
    box.querySelector("span").textContent = played.length === 1
      ? "One note"
      : `${TabHelper.chordName(midis) || "No common chord name"} — place them all in the same column`;
  }
};
