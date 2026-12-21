/* ------------------------------------------------------------------
 * Sound Pad — local server (zero dependencies)
 * Serves the app AND stores saved sequences as real files in ./storage.
 * Run with:  node server.js   (or double-click start.bat)
 * Then open: http://localhost:5188
 * ------------------------------------------------------------------ */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const STORAGE = path.join(ROOT, "storage");
const SAMPLES = path.join(ROOT, "samples");
const PORT = process.env.PORT || 5188;
const AUDIO = /\.(wav|mp3|ogg|flac|aiff?|m4a)$/i;
const MAX_UPLOAD = 60 * 1024 * 1024;     // 60 MB per sample file

fs.mkdirSync(STORAGE, { recursive: true });
["drums", "instruments", "user", "ir/cab", "ir/reverb"].forEach((d) => fs.mkdirSync(path.join(SAMPLES, d), { recursive: true }));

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

/** Every audio file under ./samples, as paths relative to it ("drums/Kit/kick.wav"). */
function listSamples(dir = SAMPLES, rel = "") {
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

/** Store an uploaded file (never overwrites: "name 2.wav"…) → its path relative to ./samples. */
function saveUpload(name, data, dest) {
  const dir = uploadDir(dest);
  const clean = cleanName(name) || "sample.wav";
  if (!AUDIO.test(clean)) throw new Error("not an audio file (wav, mp3, ogg, flac, aiff, m4a)");
  fs.mkdirSync(path.join(SAMPLES, dir), { recursive: true });
  const ext = path.extname(clean), base = clean.slice(0, -ext.length) || "sample";
  let file = clean;
  for (let n = 2; fs.existsSync(path.join(SAMPLES, dir, file)); n++) file = `${base} ${n}${ext}`;
  fs.writeFileSync(path.join(SAMPLES, dir, file), data);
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

// --- Storage helpers -------------------------------------------------

function readAll() {
  return fs
    .readdirSync(STORAGE)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(STORAGE, f), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

function safeId() {
  return "seq_" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
}

function saveSequence(seq) {
  const all = readAll();
  // Same name (and same kind: Patterns / Lines) overwrites in place, so re-saving updates one file.
  const kind = (s) => s.kind || "patterns";
  const existing = all.find((s) => s.name === seq.name && kind(s) === kind(seq));
  const record = Object.assign({}, seq, {
    id: existing ? existing.id : safeId(),
    savedAt: Date.now(),
  });
  fs.writeFileSync(path.join(STORAGE, record.id + ".json"), JSON.stringify(record, null, 2));
  return record;
}

function removeSequence(id) {
  // Only touch our own generated ids; never let a path escape ./storage.
  if (!/^seq_[a-z0-9]+$/i.test(id)) return;
  const file = path.join(STORAGE, id + ".json");
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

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
      if (body.length > 5e6) reject(new Error("payload too large")); // 5 MB guard
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(req.url.split("?")[0]);
  if (urlPath === "/") urlPath = "/index.html";

  const filePath = path.normalize(path.join(ROOT, urlPath));
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== ROOT) { // block path traversal
    res.writeHead(403).end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404).end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      // The app is edited while it runs: never let the browser reuse an old copy of a
      // file, or it can end up mixing old and new scripts (e.g. an old app.js with a new player.js).
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
}

// --- Server ----------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];

  // API: /api/samples (list) and /api/samples/upload?name=<file> (raw body)
  if (url.startsWith("/api/samples")) {
    try {
      if (req.method === "GET" && url === "/api/samples") {
        return sendJson(res, 200, { files: listSamples() });
      }
      if (req.method === "POST" && url === "/api/samples/upload") {
        const q = new URL(req.url, "http://x").searchParams;
        uploadDir(q.get("dest"));                       // refuse a bad destination before reading the body
        const data = await readBinary(req, MAX_UPLOAD);
        return sendJson(res, 200, { path: saveUpload(q.get("name"), data, q.get("dest")) });
      }
      return sendJson(res, 404, { error: "unknown endpoint" });
    } catch (e) {
      return sendJson(res, 400, { error: String(e.message || e) });
    }
  }

  // API: /api/sequences  and  /api/sequences/<id>
  if (url.startsWith("/api/sequences")) {
    try {
      if (req.method === "GET" && url === "/api/sequences") {
        return sendJson(res, 200, readAll());
      }
      if (req.method === "POST" && url === "/api/sequences") {
        const body = await readBody(req);
        const record = saveSequence(JSON.parse(body));
        return sendJson(res, 200, record);
      }
      if (req.method === "DELETE" && url.startsWith("/api/sequences/")) {
        removeSequence(url.slice("/api/sequences/".length));
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: "unknown endpoint" });
    } catch (e) {
      return sendJson(res, 500, { error: String(e.message || e) });
    }
  }

  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log("\n  🥁 Sound Pad running");
  console.log("  → open http://localhost:" + PORT);
  console.log("  → sequences are saved as files in ./storage");
  console.log("  → drum kits, sampler sounds and impulse responses go in ./samples (see ROADMAP.md)\n");
});
