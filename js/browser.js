/* ------------------------------------------------------------------
 * Sound Pad — Browser (left side): Sounds and Parts
 *
 * Sounds: every instrument preset, searchable, by category, with your
 * ★ favourites and the sounds you used last on top.
 *   click a sound  → hear it
 *   +              → a new track / line with it
 *   ⇄              → give it to the selected track (same kind of instrument)
 *   Import         → samples, drum kit folders, cabinet / reverb IRs
 * Parts: your parts library (js/parts-library.js) — ▶ hear it, Insert it
 * into the open track / selected line, delete it; save the open part / selection.
 * The song list (Songs) is built by the app.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Browser = class Browser {
  constructor(o) {
    this.o = o;
    this.query = "";
    this.closed = new Set(SoundPad.Browser._load("soundpad.br.closed", []));
    this.favs = new Set(SoundPad.Browser._load("soundpad.br.favs", []));
    this.recent = SoundPad.Browser._load("soundpad.br.recent", []);
    this._buildSounds();
  }

  static _load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } }
  static _save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* blocked */ } }

  // --- Sounds ----------------------------------------------------------------

  _buildSounds() {
    const el = this.o.soundsEl;
    el.innerHTML = `
      <input class="br-search" type="search" placeholder="Search sounds… (e.g. bass, pad, metal)" spellcheck="false" />
      <p class="br-hint">Click to hear · <b>+</b> adds a track · <b>⇄</b> gives the sound to the selected track · ★ favourite</p>
      <div class="br-list"></div>`;
    this.searchEl = el.querySelector(".br-search");
    this.listEl = el.querySelector(".br-list");
    this.searchEl.addEventListener("input", () => { this.query = this.searchEl.value.trim().toLowerCase(); this.renderSounds(); });
    this.searchEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {             // Enter adds the first match
        const first = this._items().find((it) => this._match(it));
        if (first) this.o.onAdd(first);
      }
      if (e.key === "Escape") { this.searchEl.value = ""; this.query = ""; this.renderSounds(); this.searchEl.blur(); }
    });
  }

  focusSearch() {
    setTimeout(() => { this.searchEl.focus(); this.searchEl.select(); }, 0);
  }

  /** Every sound: [{ type, preset, name, category, key }]. */
  _items() {
    const out = [];
    SoundPad.Instruments.catalog().forEach(({ category, items }) => items.forEach((it) => out.push({ ...it, category, key: `${it.type}|${it.preset}` })));
    out.push({ type: "audio", preset: "audio", name: "Audio track (record / import)", category: "Audio", key: "audio|audio" });
    return out;
  }

  _match(it) {
    if (!this.query) return true;
    const hay = `${it.name} ${it.category} ${SoundPad.Browser.TYPE_NAMES[it.type] || it.type}`.toLowerCase();
    return this.query.split(/\s+/).every((w) => hay.includes(w));
  }

  /** Remember a sound that was just used (top of "Recent"). */
  noteUsed({ type, preset }) {
    const key = `${type}|${preset}`;
    this.recent = [key, ...this.recent.filter((k) => k !== key)].slice(0, 6);
    SoundPad.Browser._save("soundpad.br.recent", this.recent);
    this.renderSounds();
  }

  renderSounds() {
    if (!this.listEl) return;
    const items = this._items();
    const byKey = new Map(items.map((it) => [it.key, it]));
    const target = this.o.target ? this.o.target() : null;
    this.listEl.innerHTML = "";
    const section = (title, list, id) => {
      if (!list.length) return;
      const cat = document.createElement("div");
      cat.className = "br-cat" + (this.closed.has(id) && !this.query ? " closed" : "");
      const h = document.createElement("h4");
      h.textContent = `${this.closed.has(id) && !this.query ? "▸" : "▾"} ${title}`;
      h.title = "Click to fold / unfold";
      h.addEventListener("click", () => {
        if (this.closed.has(id)) this.closed.delete(id); else this.closed.add(id);
        SoundPad.Browser._save("soundpad.br.closed", [...this.closed]);
        this.renderSounds();
      });
      cat.appendChild(h);
      list.forEach((it) => cat.appendChild(this._row(it, target)));
      this.listEl.appendChild(cat);
    };
    if (!this.query) {
      section("★ Favourites", [...this.favs].map((k) => byKey.get(k)).filter(Boolean), "_fav");
      section("Recent", this.recent.map((k) => byKey.get(k)).filter(Boolean), "_recent");
    }
    const cats = new Map();
    items.filter((it) => this._match(it)).forEach((it) => {
      if (!cats.has(it.category)) cats.set(it.category, []);
      cats.get(it.category).push(it);
    });
    cats.forEach((list, c) => section(c, list, c));
    if (this.query && !cats.size) {
      const p = document.createElement("p");
      p.className = "br-hint";
      p.textContent = `Nothing matches "${this.query}".`;
      this.listEl.appendChild(p);
    }
    this._renderImport();
  }

  _row(it, target) {
    const row = document.createElement("div");
    row.className = "br-item";
    row.title = `${it.name} — click to hear · double-click to add a track`;
    row.innerHTML = `<span class="br-name"></span><button class="br-fav" title="Favourite">★</button><button class="br-use" title="">⇄</button><button class="br-add" title="Add a track with this sound">+</button>`;
    row.querySelector(".br-name").textContent = it.name;
    const fav = row.querySelector(".br-fav");
    fav.classList.toggle("on", this.favs.has(it.key));
    fav.addEventListener("click", (e) => {
      e.stopPropagation();
      if (this.favs.has(it.key)) this.favs.delete(it.key); else this.favs.add(it.key);
      SoundPad.Browser._save("soundpad.br.favs", [...this.favs]);
      this.renderSounds();
    });
    const use = row.querySelector(".br-use");
    const usable = target && target.type === it.type && target.preset !== it.preset && it.type !== "audio";
    use.style.visibility = usable ? "visible" : "hidden";
    if (usable) use.title = `Give "${target.name}" this sound`;
    use.addEventListener("click", (e) => { e.stopPropagation(); this.o.onUse(it); this.renderSounds(); });
    row.querySelector(".br-add").addEventListener("click", (e) => { e.stopPropagation(); this.o.onAdd(it); });
    row.addEventListener("click", () => {
      this.listEl.querySelectorAll(".br-item.playing").forEach((x) => x.classList.remove("playing"));
      row.classList.add("playing");
      this.o.onPreview(it);
    });
    row.addEventListener("dblclick", () => this.o.onAdd(it));
    return row;
  }

  _renderImport() {
    const im = this.o.importers;
    if (!im) return;
    const cat = document.createElement("div");
    cat.className = "br-cat";
    cat.innerHTML = `<h4>Import your own</h4><div class="br-actions"></div>`;
    const box = cat.querySelector(".br-actions");
    [["Sample → Sampler…", im.sample, "Any recording (a note, a hit, a vocal chop, a loop) played from the piano roll"],
      ["Drum kit folder…", im.kit, "A folder of drum one-shots (kick, snare, hats…) → a sampled kit"],
      ["Cabinet IR…", im.cab, "Guitar / bass cabinet impulse responses → the amp's Cabinet control"],
      ["Reverb IR…", im.reverb, "Room / hall / plate impulse responses → Mixer → Reverb"]].forEach(([label, fn, title]) => {
      const b = document.createElement("button");
      b.className = "tbtn small";
      b.textContent = label;
      b.title = title;
      b.addEventListener("click", fn);
      box.appendChild(b);
    });
    this.listEl.appendChild(cat);
  }

  // --- Parts library -------------------------------------------------------------

  async renderParts() {
    const el = this.o.partsEl;
    const target = this.o.partTarget ? this.o.partTarget() : null;
    el.innerHTML = `
      <button class="tbtn small save br-savepart" title="Keep the open part (Patterns) or the selected notes / line (Lines) in the library">⤓ Save ${target ? `from "${target.name}"` : "a part"} to the library</button>
      <p class="br-hint">${target ? `Insert puts a part into <b>${target.name}</b> (${target.drums ? "drum parts" : "note parts"} fit).` : "Open a track (or select a line) to insert parts into it."} ▶ hears it first.</p>
      <div class="br-parts">loading…</div>`;
    el.querySelector(".br-savepart").disabled = !target;
    el.querySelector(".br-savepart").addEventListener("click", () => this.o.onSavePart());
    const list = el.querySelector(".br-parts");
    const all = await SoundPad.Store.parts();
    list.innerHTML = "";
    if (!all.length) {
      list.innerHTML = `<p class="br-hint">Your library is empty. Keep a riff or a beat with the button above (or right-click a part / a selection → Save to the library) — then reuse it in any song.</p>`;
      return;
    }
    const bar = SoundPad.Meter.bar;
    // Parts that fit the target first.
    const fits = (p) => target && (p.kind === "drums") === target.drums;
    all.sort((a, b) => (fits(b) ? 1 : 0) - (fits(a) ? 1 : 0));
    all.forEach((p) => {
      const item = document.createElement("div");
      item.className = "part-item";
      const bars = p.length / bar;
      item.innerHTML = `<b></b><span class="meta"></span><div class="br-actions">
        <button class="tbtn small" data-a="play" title="Hear it">▶</button>
        <button class="tbtn small" data-a="insert">Insert</button>
        <button class="tbtn small danger" data-a="del" title="Delete from the library">Delete</button></div>`;
      item.querySelector("b").textContent = p.name;
      item.querySelector(".meta").textContent = `${p.kind === "drums" ? "Drums" : SoundPad.Browser.TYPE_NAMES[p.type] || "Notes"} · ${Number.isInteger(bars) ? bars : bars.toFixed(1)} bar${bars === 1 ? "" : "s"} · ${p.notes.length} notes`;
      const ins = item.querySelector('[data-a="insert"]');
      ins.disabled = !fits(p);
      ins.title = fits(p) ? `Insert into ${target.name}` : target ? `Doesn't fit "${target.name}" (${p.kind === "drums" ? "a drum part" : "a note part"})` : "Open a track first";
      ins.addEventListener("click", () => this.o.onInsertPart(p));
      item.querySelector('[data-a="play"]').addEventListener("click", () => this.o.onPreviewPart(p));
      item.querySelector('[data-a="del"]').addEventListener("click", async () => {
        const ok = await SoundPad.UI.confirm(`Delete "${p.name}" from the library?`, "Songs that use it keep their notes.", { ok: "Delete", danger: true });
        if (!ok) return;
        await SoundPad.Store.removePart(p.id);
        this.renderParts();
      });
      list.appendChild(item);
    });
  }
};

SoundPad.Browser.TYPE_NAMES = { drums: "Drums", synth: "Synth", guitar: "Guitar", "bass-guitar": "Bass guitar", sampler: "Sampler", audio: "Audio" };
