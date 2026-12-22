/* ------------------------------------------------------------------
 * Sound Pad — Parts library: riffs, beats and melodies you keep and reuse
 * in any song. Saved as files in the storage folder's parts/ (see
 * server.js; browser storage only without the server).
 *
 * A library part: { id, name, kind: "drums" | "notes", type, preset,
 *                   length (steps), bpm, notes: [{ step, len, key, vel, art? }] }
 * Drum parts go into drum tracks / lines, note parts into any other.
 *
 *   await PartsLibrary.save({ name, drums, type, preset, notes, length })
 *   PartsLibrary.menu(anchorEl, { drums }, (part) => …)   pick one from a pop-up list
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.PartsLibrary = {
  /** Keep notes as a library part (positions relative to `from`). Same name + kind overwrites. */
  async save({ name, drums, type, preset, notes, length, from = 0, bpm }) {
    const clean = String(name || "").trim().slice(0, 40);
    if (!clean) return null;
    const rec = {
      name: clean,
      kind: drums ? "drums" : "notes",
      type, preset, bpm,
      length: Math.max(1, Math.round(length)),
      notes: notes.map((n) => ({ step: Math.round((n.step - from) * 6) / 6, len: n.len, key: n.key, vel: n.vel, ...(n.art ? { art: { ...n.art } } : {}) }))
        .filter((n) => n.step >= 0),
    };
    return SoundPad.Store.savePart(rec);
  },

  /** Notes of a library part, moved to start at `at` (fresh objects). */
  notesAt(part, at = 0) {
    return part.notes.map((n) => ({ step: at + n.step, len: n.len, key: n.key, vel: n.vel ?? SoundPad.DEFAULT_VEL, ...(n.art ? { art: { ...n.art } } : {}) }));
  },

  /** A pop-up list of the library parts that fit (drums / notes) under `anchor`; click one → onPick(part). */
  async menu(anchor, { drums }, onPick) {
    this.close();
    const box = document.createElement("div");
    box.className = "lib-menu";
    box.innerHTML = `<div class="lib-menu-head">Parts library <span>${drums ? "drum parts" : "note parts"}</span></div><div class="lib-menu-list">loading…</div>`;
    document.body.appendChild(box);
    const r = SoundPad.UI.box(anchor);
    box.style.left = Math.max(8, Math.min(window.innerWidth / SoundPad.UI.zoom - 340, r.left)) + "px";
    box.style.top = r.bottom + 4 + "px";
    this._open = box;
    const away = (e) => { if (!box.contains(e.target) && e.target !== anchor) this.close(); };
    setTimeout(() => document.addEventListener("pointerdown", away, true), 0);
    box._away = away;

    const list = box.querySelector(".lib-menu-list");
    const all = (await SoundPad.Store.parts()).filter((p) => (p.kind === "drums") === !!drums);
    list.innerHTML = "";
    if (!all.length) {
      list.innerHTML = `<p class="lib-menu-empty">No ${drums ? "drum" : "note"} parts saved yet — use “To library” to keep one.</p>`;
      return;
    }
    const bar = SoundPad.Meter.bar;
    all.forEach((p) => {
      const row = document.createElement("div");
      row.className = "lib-menu-item";
      const bars = p.length / bar;
      const meta = `${Number.isInteger(bars) ? bars : bars.toFixed(1)} bar${bars === 1 ? "" : "s"} · ${p.notes.length} notes${p.type && p.type !== "drums" ? " · " + p.type : ""}`;
      row.innerHTML = `<button class="lib-menu-pick"><b></b><span></span></button><button class="lib-menu-del" title="Delete from the library">✕</button>`;
      row.querySelector("b").textContent = p.name;
      row.querySelector("span").textContent = meta;
      row.querySelector(".lib-menu-pick").addEventListener("click", () => { this.close(); onPick(p); });
      row.querySelector(".lib-menu-del").addEventListener("click", async () => {
        if (!(await SoundPad.UI.confirm(`Delete "${p.name}" from the library?`, "Songs that use it keep their notes.", { ok: "Delete", danger: true }))) return;
        await SoundPad.Store.removePart(p.id);
        row.remove();
      });
      list.appendChild(row);
    });
  },

  close() {
    const box = this._open;
    if (!box) return;
    document.removeEventListener("pointerdown", box._away, true);
    box.remove();
    this._open = null;
  },
};
