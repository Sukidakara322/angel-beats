/* ------------------------------------------------------------------
 * Sound Pad — Store
 * Where everything you make is kept. Three modes, chosen by init():
 *   • "server"   the local server answers (start.bat) → real files in the
 *     storage folder (see server.js).
 *   • "local"    a plain web page (GitHub Pages…) → real files in a folder you
 *     pick on this computer (js/local-folder.js, Chrome / Edge). Until one is
 *     picked nothing is stored but a safety copy of unsaved work; browsers that
 *     can't open folders save songs as downloads.
 *   • "browser"  index.html opened as a file:// page → localStorage.
 * All methods are async so callers don't care which mode is active.
 *
 *   await Store.init()                                     find the mode, reopen the folder
 *   Store.all() / get(id) / save(song) / remove(id)        songs
 *   Store.parts() / savePart(part) / removePart(id)        parts library
 *   Store.presets() / savePreset(preset)                   "My sounds"
 *   Store.autosave(kind, data) / restore(kind) / clearAutosave(kind)
 *   Store.settings() / setFolder(path, copy)               the server's storage folder
 *   Store.pick() / use(folder) / reconnect()               the local folder ("local" mode)
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Store = {
  KEY: "soundpad.sequences.v1",
  PARTS_KEY: "soundpad.parts.v1",
  PRESETS_KEY: "soundpad.presets.v1",
  AUTO_KEY: "soundpad.autosave.v1.",
  FOLDER_AUTOSAVE_MS: 8000,
  mode: null,          // "server" | "local" | "browser" (after init())
  folder: null,        // where saves go, for messages: the server folder's path / the local folder's name
  local: null,         // the connected LocalFolder ("local" mode), or null
  waiting: null,       // a remembered folder that needs the user's OK first: { handle, label }
  /** Set by the app: ask for the folder; resolves to true once one is connected. */
  askFolder: async () => false,
  /** Set by the app: called when the connected folder can't be reached any more. */
  onLost: () => {},

  get useServer() { return this.mode === "server"; },
  get isLocal() { return this.mode === "local"; },
  get canFolder() { return this.isLocal && SoundPad.LocalFolder.supported; },

  /** Human-readable description of where saves are going. */
  backendLabel() {
    if (this.useServer) return this.folder ? `Saving to ${this.folder}` : "Saving to the storage folder on disk";
    if (this.isLocal) {
      if (this.local) return `Saving to your folder “${this.folder}”`;
      if (this.waiting) return `Your folder “${this.waiting.label}” isn't connected`;
      return this.canFolder
        ? "No folder chosen yet — pick one to keep your songs in"
        : "This browser can't save to a folder — Save downloads the song as a file (use Chrome or Edge for a folder)";
    }
    return "Saving to browser storage — start Sound Pad with start.bat to save files in a folder you choose";
  },

  async init() {
    if (location.protocol !== "http:" && location.protocol !== "https:") { this.mode = "browser"; return; }
    // Is it our server? (A web host answers 404, or some page.)
    try {
      const s = await this._json("api/settings", { cache: "no-store" });
      if (typeof s.folder === "string") { this.mode = "server"; this.folder = s.folder; return; }
    } catch { /* no server */ }
    this.mode = "local";
    if (!this.canFolder) return;
    try {
      const saved = await SoundPad.BrowserDb.get("folder");
      if (!saved || !saved.handle) return;
      this.waiting = saved;
      if ((await saved.handle.queryPermission({ mode: "readwrite" })) === "granted") await this._connect(saved);
    } catch (err) { console.warn("[Sound Pad folder]", err); }        // stays "waiting": Reconnect
  },

  async _json(url, opts) {
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || res.statusText);
    return data;
  },
  _post(url, body) {
    return this._json(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  },
  _local(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  },

  // --- The local folder ("local" mode) ------------------------------------------------------

  /** The browser's folder dialog → { folder, label } (not in use yet), or null if cancelled. Needs a click. */
  async pick() {
    let picked;
    try {
      picked = await window.showDirectoryPicker({ id: "soundpad", mode: "readwrite", startIn: "documents" });
    } catch (err) {
      if (err.name === "AbortError") return null;
      throw err;
    }
    const home = await SoundPad.LocalFolder.pickHome(picked);
    const label = home === picked ? picked.name : `${picked.name} / ${home.name}`;
    return { folder: new SoundPad.LocalFolder(home), label };
  },

  /** Keep everything in this folder from now on, and remember it for the next visit. */
  async use({ folder, label }) {
    const saved = { handle: folder.handle, label };
    await this._connect(saved, folder);
    await SoundPad.BrowserDb.set("folder", saved).catch((err) => console.warn("[Sound Pad folder]", err));
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  },

  /** Ask for access to the remembered folder again (needs a click) → true if it's connected. */
  async reconnect() {
    if (this.local) return true;
    if (!this.waiting) return false;
    if ((await this.waiting.handle.requestPermission({ mode: "readwrite" })) !== "granted") return false;
    await this._connect(this.waiting);
    return true;
  },

  async _connect({ handle, label }, folder = new SoundPad.LocalFolder(handle)) {
    await folder.check();
    await folder.prepare();
    this.local = folder;
    this.folder = label;
    this.waiting = null;
  },

  /** Run something on the folder. If the folder itself is gone, disconnect it and say so. */
  async _inFolder(fn) {
    const folder = this.local;
    try {
      return await fn(folder);
    } catch (err) {
      if (err.code === "conflict") throw err;
      const lost = await folder.check().then(() => err.name === "NotAllowedError", () => true);
      if (!lost) throw err;
      const label = this.folder || folder.name;
      if (this.local === folder) {
        this.waiting = { handle: folder.handle, label };
        this.local = this.folder = null;
        this.onLost();
      }
      throw new Error(`the folder “${label}” can't be reached — reconnect it`);
    }
  },

  /** For anything that has to be written: a connected folder, asking for one if needed. */
  async _needFolder() {
    if (this.local) return;
    if (!this.canFolder) throw new Error("this browser can't save to a folder — use Chrome or Edge");
    if (!(await this.askFolder())) throw new Error("no folder connected");
  },

  /** Write to the folder (asks for one first if needed). */
  async _write(fn) {
    await this._needFolder();
    return this._inFolder(fn);
  },

  /** Read a list from the folder; without one there's nothing. */
  async _list(fn) {
    if (!this.local) return [];
    try { return await this._inFolder(fn); } catch (err) { console.warn("[Sound Pad folder]", err); return []; }
  },

  // --- Songs -------------------------------------------------------------

  _seen: new Map(),      // song id → its savedAt when it was opened / saved here

  async all() {
    if (this.useServer) {
      try { return await this._json("api/sequences"); } catch { return []; }
    }
    if (this.isLocal) return this._list((f) => f.readAll("songs"));
    return this._local(this.KEY);
  },

  async get(id) {
    const list = await this.all();
    return list.find((s) => s.id === id) || null;
  },

  /** A song record was opened: saving over exactly this version is fine (see save()). */
  opened(id, savedAt) {
    if (id && savedAt) this._seen.set(id, savedAt);
  },

  /**
   * Save a song (the same name + kind overwrites). In a local folder — which another tab,
   * start.bat or a synced computer may write to as well — replacing a version that wasn't
   * opened here throws an error with code "conflict", unless `overwrite`.
   */
  async save(seq, { overwrite = false } = {}) {
    if (this.useServer) return this._post("api/sequences", seq);
    if (this.isLocal) {
      const guard = (existing) => {
        if (overwrite || this._seen.get(existing.id) === existing.savedAt) return;
        throw Object.assign(new Error("another version of this song is in the folder"), { code: "conflict", existing });
      };
      const record = await this._write((f) => f.saveRecord("songs", "seq", seq, guard));
      this.opened(record.id, record.savedAt);
      return record;
    }
    return this._saveLocal(this.KEY, seq, "seq");
  },

  async remove(id) {
    if (this.useServer) {
      await fetch("api/sequences/" + encodeURIComponent(id), { method: "DELETE" });
      return;
    }
    if (this.isLocal) { await this._write((f) => f.removeRecord("songs", "seq", id)); return; }
    localStorage.setItem(this.KEY, JSON.stringify(this._local(this.KEY).filter((s) => s.id !== id)));
  },

  // --- Parts library: { name, kind: "drums" | "notes", type, preset, length, notes } ----------

  async parts() {
    if (this.useServer) {
      try { return await this._json("api/parts"); } catch { return []; }
    }
    if (this.isLocal) return this._list((f) => f.readAll("parts"));
    return this._local(this.PARTS_KEY);
  },

  async savePart(part) {
    if (this.useServer) return this._post("api/parts", part);
    if (this.isLocal) return this._write((f) => f.saveRecord("parts", "part", part));
    return this._saveLocal(this.PARTS_KEY, part, "part");
  },

  async removePart(id) {
    if (this.useServer) {
      await fetch("api/parts/" + encodeURIComponent(id), { method: "DELETE" });
      return;
    }
    if (this.isLocal) { await this._write((f) => f.removeRecord("parts", "part", id)); return; }
    localStorage.setItem(this.PARTS_KEY, JSON.stringify(this._local(this.PARTS_KEY).filter((s) => s.id !== id)));
  },

  // --- Your synth presets ------------------------------------------------------------------

  async presets() {
    if (this.useServer) {
      try { return await this._json("api/presets"); } catch { return []; }
    }
    if (this.isLocal) return this._list((f) => f.presets());
    return this._local(this.PRESETS_KEY);
  },

  async savePreset(pr) {
    if (this.useServer) return this._post("api/presets", pr);
    if (this.isLocal) return this._write((f) => f.savePreset(pr));
    const list = this._local(this.PRESETS_KEY).filter((x) => x.id !== pr.id);
    list.push(pr);
    localStorage.setItem(this.PRESETS_KEY, JSON.stringify(list));
    return pr;
  },

  // --- Autosave of the work in progress: { kind, record, seqId, name } ----------------------
  // "local" mode: the browser keeps a safety copy at once; the folder gets it at most every 8 s.

  _auto: {},             // kind → { body, timer, at }: what still has to go to the folder

  async autosave(kind, data) {
    const body = { ...data, kind };
    if (this.useServer) return this._post("api/autosave", body);
    if (this.isLocal) {
      body.savedAt = Date.now();
      body.base = this._seen.get(data.seqId) || null;      // which saved version this work started from
      const a = (this._auto[kind] = this._auto[kind] || { at: 0, timer: null });
      a.body = body;
      if (!a.timer) a.timer = setTimeout(() => this._autosaveToFolder(kind), Math.max(0, a.at + this.FOLDER_AUTOSAVE_MS - Date.now()));
      await SoundPad.BrowserDb.set(this.AUTO_KEY + kind, body);
      return { ok: true };
    }
    try { localStorage.setItem(this.AUTO_KEY + kind, JSON.stringify({ ...body, savedAt: Date.now() })); } catch { /* full */ }
    return { ok: true };
  },

  async _autosaveToFolder(kind) {
    const a = this._auto[kind], body = a.body;
    a.timer = null;
    if (!this.local || !body) return;
    a.at = Date.now();
    a.body = null;
    await this._inFolder((f) => f.autosave(kind, body)).catch((err) => console.warn("[Sound Pad autosave]", err));
  },

  async restore(kind) {
    if (this.useServer) {
      try { return await this._json("api/autosave?kind=" + kind); } catch { return null; }
    }
    if (this.isLocal) {
      const found = await Promise.all([
        SoundPad.BrowserDb.get(this.AUTO_KEY + kind).catch(() => null),
        this.local ? this._inFolder((f) => f.restore(kind)).catch(() => null) : null,
      ]);
      return found.filter((a) => a && a.record).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0] || null;
    }
    return this._local(this.AUTO_KEY + kind, null);
  },

  async clearAutosave(kind) {
    if (this.useServer) {
      await fetch("api/autosave?kind=" + kind, { method: "DELETE" }).catch(() => {});
      return;
    }
    if (this.isLocal) {
      const a = this._auto[kind];
      if (a) { clearTimeout(a.timer); a.timer = a.body = null; }
      await SoundPad.BrowserDb.del(this.AUTO_KEY + kind).catch(() => {});
      if (this.local) await this._inFolder((f) => f.clearAutosave(kind)).catch(() => {});
      return;
    }
    localStorage.removeItem(this.AUTO_KEY + kind);
  },

  // --- The server's storage folder -------------------------------------------------------------

  async settings() {
    if (!this.useServer) return null;
    try {
      const s = await this._json("api/settings");
      this.folder = s.folder;
      return s;
    } catch { return null; }
  },

  /** Use another folder for everything ("" = back to the app folder); `copy` brings what's saved along. */
  async setFolder(folder, copy) {
    const s = await this._post("api/settings", { folder, copy });
    this.folder = s.folder;
    return s;
  },

  // --- localStorage ("browser" mode) ----------------------------------------

  _saveLocal(key, rec, prefix) {
    const list = this._local(key);
    const record = Object.assign({}, rec, {
      id: prefix + "_" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      savedAt: Date.now(),
    });
    const kind = (s) => s.kind || "patterns";      // a Lines save never overwrites a Patterns one
    const idx = list.findIndex((s) => s.name === rec.name && kind(s) === kind(rec));
    if (idx !== -1) {
      record.id = list[idx].id;
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    localStorage.setItem(key, JSON.stringify(list));
    return record;
  },
};
