/* ------------------------------------------------------------------
 * Sound Pad — Audio tracks (vocals, recorded guitar, any audio file)
 *
 * A track of type "audio" holds clips instead of notes:
 *   track.audio = [{ id, path, start, offset, dur, gain }]
 *     path   = the file in ./samples (imported, or a recording in samples/user)
 *     start  = song position in steps (fractions allowed)
 *     offset = seconds skipped at the file's start (trimmed front)
 *     dur    = seconds played
 *     gain   = clip volume (linear)
 * Clip times are in seconds, so a recording stays in sync with itself when
 * the tempo changes (it just starts at the same bar).
 *
 * The Player starts the clips (js/player.js → _playAudio); this instrument
 * plays them into the track's Channel, so EQ, compressor, buses, sends and
 * automation work on audio like on any other track.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.AudioTrack = class AudioTrack {
  constructor(engine, channel, presetId, overrides, track) {
    this.engine = engine;
    this.channel = channel || null;
    this.track = track || null;
    this.sources = new Set();
  }

  get ctx() { return this.engine.ctx; }
  get out() { return this.channel ? this.channel.input : this.engine.master; }

  setPreset() {}
  setParams() {}
  trigger() {}                 // no notes: the keyboard doesn't play an audio track

  /** Every clip's file decoded (the WAV export waits for this). */
  async ready() {
    const paths = [...new Set(((this.track && this.track.audio) || []).map((c) => c.path))];
    await SoundPad.Samples.loadAll(paths);
  }

  /**
   * Play `clip` at audio time `when`, starting `into` seconds into the clip,
   * for at most `maxDur` seconds (the end of the playback range).
   */
  play(clip, when, into, maxDur) {
    const buf = SoundPad.Samples.get(clip.path);
    if (!buf) return;
    const dur = Math.min(clip.dur - into, maxDur, buf.duration - clip.offset - into);
    if (dur <= 0.005) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    const gain = clip.gain ?? 1, fade = Math.min(0.005, dur / 4);
    // Tiny fades at both ends: a clip cut anywhere never clicks.
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + fade);
    g.gain.setValueAtTime(gain, when + dur - fade);
    g.gain.linearRampToValueAtTime(0, when + dur);
    src.connect(g).connect(this.out);
    src.start(when, clip.offset + into, dur + 0.01);
    const voice = { src, g };
    this.sources.add(voice);
    src.onended = () => this.sources.delete(voice);
  }

  /** Transport stopped: everything still sounding fades out fast. */
  stopAll() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.sources.forEach(({ src, g }) => {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0, now, 0.01);
        src.stop(now + 0.06);
      } catch { /* already stopped */ }
    });
    this.sources.clear();
  }
};

/** Min / max peaks of a decoded file (for waveform drawing), cached per path + resolution. */
SoundPad.AudioPeaks = {
  _cache: new Map(),
  /** → { min: Float32Array, max: Float32Array, perSec } or null (not decoded yet; starts loading). */
  get(path, perSec = 200) {
    const key = `${path}|${perSec}`;
    if (this._cache.has(key)) return this._cache.get(key);
    const buf = SoundPad.Samples.get(path);
    if (!buf) return null;
    const hop = Math.max(1, Math.round(buf.sampleRate / perSec));
    const n = Math.ceil(buf.length / hop);
    const min = new Float32Array(n), max = new Float32Array(n);
    const chans = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
    for (let i = 0; i < n; i++) {
      let lo = 0, hi = 0;
      for (let j = i * hop, e = Math.min(buf.length, j + hop); j < e; j++) {
        for (const d of chans) { const v = d[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      min[i] = lo; max[i] = hi;
    }
    const peaks = { min, max, perSec: buf.sampleRate / hop };
    this._cache.set(key, peaks);
    return peaks;
  },

  /**
   * Draw a clip's waveform into a box. `xOfSec(s)` maps clip seconds (0 = clip
   * start) to x. Returns false if the file isn't decoded yet.
   */
  draw(g, clip, x0, x1, y, h, xOfSec, color) {
    const pk = this.get(clip.path);
    if (!pk) return false;
    const mid = y + h / 2, amp = (h / 2) * 0.92 * Math.min(2, clip.gain ?? 1);
    g.fillStyle = color;
    const a = Math.max(x0, Math.floor(Math.min(x1, xOfSec(0))));
    const b = Math.min(x1, Math.ceil(xOfSec(clip.dur)));
    const pxPerSec = xOfSec(1) - xOfSec(0);
    for (let x = a; x < b; x++) {
      const s0 = (x - xOfSec(0)) / pxPerSec, s1 = s0 + 1 / pxPerSec;
      const i0 = Math.floor((clip.offset + s0) * pk.perSec), i1 = Math.max(i0 + 1, Math.ceil((clip.offset + s1) * pk.perSec));
      let lo = 0, hi = 0;
      for (let i = Math.max(0, i0); i < Math.min(pk.min.length, i1); i++) { if (pk.min[i] < lo) lo = pk.min[i]; if (pk.max[i] > hi) hi = pk.max[i]; }
      const top = mid - hi * amp, bot = mid - lo * amp;
      g.fillRect(x, top, 1, Math.max(1, bot - top));
    }
    return true;
  },
};

SoundPad.Instruments.register("audio", {
  label: "Audio",
  editor: "AudioView",
  presets: [{ id: "audio", name: "Audio track (record / import)", category: "Audio" }],
  defaultPreset: "audio",
  menuRank: 0,
  create: (engine, channel, preset, overrides, track) => new SoundPad.AudioTrack(engine, channel, preset, overrides, track),
});
