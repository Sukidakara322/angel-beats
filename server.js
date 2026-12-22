/* ------------------------------------------------------------------
 * Sound Pad — local server (zero dependencies)
 * Serves the app AND keeps everything you make as real files on disk,
 * in a storage folder you choose (Saved Projects → "Storage folder…"):
 *
 *   <folder>/songs/      saved songs (*.json)          default: ./storage
 *   <folder>/samples/    drum kits, sampler sounds, IRs, recordings
 *   <folder>/parts/      the parts library (riffs / beats reusable in any song)
 *   <folder>/presets.json  your own synth sounds ("My sounds")
 *   <folder>/autosave/   the work in progress, saved every few seconds
 *
 * Without a chosen folder everything stays next to the app (./storage,
 * ./samples, ./parts, …). The choice is kept in soundpad.config.json.
 * Run with:  node server.js   (or double-click start.bat)
 * Then open: http://localhost:5188
 * ------------------------------------------------------------------ */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
// SOUNDPAD_CONFIG = another config file (a second, separate instance — e.g. for testing).
const CONFIG = process.env.SOUNDPAD_CONFIG || path.join(ROOT, "soundpad.config.json");
const PORT = process.env.PORT || 5188;
const AUDIO = /\.(wav|mp3|ogg|flac|aiff?|m4a)$/i;
const MAX_UPLOAD = 60 * 1024 * 1024;     // 60 MB per sample file

// --- Where things go ---------------------------------------------------------

let config = { storageDir: "" };          // "" = next to the app
try { config = { ...config, ...JSON.parse(fs.readFileSync(CONFIG, "utf8")) }; } catch { /* first run */ }

/** The folders for a storage location ("" = the app folder, with its original names). */
function layout(dir) {
  const custom = !!dir;
  const base = custom ? dir : ROOT;
  return {
    base, custom,
    songs: path.join(base, custom ? "songs" : "storage"),
    samples: path.join(base, "samples"),
    parts: path.join(base, "parts"),
    presets: path.join(base, "presets.json"),
    autosave: path.join(base, "autosave"),
  };
}
let D = layout(config.storageDir ? path.resolve(config.storageDir) : "");

function ensureDirs(d) {
  fs.mkdirSync(d.songs, { recursive: true });
  fs.mkdirSync(d.parts, { recursive: true });
  fs.mkdirSync(d.autosave, { recursive: true });
  ["drums", "instruments", "user", "ir/cab", "ir/reverb"].forEach((s) => fs.mkdirSync(path.join(d.samples, s), { recursive: true }));
}
try { ensureDirs(D); } catch (e) {
  // The chosen folder is gone (unplugged drive…): fall back to the app folder for this run.
  console.warn(`  ! storage folder unavailable (${e.message}) — using the app folder`);
  D = layout("");
  ensureDirs(D);
}

/**
 * Switch to another storage folder. `copy` = bring the songs, parts, presets
 * and samples from the current folder along (nothing at the new place is overwritten).
 */
function setStorage(dir, copy) {
  const clean = String(dir || "").trim().replace(/^"|"$/g, "");
  if (clean && !path.isAbsolute(clean)) throw new Error("give a full path, like D:\\Music\\Sound Pad");
  const next = layout(clean ? path.resolve(clean) : "");
  ensureDirs(next);
  const probe = path.join(next.base, ".soundpad-write-test");
  fs.writeFileSync(probe, "ok");
  fs.unlinkSync(probe);
  if (copy && next.base !== D.base) {
    const cp = (from, to) => { if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true, force: false, errorOnExist: false }); };
    cp(D.songs, next.songs);
    cp(D.parts, next.parts);
    cp(D.samples, next.samples);
    if (fs.existsSync(D.presets) && !fs.existsSync(next.presets)) fs.copyFileSync(D.presets, next.presets);
  }
  config.storageDir = next.custom ? next.base : "";
  fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2));
  D = next;
  return settings();
}

function settings() {
  return { folder: D.base, custom: D.custom, songs: D.songs, samples: D.samples, parts: D.parts, presets: D.presets };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".aif": "audio/aiff",
  ".aiff": "audio/aiff",
  ".m4a": "audio/mp4",
  ".md": "text/markdown; charset=utf-8",
};

