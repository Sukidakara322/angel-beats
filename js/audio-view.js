/* ------------------------------------------------------------------
 * Sound Pad — Audio track editor (the track tab of an audio track,
 * Patterns mode). Recording / import tools and the list of clips; the
 * clips themselves are dragged on the Song timeline.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.AudioView = class AudioView {
  constructor({ engine, player, root, project, track, instrument }) {
    this.engine = engine;
    this.player = player;
    this.root = root;
    this.project = project;
    this.track = track;
    this.instrument = instrument;
    this.recordArmed = false;
  }

  build() {
    this.root.innerHTML = `
      <section class="audio-view">
        <div class="song-head">
          <h2>Audio</h2>
          <span class="song-sel">recordings and imported audio — drag clips on the ♫ Song timeline</span>
          <div class="song-tools">
            <button class="tbtn small" data-a="arm">● Arm</button>
            <button class="tbtn small" data-a="import">Import audio…</button>
            <button class="tbtn small" data-a="monitor" title="Hear your input through this track while armed (use headphones)">🎧 Monitor</button>
            <button class="tbtn small" data-a="settings" title="Recording latency compensation">⚙ Latency</button>
          </div>
        </div>
        <p class="song-hint">To record: Arm, switch on ● REC, open the ♫ Song tab (or the Mixer) and press ▶ — the take lands where playback started.
          Clips play through this track's mixer channel (EQ, compressor, buses, automation…).</p>
        <table class="audio-clips"><thead><tr><th>Clip</th><th>Starts at</th><th>Length</th><th>Volume</th><th></th></tr></thead><tbody></tbody></table>
      </section>`;
    const on = (a, fn) => this.root.querySelector(`[data-a="${a}"]`).addEventListener("click", fn);
    on("arm", async () => { if (SoundPad.audioRec) { await SoundPad.audioRec.toggleArm(this.track.id); this.refresh(); } });
    on("import", () => this._import());
    on("monitor", () => { if (SoundPad.audioRec) { SoundPad.audioRec.toggleMonitor(); this.refresh(); } });
    on("settings", () => SoundPad.audioRec && SoundPad.audioRec.settings());
    this.refresh();
  }

  refresh() {
    const rec = SoundPad.audioRec;
    this.root.querySelector('[data-a="arm"]').classList.toggle("on", !!rec && rec.armedId === this.track.id);
    this.root.querySelector('[data-a="monitor"]').classList.toggle("on", !!rec && rec.monitoring);
    const body = this.root.querySelector("tbody");
    body.innerHTML = "";
    const clips = (this.track.audio || []).slice().sort((a, b) => a.start - b.start);
    if (!clips.length) {
      body.innerHTML = `<tr><td colspan="5" class="audio-empty">No clips yet — record or import one.</td></tr>`;
      return;
    }
    clips.forEach((c) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td></td><td><input class="loop-in" spellcheck="false" title="bar, bar.beat or bar.beat.step"></td>
        <td></td><td><input class="loop-in" spellcheck="false" title="dB"> dB</td><td><button class="ms del" title="Delete clip">×</button></td>`;
      tr.children[0].textContent = SoundPad.Samples.label(c.path);
      const pos = tr.children[1].querySelector("input");
      pos.value = SoundPad.Lines.fmtPos(c.start);
      pos.addEventListener("change", () => {
        const s = SoundPad.Lines.parsePos(pos.value);
        if (s !== null) c.start = s;
        this.refresh();
      });
      tr.children[2].textContent = `${c.dur.toFixed(2)} s`;
      const vol = tr.children[3].querySelector("input");
      vol.value = (20 * Math.log10(c.gain || 1)).toFixed(1);
      vol.addEventListener("change", () => {
        const db = parseFloat(vol.value);
        if (Number.isFinite(db)) c.gain = Math.min(4, Math.pow(10, Math.max(-60, Math.min(12, db)) / 20));
        this.refresh();
      });
      tr.children[4].querySelector("button").addEventListener("click", () => {
        this.track.audio = this.track.audio.filter((x) => x !== c);
        this.refresh();
      });
      body.appendChild(tr);
    });
  }

  _import() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a";
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const [path] = await SoundPad.Samples.upload(file, "user");
        const buf = await SoundPad.Samples.load(path);
        const loop = this.project.timeline.loop;
        this.track.audio = this.track.audio || [];
        this.track.audio.push({ id: SoundPad.Project.uid("aud"), path, start: loop ? loop.start : 0, offset: 0, dur: buf.duration, gain: 1 });
        this.refresh();
        if (SoundPad.app && SoundPad.app.checkpoint) SoundPad.app.checkpoint();
      } catch (err) {
        alert(`Import failed: ${err.message || err}`);
      }
    });
    input.click();
  }

  handleKey() { return false; }
  playLive() {}
  highlightColumn() {}
  clearPlayhead() {}
  clear() {
    if (!(this.track.audio || []).length || !confirm("Remove every clip of this audio track? (The files stay in samples/user.)")) return;
    this.track.audio = [];
    this.refresh();
  }
  destroy() { this.root.innerHTML = ""; }
};
