/* ------------------------------------------------------------------
 * Sound Pad — Sample library
 * Audio files in the server's ./samples folder (scanned when the page
 * loads, see ROADMAP.md "Getting good sounds into samples/"):
 *
 *   samples/drums/<Kit>/<pad>….wav   sampled drum kits (round robin, velocity layers)
 *   samples/instruments/…            Sampler presets
 *   samples/user/…                   files imported from the app ("Import sample…")
 *   samples/ir/cab/…                 guitar / bass cabinet impulse responses
 *   samples/ir/reverb/…              reverb impulse responses
 *
 * Paths are stored in songs relative to ./samples ("ir/cab/v30.wav").
 * Decoded buffers are cached and shared by live playback and the WAV
 * export (an AudioBuffer works in any context; a different sample rate is
 * resampled by the source node).
 *
 *   await Samples.scan()          list the files (needs the local server)
 *   Samples.get(path)             the decoded buffer now, or null (starts loading)
 *   await Samples.load(path)      the decoded buffer
 *   await Samples.upload(file)    → the new path (in user/)
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Samples = {
  AUDIO: /\.(wav|mp3|ogg|flac|aiff?|m4a)$/i,
  files: [],             // every audio file, relative to ./samples
  available: false,      // false without the local server (opened as a file)
  _buffers: new Map(),   // path → AudioBuffer
  _loading: new Map(),   // path → Promise<AudioBuffer>
  _listeners: [],

  /** Ask the server what's in ./samples. Never throws: no server = no samples. */
  async scan() {
    try {
      const res = await fetch("/api/samples", { cache: "no-store" });
      if (!res.ok) throw new Error(res.statusText);
      const data = await res.json();
      this.files = (data.files || []).filter((f) => this.AUDIO.test(f)).sort((a, b) => a.localeCompare(b));
      this.available = true;
    } catch {
      this.files = [];
      this.available = false;
    }
    this._listeners.forEach((fn) => fn());
    return this.files;
  },

  /** Run `fn` after every scan (to rebuild menus / preset lists). */
  onScan(fn) {
    this._listeners.push(fn);
  },

  url(path) {
    return "/samples/" + path.split("/").map(encodeURIComponent).join("/");
  },

  /** File name without folder or extension ("Mesa 4x12 V30"). */
  label(path) {
    return path.split("/").pop().replace(this.AUDIO, "").replace(/[_]+/g, " ");
  },

  under(prefix) {
    return this.files.filter((f) => f.startsWith(prefix));
  },

  cabIRs() { return this.under("ir/cab/"); },
  reverbIRs() { return this.under("ir/reverb/"); },
  /** Sampler presets: instruments/ and imported files. */
  instruments() { return this.under("instruments/").concat(this.under("user/")); },

  /**
   * Sampled drum kits: [{ name, pads: { kick: [[layer1 files…], [layer2…]], … } }].
   * `padFor(fileName)` → pad id or null (see SoundPad.drumPadFor); sub-folders of a
   * kit count too, so a folder named "Kick" works. `_v2` etc. = velocity layer
   * (1 = softest); several files in a layer alternate (round robin).
   */
  drumKits(padFor) {
    const kits = new Map();
    this.under("drums/").forEach((f) => {
      const parts = f.split("/");
      if (parts.length < 3) return;
      const kit = parts[1], file = parts.slice(2).join(" ").toLowerCase();
      const pad = padFor(parts[parts.length - 1]) || padFor(file);
      if (!pad) return;
      const m = file.match(/[_\- ]v(\d+)/);
      const layer = m ? parseInt(m[1], 10) : 1;
      if (!kits.has(kit)) kits.set(kit, {});
      const pads = kits.get(kit);
      (pads[pad] = pads[pad] || {});
      (pads[pad][layer] = pads[pad][layer] || []).push(f);
    });
    return [...kits.entries()].map(([name, byPad]) => {
      const pads = {};
      Object.entries(byPad).forEach(([pad, layers]) => {
        pads[pad] = Object.keys(layers).map(Number).sort((a, b) => a - b).map((k) => layers[k]);
      });
      return { name, pads };
    });
  },

  // --- Decoding ------------------------------------------------------------
  // A buffer source plays any sample rate, but a ConvolverNode (cabinet / reverb
  // impulse responses) needs the context's own rate — so buffers are decoded per
  // rate: get(path) for playback, get(path, ctx.sampleRate) for a convolver.
  // The file is fetched once; each rate decodes (resamples) its own copy.

  DEFAULT_RATE: 48000,
  _files: new Map(),      // path → Promise<ArrayBuffer> (raw file)
  _decoders: new Map(),   // rate → OfflineAudioContext used for decoding

  _key(path, rate) {
    return `${rate || this.DEFAULT_RATE}|${path}`;
  },

  _decoder(rate) {
    if (!this._decoders.has(rate)) this._decoders.set(rate, new OfflineAudioContext(2, 1, rate));
    return this._decoders.get(rate);
  },

  _file(path) {
    if (!this._files.has(path)) {
      const p = fetch(this.url(path)).then((r) => {
        if (!r.ok) throw new Error(`${path}: ${r.status}`);
        return r.arrayBuffer();
      });
      p.catch(() => this._files.delete(path));
      this._files.set(path, p);
    }
    return this._files.get(path);
  },

  /** The decoded buffer now (at `rate`, default 48 kHz), or null — then it starts loading. */
  get(path, rate) {
    if (!path) return null;
    const buf = this._buffers.get(this._key(path, rate));
    if (buf) return buf;
    this.load(path, rate).catch(() => {});
    return null;
  },

  load(path, rate) {
    const r = rate || this.DEFAULT_RATE, key = this._key(path, r);
    if (this._buffers.has(key)) return Promise.resolve(this._buffers.get(key));
    if (this._loading.has(key)) return this._loading.get(key);
    const p = this._file(path)
      .then((data) => this._decoder(r).decodeAudioData(data.slice(0)))     // decoding detaches its input: copy
      .then((buf) => { this._buffers.set(key, buf); this._loading.delete(key); return buf; })
      .catch((err) => { this._loading.delete(key); console.warn("[Sound Pad samples]", err); throw err; });
    this._loading.set(key, p);
    return p;
  },

  /** Load several (at `rate`); failures are skipped (resolve anyway). */
  loadAll(paths, rate) {
    return Promise.all(paths.map((p) => this.load(p, rate).catch(() => null)));
  },

  /**
   * Send files to the server → their paths. `dest` = "user" (default), "ir/cab",
   * "ir/reverb" or "drums/<kit name>". Rescans once at the end.
   */
  async upload(files, dest = "user") {
    const paths = [];
    for (const file of [].concat(files)) {
      if (!this.AUDIO.test(file.name)) continue;
      const q = `name=${encodeURIComponent(file.name)}&dest=${encodeURIComponent(dest)}`;
      const res = await fetch("/api/samples/upload?" + q, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${file.name}: ${data.error || res.statusText}`);
      paths.push(data.path);
    }
    await this.scan();
    return paths;
  },
};
