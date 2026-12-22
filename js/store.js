/* ------------------------------------------------------------------
 * Sound Pad — Store
 * Two backends, chosen automatically:
 *   • Served from http(s) (the local server, start.bat) → everything is a
 *     real file in the storage folder you choose (see server.js):
 *     songs, the parts library, your synth presets, the autosave.
 *   • Opened as a file:// page (no server) → falls back to the browser's
 *     localStorage, which is convenient but fragile (can vanish).
 * All methods are async so callers don't care which backend is active.
 *
 *   Store.all() / get(id) / save(song) / remove(id)        songs
 *   Store.parts() / savePart(part) / removePart(id)        parts library
 *   Store.presets() / savePreset(preset)                   "My sounds"
 *   Store.autosave(kind, data) / restore(kind) / clearAutosave(kind)
 *   Store.settings() / setFolder(path, copy)               the storage folder
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Store = {
  KEY: "soundpad.sequences.v1",
  PARTS_KEY: "soundpad.parts.v1",
  PRESETS_KEY: "soundpad.presets.v1",
  AUTO_KEY: "soundpad.autosave.v1.",
  useServer: location.protocol === "http:" || location.protocol === "https:",
  folder: null,        // the storage folder's path (after settings())

  /** Human-readable description of where saves are going. */
  backendLabel() {
    if (!this.useServer) return "Saving to browser storage — start Sound Pad with start.bat to save files in a folder you choose";
    return this.folder ? `Saving to ${this.folder}` : "Saving to the storage folder on disk";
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

  // --- Songs -------------------------------------------------------------

  async all() {
    if (this.useServer) {
      try { return await this._json("/api/sequences"); } catch { return []; }
    }
    return this._local(this.KEY);
  },

  async get(id) {
    const list = await this.all();
    return list.find((s) => s.id === id) || null;
  },

  async save(seq) {
    if (this.useServer) return this._post("/api/sequences", seq);
    return this._saveLocal(this.KEY, seq, "seq");
  },

  async remove(id) {
    if (this.useServer) {
      await fetch("/api/sequences/" + encodeURIComponent(id), { method: "DELETE" });
      return;
    }
    localStorage.setItem(this.KEY, JSON.stringify(this._local(this.KEY).filter((s) => s.id !== id)));
  },

  // --- Parts library: { name, kind: "drums" | "notes", type, preset, length, notes } ----------

  async parts() {
    if (this.useServer) {
      try { return await this._json("/api/parts"); } catch { return []; }
    }
    return this._local(this.PARTS_KEY);
  },

  async savePart(part) {
    if (this.useServer) return this._post("/api/parts", part);
    return this._saveLocal(this.PARTS_KEY, part, "part");
  },

  async removePart(id) {
    if (this.useServer) {
      await fetch("/api/parts/" + encodeURIComponent(id), { method: "DELETE" });
      return;
    }
    localStorage.setItem(this.PARTS_KEY, JSON.stringify(this._local(this.PARTS_KEY).filter((s) => s.id !== id)));
  },

  // --- Your synth presets ------------------------------------------------------------------

  async presets() {
    if (this.useServer) {
      try { return await this._json("/api/presets"); } catch { return []; }
    }
    return this._local(this.PRESETS_KEY);
  },

  async savePreset(pr) {
    if (this.useServer) return this._post("/api/presets", pr);
    const list = this._local(this.PRESETS_KEY).filter((x) => x.id !== pr.id);
    list.push(pr);
    localStorage.setItem(this.PRESETS_KEY, JSON.stringify(list));
    return pr;
  },

  // --- Autosave of the work in progress: { kind, record, seqId, name } ----------------------

  async autosave(kind, data) {
    const body = { ...data, kind };
    if (this.useServer) return this._post("/api/autosave", body);
    try { localStorage.setItem(this.AUTO_KEY + kind, JSON.stringify({ ...body, savedAt: Date.now() })); } catch { /* full */ }
    return { ok: true };
  },

  async restore(kind) {
    if (this.useServer) {
      try { return await this._json("/api/autosave?kind=" + kind); } catch { return null; }
    }
    return this._local(this.AUTO_KEY + kind, null);
  },

  async clearAutosave(kind) {
    if (this.useServer) {
      await fetch("/api/autosave?kind=" + kind, { method: "DELETE" }).catch(() => {});
      return;
    }
    localStorage.removeItem(this.AUTO_KEY + kind);
  },

  // --- The storage folder --------------------------------------------------------------------

  async settings() {
    if (!this.useServer) return null;
    try {
      const s = await this._json("/api/settings");
      this.folder = s.folder;
      return s;
    } catch { return null; }
  },

  /** Use another folder for everything ("" = back to the app folder); `copy` brings what's saved along. */
  async setFolder(folder, copy) {
    const s = await this._post("/api/settings", { folder, copy });
    this.folder = s.folder;
    return s;
  },

  // --- localStorage fallback ----------------------------------------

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