// --- Samples -----------------------------------------------------------

/** Every audio file under the samples folder, as paths relative to it ("drums/Kit/kick.wav"). */
function listSamples(dir = D.samples, rel = "") {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out = out.concat(listSamples(path.join(dir, e.name), r));
    else if (AUDIO.test(e.name)) out.push(r);
  }
  return out;
}

const cleanName = (s, max = 80) => path.basename(String(s || "")).replace(/[^\w .()+-]+/g, "_").replace(/^\.+/, "").slice(0, max).trim();

/**
 * Where an upload may go: "user" (default), "ir/cab", "ir/reverb" or
 * "drums/<kit name>" — never anywhere else.
 */
function uploadDir(dest) {
  if (!dest || dest === "user") return "user";
  if (dest === "ir/cab" || dest === "ir/reverb") return dest;
  const m = /^drums\/(.+)$/.exec(dest);
  const kit = m && cleanName(m[1], 60);
  if (kit) return `drums/${kit}`;
  throw new Error("bad destination");
}

/** Store an uploaded file (never overwrites: "name 2.wav"…) → its path relative to the samples folder. */
function saveUpload(name, data, dest) {
  const dir = uploadDir(dest);
  const clean = cleanName(name) || "sample.wav";
  if (!AUDIO.test(clean)) throw new Error("not an audio file (wav, mp3, ogg, flac, aiff, m4a)");
  fs.mkdirSync(path.join(D.samples, dir), { recursive: true });
  const ext = path.extname(clean), base = clean.slice(0, -ext.length) || "sample";
  let file = clean;
  for (let n = 2; fs.existsSync(path.join(D.samples, dir, file)); n++) file = `${base} ${n}${ext}`;
  fs.writeFileSync(path.join(D.samples, dir, file), data);
  return `${dir}/${file}`;
}

