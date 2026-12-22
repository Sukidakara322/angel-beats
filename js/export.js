/* ------------------------------------------------------------------
 * Sound Pad — WAV export
 * Renders the whole song (bar 1 → song end, ignoring the loop region)
 * offline, faster than real time, through exactly the same parts as live
 * playback: Player → instruments → Channels (EQ, comp, chorus, sidechain,
 * sends) → Reverb / Delay buses → master fader → limiter.
 * A Lines project renders every line from bar 1 to its last note's bar.
 * Mute / solo are respected (you export what you hear). The transport's
 * Volume slider is a monitor knob and is NOT part of the export.
 *
 *   const { blob, seconds, peak, truePeak, lufs } = await SoundPad.Export.wav(project, { bits: 16 | 24 })
 *   const stems = await SoundPad.Export.stems(project)   // [{ name, blob }], one per track
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Export = {
  SAMPLE_RATE: 44100,
  LEAD_IN: 0.02,      // s of silence before bar 1
  MAX_TAIL: 6,        // s rendered after the song end for reverb / delay tails (trimmed when silent)

  /**
   * Render the song → { buffer: AudioBuffer, songEnd: seconds where the last bar ends }.
   *   only: a track id → render just that track (a stem; the other tracks are muted)
   *   stem: true → no master glue / loudness push (the limiter still guards against overs)
   */
  async render(project, { sampleRate = this.SAMPLE_RATE, only = null, stem = false } = {}) {
    const P = SoundPad.Project, L = SoundPad.Lines;
    SoundPad.Meter.apply(project);      // bar length (time signature)
    const lines = L.isLines(project);   // a Lines project: every line from bar 1
    const last = lines ? L.end(project) : P.songEnd(project);
    if (!last) throw new Error(lines ? "Nothing to export — write some notes first." : "The song is empty — place some parts on the timeline first.");
    const end = P._ceilBar(last);
    const mix = { ...P.MIX_DEFAULTS, ...project.mix, ...(stem ? { glue: 0, loudness: 0 } : {}) };
    const src = only
      ? { ...project, tracks: project.tracks.map((t) => ({ ...t, mute: t.id !== only, solo: false })) }
      : project;

    // Samples the song uses must be decoded before the graph is built.
    if (mix.reverbIr) await SoundPad.Samples.load(mix.reverbIr, sampleRate).catch(() => {});

    const engine = new SoundPad.Engine();
    engine.setBpm(project.bpm);
    const songEnd = this.LEAD_IN + SoundPad.Tempo.timeBetween(project, 0, end);    // tempo changes included
    const ctx = new OfflineAudioContext(2, Math.ceil((songEnd + this.MAX_TAIL) * sampleRate), sampleRate);
    await engine.initOffline(ctx, mix);

    // Group buses first: the track channels route into them.
    const groups = (project.buses || []).map((bus) => {
      const channel = new SoundPad.Channel(engine, bus);
      engine.groups.set(bus.id, channel);
      return { track: bus, channel };
    });
    const tracks = src.tracks.map((track) => {
      const channel = new SoundPad.Channel(engine, track);
      const instrument = SoundPad.makeInstrument(engine, channel, track);
      return { track, channel, instrument };
    });
    await Promise.all(tracks.map((t) => (t.instrument.ready ? t.instrument.ready() : null)));
    const player = new SoundPad.Player(engine);
    player.range = { start: 0, end };
    player.duckFromMuted = !!only;        // a stem keeps the ducking its (muted) sidechain source causes
    player.setProject(src, tracks, groups);
    player.setMode(lines ? "lines" : "song");
    let t = this.LEAD_IN;
    for (let s = 0; s < end; s++) {
      player.onStep(s, t);
      t += engine.stepDuration(s);
    }

    const buffer = await ctx.startRendering();
    return { buffer, songEnd };
  },

  /** Where the sound really ends: after the last bar, once the tails fall below −70 dB. */
  _endFrame(buffer, songEnd) {
    const min = Math.floor(songEnd * buffer.sampleRate);
    const chans = [...Array(buffer.numberOfChannels)].map((_, c) => buffer.getChannelData(c));
    for (let i = buffer.length - 1; i > min; i--) {
      if (chans.some((d) => Math.abs(d[i]) > 3e-4)) return Math.min(buffer.length, i + Math.round(buffer.sampleRate * 0.1));
    }
    return Math.min(buffer.length, min);
  },

  /**
   * Stereo PCM WAV of the first `frames` frames (short fade-out at the end).
   * bits = 16 (with TPDF dither, the standard for CD / streaming) or 24 (for
   * mastering / further mixing).
   */
  toWav(buffer, frames = buffer.length, bits = 16) {
    const ch = buffer.numberOfChannels, sr = buffer.sampleRate, B = bits === 24 ? 3 : 2;
    const data = [...Array(ch)].map((_, c) => buffer.getChannelData(c));
    const bytes = frames * ch * B;
    const view = new DataView(new ArrayBuffer(44 + bytes));
    const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); view.setUint32(4, 36 + bytes, true); str(8, "WAVE");
    str(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, ch, true);
    view.setUint32(24, sr, true); view.setUint32(28, sr * ch * B, true); view.setUint16(32, ch * B, true); view.setUint16(34, bits === 24 ? 24 : 16, true);
    str(36, "data"); view.setUint32(40, bytes, true);
    const fade = Math.min(frames, Math.round(sr * 0.05));
    const max = bits === 24 ? 8388607 : 32767;
    const lsb = 1 / max;
    let o = 44;
    for (let i = 0; i < frames; i++) {
      const g = i >= frames - fade ? (frames - i) / fade : 1;
      for (let c = 0; c < ch; c++) {
        let s = data[c][i] * g;
        if (B === 2) s += (Math.random() - Math.random()) * lsb;     // TPDF dither (±1 LSB)
        const v = Math.round(Math.max(-1, Math.min(1, s)) * max);
        if (B === 2) view.setInt16(o, v, true);
        else { view.setUint8(o, v & 0xff); view.setUint8(o + 1, (v >> 8) & 0xff); view.setUint8(o + 2, (v >> 16) & 0xff); }
        o += B;
      }
    }
    return new Blob([view], { type: "audio/wav" });
  },

  _peak(buffer, frames) {
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(d[i]));
    }
    return peak;
  },

  /** Render + encode the whole mix. → { blob, seconds, peak, truePeak (linear), lufs } */
  async wav(project, { bits = 16 } = {}) {
    const { buffer, songEnd } = await this.render(project);
    const frames = this._endFrame(buffer, songEnd);
    const lufs = SoundPad.Loudness.integrated(buffer, frames).lufs;
    const truePeak = SoundPad.Loudness.truePeak(buffer, frames);
    return { blob: this.toWav(buffer, frames, bits), seconds: frames / buffer.sampleRate, peak: this._peak(buffer, frames), truePeak, lufs };
  },

  /**
   * One WAV per track (that plays anything), all the same length so they line up
   * from 0:00 in any DAW. Effects and sends are included, the master glue /
   * loudness are not. → [{ name, blob }]. `onProgress(i, n, name)` per stem.
   */
  async stems(project, { bits = 24, onProgress = null } = {}) {
    const P = SoundPad.Project, L = SoundPad.Lines;
    const lines = L.isLines(project);
    const used = project.tracks.filter((t) => !t.mute && ((t.audio || []).length || (lines ? t.notes.length : P.clipsOf(project, t.id).length)));
    const out = [];
    for (let i = 0; i < used.length; i++) {
      const t = used[i];
      if (onProgress) onProgress(i, used.length, t.name);
      const { buffer } = await this.render(project, { only: t.id, stem: true });
      out.push({ name: t.name, blob: this.toWav(buffer, buffer.length, bits) });
    }
    return out;
  },

  /** The MP3 encoder (LAME, js/vendor/lame.min.js — LGPL) is loaded the first time it's needed. */
  _loadLame() {
    if (window.lamejs) return Promise.resolve();
    if (!this._lame) {
      this._lame = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "js/vendor/lame.min.js";
        s.onload = () => (window.lamejs ? resolve() : reject(new Error("MP3 encoder didn't load")));
        s.onerror = () => { this._lame = null; reject(new Error("MP3 encoder missing (js/vendor/lame.min.js)")); };
        document.head.appendChild(s);
      });
    }
    return this._lame;
  },

  /** Stereo MP3 of the first `frames` frames at `kbps` (constant bit rate). */
  async toMp3(buffer, frames = buffer.length, kbps = 320) {
    await this._loadLame();
    const sr = buffer.sampleRate;
    const enc = new window.lamejs.Mp3Encoder(2, sr, kbps);
    const L = buffer.getChannelData(0), R = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0);
    const block = 1152, out = [];
    const toI16 = (src, a, b) => {
      const d = new Int16Array(b - a);
      for (let i = a; i < b; i++) {
        const s = Math.max(-1, Math.min(1, src[i] + (Math.random() - Math.random()) / 32767));   // TPDF dither
        d[i - a] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return d;
    };
    for (let i = 0, n = 0; i < frames; i += block, n++) {
      const e = Math.min(frames, i + block);
      const chunk = enc.encodeBuffer(toI16(L, i, e), toI16(R, i, e));
      if (chunk.length) out.push(chunk);
      if (n % 400 === 399) await new Promise((r) => setTimeout(r, 0));    // keep the page responsive
    }
    const end = enc.flush();
    if (end.length) out.push(end);
    return new Blob(out, { type: "audio/mpeg" });
  },

  /** Render + encode the whole mix as MP3. → { blob, seconds, peak, truePeak, lufs } */
  async mp3(project, { kbps = 320 } = {}) {
    const { buffer, songEnd } = await this.render(project);
    const frames = this._endFrame(buffer, songEnd);
    const lufs = SoundPad.Loudness.integrated(buffer, frames).lufs;
    const truePeak = SoundPad.Loudness.truePeak(buffer, frames);
    return { blob: await this.toMp3(buffer, frames, kbps), seconds: frames / buffer.sampleRate, peak: this._peak(buffer, frames), truePeak, lufs };
  },

  /** Save a blob as a file (browser download). */
  download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  },
};
