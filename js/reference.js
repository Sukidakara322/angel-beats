/* ------------------------------------------------------------------
 * Sound Pad — Reference track (A/B)
 * Load a finished song you like; while playing, switch between your mix (A)
 * and the reference (B) instantly — both run in sync from the same song
 * position. "Match loudness" turns the reference to your mix's loudness, so
 * you compare tone and balance, not volume (louder always sounds better).
 * Only what you hear: the reference never goes into the mix or the export.
 * The file is kept in samples/user; its path is remembered in the browser.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Reference = {
  path: null,
  buf: null,
  lufs: null,
  active: false,          // B = hearing the reference
  match: true,
  src: null,
  engine: null,

  async restore() {
    let saved = null;
    try { saved = localStorage.getItem("soundpad.reference"); } catch { /* blocked */ }
    if (saved && SoundPad.Samples.files.includes(saved)) await this.load(saved).catch(() => {});
  },

  async load(path) {
    const buf = await SoundPad.Samples.load(path);
    this.path = path;
    this.buf = buf;
    this.lufs = SoundPad.Loudness.integrated(buf).lufs;
    try { localStorage.setItem("soundpad.reference", path); } catch { /* blocked */ }
  },

  async choose(file) {
    const [path] = await SoundPad.Samples.upload(file, "user");
    if (!path) throw new Error("not an audio file");
    await this.load(path);
  },

  get name() { return this.path ? SoundPad.Samples.label(this.path) : ""; },

  /** The gain that brings the reference to the mix's loudness (or −14 LUFS before the mix is measured). */
  matchGain() {
    if (!this.match || !Number.isFinite(this.lufs)) return 1;
    const meter = this.engine && this.engine.loudness ? this.engine.loudness.read() : null;
    const target = meter && Number.isFinite(meter.integrated) ? meter.integrated : -14;
    return Math.pow(10, Math.max(-24, Math.min(24, target - this.lufs)) / 20);
  },

  /** Playback started at `offsetSec` into the song: the reference starts there too (looping). */
  start(engine, offsetSec = 0) {
    this.stop();
    this.engine = engine;
    if (!this.buf || !engine.abRef) return;
    const src = engine.ctx.createBufferSource();
    src.buffer = this.buf;
    src.loop = true;
    src.connect(engine.abRef);
    src.start(engine.startTime || engine.ctx.currentTime, offsetSec % this.buf.duration);
    this.src = src;
    this._apply();
  },

  stop() {
    if (this.src) { try { this.src.stop(); } catch { /* stopped */ } this.src.disconnect(); }
    this.src = null;
  },

  setActive(b) {
    this.active = !!b && !!this.buf;
    this._apply();
  },

  _apply() {
    const e = this.engine;
    if (!e || !e.abMix) return;
    const t = e.ctx.currentTime;
    e.abMix.gain.setTargetAtTime(this.active ? 0 : 1, t, 0.008);
    e.abRef.gain.setTargetAtTime(this.active ? this.matchGain() : 0, t, 0.008);
  },
};