function readBinary(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("file too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

// --- Records in a folder (songs, parts) ----------------------------------------

function readAll(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

function safeId(prefix) {
  return prefix + "_" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
}

/** Save a record; the same name (and kind) overwrites in place, so re-saving updates one file. */
function saveRecord(dir, prefix, rec) {
  const all = readAll(dir);
  const kind = (s) => s.kind || "patterns";
  const existing = all.find((s) => s.name === rec.name && kind(s) === kind(rec));
  const record = Object.assign({}, rec, {
    id: existing ? existing.id : safeId(prefix),
    savedAt: Date.now(),
  });
  fs.writeFileSync(path.join(dir, record.id + ".json"), JSON.stringify(record, null, 2));
  return record;
}

function removeRecord(dir, prefix, id) {
  // Only touch our own generated ids; never let a path escape the folder.
  if (!new RegExp(`^${prefix}_[a-z0-9]+$`, "i").test(id)) return;
  const file = path.join(dir, id + ".json");
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

// --- Presets (one JSON file) ---------------------------------------------------

function readPresets() {
  try { const list = JSON.parse(fs.readFileSync(D.presets, "utf8")); return Array.isArray(list) ? list : []; } catch { return []; }
}

function savePreset(pr) {
  if (!pr || typeof pr.id !== "string" || !/^user:[\w-]{1,60}$/.test(pr.id) || typeof pr.flat !== "object") throw new Error("bad preset");
  const list = readPresets().filter((x) => x.id !== pr.id);
  list.push({ id: pr.id, name: String(pr.name || "My sound").slice(0, 40), flat: pr.flat, savedAt: Date.now() });
  fs.writeFileSync(D.presets, JSON.stringify(list, null, 2));
  return pr;
}

// --- Autosave (one file per kind of project) -------------------------------------

const autosaveFile = (kind) => path.join(D.autosave, (kind === "lines" ? "lines" : "patterns") + ".json");

// --- Request helpers -------------------------------------------------

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 20e6) reject(new Error("payload too large")); // 20 MB guard
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404).end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      // The app is edited while it runs: never let the browser reuse an old copy of a
      // file, or it can end up mixing old and new scripts (e.g. an old app.js with a new player.js).
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
}

/** A path under `base` from a URL tail — or null if it would escape it. */
function inside(base, tail) {
  const p = path.normalize(path.join(base, tail));
  return p.startsWith(base + path.sep) || p === base ? p : null;
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(req.url.split("?")[0]);
  if (urlPath === "/") urlPath = "/index.html";
  // Samples live in the storage folder (which may be anywhere).
  if (urlPath.startsWith("/samples/")) {
    const file = inside(D.samples, urlPath.slice("/samples/".length));
    if (!file) return res.writeHead(403).end("Forbidden");
    return sendFile(res, file);
  }
  const filePath = inside(ROOT, urlPath);
  if (!filePath) return res.writeHead(403).end("Forbidden");   // block path traversal
  sendFile(res, filePath);
}

// --- Server ----------------------------------------------------------

/** GET list · POST save · DELETE /<id> for a folder of records. */
async function recordsApi(req, res, url, prefix, dir) {
  if (req.method === "GET" && url === prefix) return sendJson(res, 200, readAll(dir()));
  if (req.method === "POST" && url === prefix) return sendJson(res, 200, saveRecord(dir(), prefix === "/api/parts" ? "part" : "seq", JSON.parse(await readBody(req))));
  if (req.method === "DELETE" && url.startsWith(prefix + "/")) {
    removeRecord(dir(), prefix === "/api/parts" ? "part" : "seq", url.slice(prefix.length + 1));
    return sendJson(res, 200, { ok: true });
  }
  return sendJson(res, 404, { error: "unknown endpoint" });
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];
  try {
    // API: /api/samples (list) and /api/samples/upload?name=<file>&dest=<folder> (raw body)
    if (url.startsWith("/api/samples")) {
      if (req.method === "GET" && url === "/api/samples") return sendJson(res, 200, { files: listSamples() });
      if (req.method === "POST" && url === "/api/samples/upload") {
        const q = new URL(req.url, "http://x").searchParams;
        uploadDir(q.get("dest"));                       // refuse a bad destination before reading the body
        const data = await readBinary(req, MAX_UPLOAD);
        return sendJson(res, 200, { path: saveUpload(q.get("name"), data, q.get("dest")) });
      }
      return sendJson(res, 404, { error: "unknown endpoint" });
    }
    // API: songs, parts library
    if (url.startsWith("/api/sequences")) return await recordsApi(req, res, url, "/api/sequences", () => D.songs);
    if (url.startsWith("/api/parts")) return await recordsApi(req, res, url, "/api/parts", () => D.parts);
    // API: your own synth presets
    if (url === "/api/presets") {
      if (req.method === "GET") return sendJson(res, 200, readPresets());
      if (req.method === "POST") return sendJson(res, 200, savePreset(JSON.parse(await readBody(req))));
    }
    // API: autosave of the work in progress (?kind=patterns|lines)
    if (url === "/api/autosave") {
      const kind = new URL(req.url, "http://x").searchParams.get("kind");
      if (req.method === "GET") {
        const f = autosaveFile(kind);
        return sendJson(res, 200, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
      }
      if (req.method === "POST") {
        const body = JSON.parse(await readBody(req));
        fs.writeFileSync(autosaveFile(body.kind), JSON.stringify({ ...body, savedAt: Date.now() }));
        return sendJson(res, 200, { ok: true });
      }
      if (req.method === "DELETE") {
        const f = autosaveFile(kind);
        if (fs.existsSync(f)) fs.unlinkSync(f);
        return sendJson(res, 200, { ok: true });
      }
    }
    // API: where everything is stored
    if (url === "/api/settings") {
      if (req.method === "GET") return sendJson(res, 200, settings());
      if (req.method === "POST") {
        const body = JSON.parse(await readBody(req));
        return sendJson(res, 200, setStorage(body.folder, !!body.copy));
      }
    }
    if (url.startsWith("/api/")) return sendJson(res, 404, { error: "unknown endpoint" });
  } catch (e) {
    return sendJson(res, 400, { error: String(e.message || e) });
  }
  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log("\n  🥁 Sound Pad running");
  console.log("  → open http://localhost:" + PORT);
  console.log("  → everything you make is saved in " + D.base + (D.custom ? "" : " (the app folder — pick another in Saved Projects → Storage folder)"));
  console.log("  → drum kits, sampler sounds and impulse responses go in " + D.samples + " (see ROADMAP.md)\n");
});
