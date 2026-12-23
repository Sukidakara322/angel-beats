/* ------------------------------------------------------------------
 * Sound Pad — Local folder (no server needed)
 * Reads and writes one folder on this computer straight from the browser
 * (File System Access API, Chrome / Edge). Same layout as server.js with a
 * chosen storage folder, so the web page and start.bat can share one:
 *
 *   songs/*.json   parts/*.json   presets.json   autosave/   samples/…
 *
 *   BrowserDb.get / set / del        a few small things kept in the browser: which folder
 *                                    was picked, and the safety copy of unsaved work
 *   LocalFolder.pickHome(handle)     the Sound Pad folder in what the user picked
 *   new LocalFolder(handle)          songs, parts, presets, autosave, samples in it
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

/** A tiny key → value store in IndexedDB (folder handles can't go into localStorage). */
SoundPad.BrowserDb = {
  _open: null,

  _db() {
    if (!this._open) {
      this._open = new Promise((resolve, reject) => {
        const rq = indexedDB.open("soundpad", 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore("kv");
        rq.onsuccess = () => resolve(rq.result);
        rq.onerror = () => reject(rq.error);
      });
      this._open.catch(() => { this._open = null; });
    }
    return this._open;
  },

  async _run(mode, fn) {
    const db = await this._db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", mode);
      const rq = fn(tx.objectStore("kv"));
      tx.oncomplete = () => resolve(rq.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  },

  get(key) { return this._run("readonly", (s) => s.get(key)); },
  set(key, value) { return this._run("readwrite", (s) => s.put(value, key)); },
  del(key) { return this._run("readwrite", (s) => s.delete(key)); },
};

SoundPad.LocalFolder = class LocalFolder {
  static HOME = "Sound Pad";

  static get supported() {
    return !!window.showDirectoryPicker && !!window.indexedDB;
  }

  /**
   * The folder to use inside what the user picked. A Sound Pad folder or an empty one is
   * used as it is; anything else (Documents, OneDrive…) gets one "Sound Pad" folder in it,
   * so our files never mix with the user's.
   */
  static async pickHome(picked) {
    const names = new Set();
    for await (const [name] of picked.entries()) {
      if (!name.startsWith(".") && name.toLowerCase() !== "desktop.ini") names.add(name);
    }
    const ours = names.has("songs") && names.has("parts") && names.has("autosave");
    if (!names.size || ours) return picked;
    return picked.getDirectoryHandle(this.HOME, { create: true });
  }

  constructor(handle) {
    this.handle = handle;
    this._cache = new Map();             // "songs/x.json" → { stamp, data }: unchanged files aren't read again
    this._queue = Promise.resolve();     // changes run one after another
  }

  get name() { return this.handle.name; }

  _change(fn) {
    const p = this._queue.then(fn);
    this._queue = p.catch(() => {});
    return p;
  }

  // --- Files ------------------------------------------------------------------

  static isMissing(err) { return !!err && err.name === "NotFoundError"; }

  async _dir(path, create = false) {
    let d = this.handle;
    for (const name of path.split("/").filter(Boolean)) d = await d.getDirectoryHandle(name, { create });
    return d;
  }

  /** The File at `path` ("songs/x.json"), or null if there is none. */
  async _file(path) {
    const at = path.lastIndexOf("/");
    try {
      const dir = await this._dir(path.slice(0, Math.max(0, at)));
      return await (await dir.getFileHandle(path.slice(at + 1))).getFile();
    } catch (err) {
      if (!LocalFolder.isMissing(err)) throw err;
      await this.check();                // the file is missing — or the whole folder is
      return null;
    }
  }

  async _write(path, data) {
    const at = path.lastIndexOf("/");
    const dir = await this._dir(path.slice(0, Math.max(0, at)), true);
    const out = await (await dir.getFileHandle(path.slice(at + 1), { create: true })).createWritable();
    try {
      await out.write(data);
      await out.close();                 // the old file is replaced only here
    } catch (err) {
      await out.abort().catch(() => {});
      throw err;
    }
  }

  async _remove(path) {
    const at = path.lastIndexOf("/");
    try {
      await (await this._dir(path.slice(0, Math.max(0, at)))).removeEntry(path.slice(at + 1));
    } catch (err) {
      if (!LocalFolder.isMissing(err)) throw err;
    }
  }

  /** Throws if the folder itself can't be read (moved, deleted, drive unplugged, permission gone). */
  async check() {
    await this.handle.keys().next();
  }

  /** Create the sub-folders — which also proves that we may write here. */
  async prepare() {
    for (const d of ["songs", "parts", "autosave", "samples"]) await this._dir(d, true);
  }

  /** Every file under `path`, relative to it. */
  async _walk(path) {
    const out = [];
    const walk = async (dir, rel) => {
      for await (const [name, h] of dir.entries()) {
        if (name.startsWith(".")) continue;
        if (h.kind === "directory") await walk(h, rel + name + "/");
        else out.push(rel + name);
      }
    };
    try {
      await walk(await this._dir(path), "");
    } catch (err) {
      if (!LocalFolder.isMissing(err)) throw err;
      await this.check();
    }
    return out;
  }

  // --- Records (songs, parts) -----------------------------------------------------

  async readAll(dir) {
    const list = [];
    for (const f of await this._walk(dir)) {
      if (!f.endsWith(".json") || f.includes("/")) continue;
      const path = `${dir}/${f}`;
      try {
        const file = await this._file(path);
        if (!file) continue;
        const stamp = `${file.lastModified}:${file.size}`;
        let hit = this._cache.get(path);
        if (!hit || hit.stamp !== stamp) {
          hit = { stamp, data: JSON.parse(await file.text()) };
          this._cache.set(path, hit);
        }
        if (hit.data && typeof hit.data === "object") list.push(structuredClone(hit.data));
      } catch (err) {
        if (err.name === "NotAllowedError") throw err;
        console.warn("[Sound Pad folder]", path, err);        // one broken file never hides the others
      }
    }
    return list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  }

  /**
   * Save a record; the same name (and kind) overwrites in place. `guard(existing)` runs
   * just before an overwrite and may throw to prevent it.
   */
  saveRecord(dir, prefix, rec, guard = null) {
    return this._change(async () => {
      const kind = (s) => s.kind || "patterns";
      const existing = (await this.readAll(dir)).find((s) => s.name === rec.name && kind(s) === kind(rec));
      if (existing && guard) guard(existing);
      const own = existing && LocalFolder._okId(prefix, existing.id);
      const record = {
        ...rec,
        id: own ? existing.id : `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
        savedAt: Date.now(),
      };
      await this._write(`${dir}/${record.id}.json`, JSON.stringify(record, null, 2));
      return record;
    });
  }

  removeRecord(dir, prefix, id) {
    return this._change(async () => {
      if (LocalFolder._okId(prefix, id)) await this._remove(`${dir}/${id}.json`);
    });
  }

  static _okId(prefix, id) {
    return new RegExp(`^${prefix}_[a-z0-9]+$`, "i").test(String(id));
  }

  // --- Presets, autosave --------------------------------------------------------------

  async _json(path) {
    const file = await this._file(path);
    return file ? JSON.parse(await file.text()) : null;
  }

  async presets() {
    const list = await this._json("presets.json");
    return Array.isArray(list) ? list : [];
  }

  /** (An unreadable presets.json throws here instead of being replaced.) */
  savePreset(pr) {
    return this._change(async () => {
      const list = (await this.presets()).filter((x) => x.id !== pr.id);
      list.push({ id: pr.id, name: pr.name, flat: pr.flat, savedAt: Date.now() });
      await this._write("presets.json", JSON.stringify(list, null, 2));
      return pr;
    });
  }

  autosave(kind, data) { return this._change(() => this._write(`autosave/${kind}.json`, JSON.stringify(data))); }
  restore(kind) { return this._json(`autosave/${kind}.json`); }
  clearAutosave(kind) { return this._change(() => this._remove(`autosave/${kind}.json`)); }

  // --- Samples ----------------------------------------------------------------------------

  listSamples() { return this._walk("samples"); }

  async readSample(path) {
    const file = await this._file("samples/" + path);
    if (!file) throw new Error(`${path}: not in the folder`);
    return file.arrayBuffer();
  }

  static cleanName(s, max = 80) {
    return String(s || "").split(/[\\/]/).pop().replace(/[^\w .()+-]+/g, "_").replace(/^\.+/, "").slice(0, max).trim();
  }

  /** Store an audio file in samples/<dest> (never overwrites: "name 2.wav"…) → its path under samples/. */
  saveSample(file, dest = "user") {
    let dir = dest;
    if (dest.startsWith("drums/")) {
      const kit = LocalFolder.cleanName(dest.slice(6), 60);
      if (!kit) throw new Error("bad kit name");
      dir = `drums/${kit}`;
    } else if (!["user", "ir/cab", "ir/reverb"].includes(dest)) throw new Error("bad destination");
    return this._change(async () => {
      const clean = LocalFolder.cleanName(file.name) || "sample.wav";
      const dot = clean.lastIndexOf(".");
      const base = clean.slice(0, dot) || "sample", ext = clean.slice(dot);
      let name = base + ext;
      for (let n = 2; await this._file(`samples/${dir}/${name}`); n++) name = `${base} ${n}${ext}`;
      await this._write(`samples/${dir}/${name}`, file);
      return `${dir}/${name}`;
    });
  }

  // --- Moving to another folder -----------------------------------------------------------------

  /** Copy songs, parts, samples and presets into `other`; nothing already there is overwritten. */
  async copyTo(other) {
    const paths = ["presets.json"];
    for (const d of ["songs", "parts", "samples"]) paths.push(...(await this._walk(d)).map((f) => `${d}/${f}`));
    let copied = 0;
    for (const p of paths) {
      const file = await this._file(p);
      if (!file || (await other._file(p))) continue;
      await other._change(() => other._write(p, file));
      copied++;
    }
    return copied;
  }
};
