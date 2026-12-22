/* ------------------------------------------------------------------
 * Sound Pad — Mixer view
 * One strip per track (+ the shared Reverb and Delay returns, + Master):
 * level meter, fader (dB), pan, mute / solo, and badges for the effects
 * in use. Click a strip to edit its effects below (EQ, compressor,
 * chorus, sends, sidechain — or the bus settings for Reverb / Delay).
 *
 *   double-click a fader → 0 dB · double-click a pan → centre
 *
 * Playback in the Mixer tab is the whole song (like the Song tab).
 * The view only edits the project; Channel.update() / engine.setMix()
 * push the change into the audio graph immediately.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

/** The track-effects panel's controls (the sidechain list depends on the other tracks). */
SoundPad.trackFxSchema = (project, track) => [
  { group: "EQ", id: "lowCut", label: "Low cut", type: "range", min: 20, max: 1000, step: 1, unit: "Hz", scale: "log" },
  { group: "EQ", id: "eqLow", label: "Low shelf", type: "range", min: -15, max: 15, step: 0.5, unit: "dB" },
  { group: "EQ", id: "eqLowFreq", label: "Low freq", type: "range", min: 40, max: 600, step: 1, unit: "Hz", scale: "log" },
  { group: "EQ", id: "eqHigh", label: "High shelf", type: "range", min: -15, max: 15, step: 0.5, unit: "dB" },
  { group: "EQ", id: "eqHighFreq", label: "High freq", type: "range", min: 1500, max: 16000, step: 10, unit: "Hz", scale: "log" },
  { group: "EQ", id: "highCut", label: "High cut", type: "range", min: 1000, max: 20000, step: 10, unit: "Hz", scale: "log" },
  { group: "EQ bands", id: "eqMid", label: "Band 1", type: "range", min: -15, max: 15, step: 0.5, unit: "dB" },
  { group: "EQ bands", id: "eqMidFreq", label: "Freq 1", type: "range", min: 40, max: 16000, step: 1, unit: "Hz", scale: "log" },
  { group: "EQ bands", id: "eqMidQ", label: "Q 1", type: "range", min: 0.2, max: 12, step: 0.1, unit: "" },
  { group: "EQ bands", id: "eqMid2", label: "Band 2", type: "range", min: -15, max: 15, step: 0.5, unit: "dB" },
  { group: "EQ bands", id: "eqMid2Freq", label: "Freq 2", type: "range", min: 40, max: 16000, step: 1, unit: "Hz", scale: "log" },
  { group: "EQ bands", id: "eqMid2Q", label: "Q 2", type: "range", min: 0.2, max: 12, step: 0.1, unit: "" },
  { group: "Compressor", id: "compThresh", label: "Threshold (0 = off)", type: "range", min: -50, max: 0, step: 0.5, unit: "dB" },
  { group: "Compressor", id: "compRatio", label: "Ratio", type: "range", min: 1, max: 20, step: 0.1, unit: "ratio" },
  { group: "Compressor", id: "compAttack", label: "Attack", type: "range", min: 0.1, max: 200, step: 0.1, unit: "ms", scale: "log" },
  { group: "Compressor", id: "compRelease", label: "Release", type: "range", min: 10, max: 1000, step: 1, unit: "ms", scale: "log" },
  { group: "Compressor", id: "compMakeup", label: "Make-up", type: "range", min: 0, max: 24, step: 0.5, unit: "dB" },
  { group: "Dynamics & width", id: "gate", label: "Gate (−80 = off)", type: "range", min: -80, max: -10, step: 1, unit: "dB" },
  { group: "Dynamics & width", id: "tAttack", label: "Transient attack", type: "range", min: -1, max: 1, step: 0.05, unit: "%" },
  { group: "Dynamics & width", id: "tSustain", label: "Transient sustain", type: "range", min: -1, max: 1, step: 0.05, unit: "%" },
  { group: "Dynamics & width", id: "drive", label: "Drive", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Dynamics & width", id: "deEss", label: "De-esser", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Dynamics & width", id: "deEssFreq", label: "De-ess freq", type: "range", min: 3000, max: 11000, step: 50, unit: "Hz", scale: "log" },
  { group: "Dynamics & width", id: "width", label: "Stereo width", type: "range", min: 0, max: 2, step: 0.01, unit: "%" },
  { group: "Dynamics & width", id: "chorus", label: "Chorus", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Sends", id: "reverb", label: "Reverb", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Sends", id: "delay", label: "Delay", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Sidechain", id: "duckSource", label: "Duck by", type: "dropdown",
    options: [["", "Off"], ...project.tracks.filter((t) => t.id !== track.id)
      .map((t) => [t.id, t.type === "drums" ? `${t.name} (kick)` : t.name])] },
  { group: "Sidechain", id: "duck", label: "Amount", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
  { group: "Sidechain", id: "duckRelease", label: "Release", type: "range", min: 40, max: 600, step: 10, unit: "ms" },
  ...(SoundPad.Instruments.get(track.type).doubleable
    ? [{ group: "Performance", id: "double", label: "Double-track", type: "range", min: 0, max: 1, step: 0.01, unit: "%" }]
    : []),
  { group: "Performance", id: "humTime", label: "Humanize time", type: "range", min: 0, max: 30, step: 1, unit: "ms" },
  { group: "Performance", id: "humVel", label: "Humanize velocity", type: "range", min: 0, max: 0.5, step: 0.01, unit: "%" },
  { group: "Output", id: "bus", label: "Send to", type: "dropdown",
    options: [["", "Master"], ...SoundPad.Project.buses(project).map((b) => [b.id, `Bus: ${b.name}`])] },
];

/** Tab pages + the EQ curve and the compressor's live gain reduction (a channel's nodes, if built). */
SoundPad.fxTabs = (schema, channel) => {
  const TABS = { EQ: "EQ", "EQ bands": "EQ", Compressor: "Dynamics", "Dynamics & width": "Dynamics" };
  const out = schema.map((x) => ({ ...x, tab: TABS[x.group] || "Sends & routing" }));
  out.unshift({ group: "EQ", tab: "EQ", type: "graph", kind: "eq", id: "g.eq", tall: true });
  const ci = out.findIndex((x) => x.group === "Compressor");
  if (ci >= 0 && channel) out.splice(ci, 0, { group: "Compressor", tab: "Dynamics", type: "meter", id: "g.gr", label: "Reducing", max: 24, hot: 10,
    read: () => (channel.n && channel.n.comp ? channel.n.comp.reduction : 0) });
  return out;
};

/** A group bus's effects: the track chain without sidechain / performance / output. */
SoundPad.busFxSchema = (project, bus) =>
  SoundPad.trackFxSchema(project, { ...bus, type: "drums" })
    .filter((s) => ["EQ", "EQ bands", "Compressor", "Dynamics & width", "Sends"].includes(s.group));

SoundPad.MixerView = class MixerView {
  /**
   * @param {object} o
   * @param {HTMLElement} o.root
   * @param {object} o.project
   * @param {Array} o.tracks     [{ track, channel }] in order
   * @param {object} o.engine
   * @param {function} o.onChange  mute / solo changed (other views refresh)
   */
  constructor({ root, project, tracks, groups = [], engine, onChange, onRebuild, detailHost = null, onSelect = null }) {
    this.detailHost = detailHost;  // where the effects of the picked strip go (the app's dock), else under the strips
    this.onSelect = onSelect;      // a strip was clicked (the app focuses it and shows its effects)
    this.root = root;
    this.project = project;
    this.tracks = tracks;
    this.groups = groups;          // [{ track: bus, channel }]
    this.engine = engine;
    this.onChange = onChange || (() => {});
    this.onRebuild = onRebuild || (() => {});   // buses added / deleted → the app rebuilds the channels
    this.selected = tracks[0] ? tracks[0].track.id : "master";
    this.strips = [];      // { key, el, meter canvas, level fn, disp, hold, holdT, refresh() }
    this._raf = null;
  }

  get P() { return SoundPad.Project; }
  get M() { return SoundPad.Mix; }

  build() {
    this.root.innerHTML = `
      <section class="mixer">
        <div class="song-head">
          <h2>Mixer</h2>
          <span class="song-sel">plays the whole song</span>
          <div class="song-tools">
            <button class="tbtn small" data-act="addBus" title="A group bus: send several tracks (e.g. all guitars) to one fader + effect chain">+ Bus</button>
          </div>
        </div>
        <p class="song-hint">Click a strip to edit its effects (in the panel below: Effects) · double-click a fader to reset it to 0 dB, a pan to centre ·
          Reverb and Delay are shared: send any track to them with its Reverb / Delay knobs · Master = the level of the whole mix (and of the WAV export)</p>
        <div class="mx-strips" data-role="strips"></div>
        ${this.detailHost ? "" : '<section class="mx-detail" data-role="detail"></section>'}
      </section>`;
    this.stripsEl = this.root.querySelector('[data-role="strips"]');
    this.detailEl = this.detailHost || this.root.querySelector('[data-role="detail"]');
    const addBus = this.root.querySelector('[data-act="addBus"]');
    addBus.disabled = this.P.buses(this.project).length >= this.P.MAX_BUSES;
    addBus.addEventListener("click", async () => {
      const name = await SoundPad.UI.prompt("New group bus", "Guitars", { label: "Name it (Drums, Guitars, Vocals…). Then send tracks to it: a track's Effects → Sends & routing → Send to.", ok: "Add bus" });
      if (name === null) return;
      const bus = this.P.addBus(this.project, name.trim() || "Bus");
      if (!bus) return;
      SoundPad.MixerView.selected = bus.id;
      this.onRebuild();
    });
  }

  // --- Strips --------------------------------------------------------

  /** Rebuild everything from the project (call when the tab is shown). */
  render() {
    if (!this.stripsEl) return;
    // A rebuild (bus added / deleted) keeps the strip that was picked.
    if (SoundPad.MixerView.selected) { this.selected = SoundPad.MixerView.selected; SoundPad.MixerView.selected = null; }
    if (this.selected !== "reverb" && this.selected !== "delay" && this.selected !== "master" &&
        !this.P.track(this.project, this.selected) && !this.P.bus(this.project, this.selected)) {
      this.selected = this.tracks[0] ? this.tracks[0].track.id : "master";
    }
    this.stripsEl.innerHTML = "";
    this.strips = [];
    this.tracks.forEach((rt, i) => this._addTrackStrip(rt, SoundPad.PART_COLORS[i % SoundPad.PART_COLORS.length]));

    const gap = document.createElement("div");
    gap.className = "mx-gap";
    this.stripsEl.appendChild(gap);

    if (this.groups.length) {
      this.groups.forEach((g) => this._addGroupStrip(g));
      const gap2 = document.createElement("div");
      gap2.className = "mx-gap";
      this.stripsEl.appendChild(gap2);
    }

    const mix = () => this.project.mix;
    const buses = () => this.engine.buses;
    this._addBusStrip("reverb", "Reverb", "shared · return", "#8fb3ff", () => mix().reverbReturn,
      (g) => this._setMix("reverbReturn", g), () => this._peakOf(buses() && buses().reverbMeter));
    this._addBusStrip("delay", "Delay", "shared · return", "#8fb3ff", () => mix().delayReturn,
      (g) => this._setMix("delayReturn", g), () => this._peakOf(buses() && buses().delayMeter));
    this._addBusStrip("master", "Master", "→ limiter → out", "#e6ebf2", () => mix().master,
      (g) => this._setMix("master", g), () => this.engine.masterPeak());

    this._renderStates();
    if (!this.onSelect) this._renderDetail();
    this._startMeters();
  }

  /** Show the effects of `key` (a track / bus id, "master", "reverb", "delay") in the detail area. */
  showDetail(key) {
    this.selected = key;
    this._renderStates();
    this._renderDetail();
    this._startMeters();
  }

  _setMix(id, value) {
    this.P.setMix(this.project, id, value);
    this.engine.setMix(this.project.mix);
  }

  _peakOf(an) {
    if (!an) return 0;
    if (!an._buf) an._buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(an._buf);
    let pk = 0;
    for (let i = 0; i < an._buf.length; i++) pk = Math.max(pk, Math.abs(an._buf[i]));
    return pk;
  }

  _stripShell(key, name, sub, color) {
    const el = document.createElement("div");
    el.className = "mx-strip";
    el.dataset.key = key;
    el.style.setProperty("--c", color);
    el.innerHTML = `
      <div class="mx-top"><div class="mx-name"></div><div class="mx-sub"></div></div>
      <div class="mx-badges"></div>
      <div class="mx-pan-row"></div>
      <div class="mx-fader-row">
        <canvas class="mx-meter"></canvas>
        <input type="range" class="mx-fader" min="${this.M.FADER_MIN_DB}" max="6" step="0.1" />
      </div>
      <div class="mx-db"></div>
      <div class="mx-ms"></div>`;
    el.querySelector(".mx-name").textContent = name;
    el.querySelector(".mx-name").title = name;
    el.querySelector(".mx-sub").textContent = sub;
    el.addEventListener("pointerdown", (e) => {
      if (e.target.closest("input, button, select")) return;
      this.select(key);
    });
    this.stripsEl.appendChild(el);
    return el;
  }

  /** Wire a fader (dB) to a linear gain getter/setter. */
  _wireFader(el, get, set) {
    const fader = el.querySelector(".mx-fader");
    const dbEl = el.querySelector(".mx-db");
    const show = () => {
      const g = get();
      dbEl.textContent = g > 0 ? `${this.M.toDb(g) > 0 ? "+" : ""}${this.M.toDb(g).toFixed(1)} dB` : "−∞ dB";
    };
    fader.value = this.M.toDb(get());
    show();
    fader.addEventListener("input", () => { set(this.M.toGain(parseFloat(fader.value))); show(); });
    fader.addEventListener("dblclick", () => { set(1); fader.value = 0; show(); });
    fader.title = "Level · double-click = 0 dB";
  }

  _addTrackStrip(rt, color) {
    const track = rt.track;
    const sound = SoundPad.Instruments.presetOf(track).name;
    const el = this._stripShell(track.id, track.name, sound !== track.name ? sound : "", color);

    // Pan.
    const panRow = el.querySelector(".mx-pan-row");
    const pan = document.createElement("input");
    pan.type = "range"; pan.className = "mx-pan"; pan.min = -1; pan.max = 1; pan.step = 0.01;
    pan.value = track.pan;
    pan.title = "Pan · double-click = centre";
    const panVal = document.createElement("span");
    panVal.className = "mx-pan-val";
    const showPan = () => {
      const v = Math.round(track.pan * 100);
      panVal.textContent = v === 0 ? "C" : v < 0 ? `L${-v}` : `R${v}`;
    };
    showPan();
    pan.addEventListener("input", () => { track.pan = parseFloat(pan.value); rt.channel.update(); showPan(); });
    pan.addEventListener("dblclick", () => { track.pan = 0; pan.value = 0; rt.channel.update(); showPan(); });
    panRow.append(pan, panVal);

    this._wireFader(el, () => track.volume, (g) => { track.volume = g; rt.channel.update(); });

    // Mute / solo (same switches as on the Song lanes).
    const ms = el.querySelector(".mx-ms");
    [["mute", "M", "Mute"], ["solo", "S", "Solo"]].forEach(([prop, text, title]) => {
      const b = document.createElement("button");
      b.className = `ms ${prop}`;
      b.textContent = text;
      b.title = title;
      b.addEventListener("click", () => { track[prop] = !track[prop]; this._renderStates(); this.onChange(); });
      ms.appendChild(b);
    });

    const strip = { key: track.id, el, track, level: () => rt.channel.peak(), disp: -90, hold: -90, holdT: 0 };
    strip.refreshBadges = () => this._renderBadges(el, track);
    strip.refreshBadges();
    this._addMeter(strip);
  }

  _addBusStrip(key, name, sub, color, get, set, level) {
    const el = this._stripShell(key, name, sub, color);
    el.classList.add("mx-bus");
    if (key === "master") el.classList.add("mx-master");
    this._wireFader(el, get, set);
    this._addMeter({ key, el, level, disp: -90, hold: -90, holdT: 0 });
  }

  /** A group bus: pan, fader, mute, badges — its effects are edited below like a track's. */
  _addGroupStrip(g) {
    const bus = g.track;
    const fed = this.project.tracks.filter((t) => t.bus === bus.id).length;
    const el = this._stripShell(bus.id, bus.name, `bus · ${fed} track${fed === 1 ? "" : "s"}`, "#c79bff");
    el.classList.add("mx-group");
    const panRow = el.querySelector(".mx-pan-row");
    const pan = document.createElement("input");
    pan.type = "range"; pan.className = "mx-pan"; pan.min = -1; pan.max = 1; pan.step = 0.01;
    pan.value = bus.pan;
    pan.title = "Pan · double-click = centre";
    pan.addEventListener("input", () => { bus.pan = parseFloat(pan.value); g.channel.update(); });
    pan.addEventListener("dblclick", () => { bus.pan = 0; pan.value = 0; g.channel.update(); });
    panRow.append(pan);
    this._wireFader(el, () => bus.volume, (v) => { bus.volume = v; g.channel.update(); });
    const ms = el.querySelector(".mx-ms");
    const b = document.createElement("button");
    b.className = "ms mute";
    b.textContent = "M";
    b.title = "Mute the bus (every track sent to it)";
    b.classList.toggle("on", bus.mute);
    b.addEventListener("click", () => { bus.mute = !bus.mute; b.classList.toggle("on", bus.mute); el.classList.toggle("silent", bus.mute); g.channel.update(); });
    el.classList.toggle("silent", bus.mute);
    ms.appendChild(b);
    const strip = { key: bus.id, el, level: () => g.channel.peak(), disp: -90, hold: -90, holdT: 0 };
    strip.refreshBadges = () => this._renderBadges(el, bus);
    strip.refreshBadges();
    this._addMeter(strip);
  }

  _renderBadges(el, track) {
    const f = { ...this.P.TRACK_FX_DEFAULTS, ...track.fx };
    const sc = f.duckSource && this.P.track(this.project, f.duckSource);
    const badges = [
      ["EQ", f.lowCut > 20 || f.highCut < 20000 || f.eqLow || f.eqMid || f.eqMid2 || f.eqHigh, "EQ / low cut / high cut"],
      ["CMP", f.compThresh < 0, `Compressor${f.compThresh < 0 ? ` ${f.compThresh} dB, ${f.compRatio}:1` : ""}`],
      ["DS", f.deEss > 0, "De-esser"],
      ["WID", (f.width ?? 1) !== 1, `Stereo width ${Math.round((f.width ?? 1) * 100)}%`],
      ["CHO", f.chorus > 0, "Chorus"],
      ["REV", f.reverb > 0, `Reverb send ${Math.round(f.reverb * 100)}%`],
      ["DLY", f.delay > 0, `Delay send ${Math.round(f.delay * 100)}%`],
      ["SC", !!sc, sc ? `Ducked by ${sc.name}` : "Sidechain"],
      ["DRV", f.drive > 0, "Drive (saturation)"],
      ["GATE", f.gate > -80, `Gate at ${f.gate} dB`],
      ["TRN", !!(f.tAttack || f.tSustain), "Transient shaper"],
      ["DBL", f.double > 0, "Double-tracked"],
      ["HUM", f.humTime > 0 || f.humVel > 0, "Humanized"],
      ...(track.type === "bus" ? [] : [["BUS", !!track.bus, track.bus ? `→ ${(this.P.bus(this.project, track.bus) || {}).name}` : "Goes to the master"]]),
    ];
    const box = el.querySelector(".mx-badges");
    box.innerHTML = "";
    badges.forEach(([text, on, title]) => {
      const b = document.createElement("span");
      b.textContent = text;
      b.title = title;
      b.classList.toggle("on", !!on);
      box.appendChild(b);
    });
  }

  _renderStates() {
    const anySolo = this.project.tracks.some((t) => t.solo);
    this.strips.forEach((s) => {
      s.el.classList.toggle("selected", s.key === this.selected);
      if (!s.track) return;
      s.el.querySelector(".ms.mute").classList.toggle("on", s.track.mute);
      s.el.querySelector(".ms.solo").classList.toggle("on", s.track.solo);
      s.el.classList.toggle("silent", s.track.mute || (anySolo && !s.track.solo));
    });
  }

  select(key) {
    if (this.onSelect) { this.selected = key; this._renderStates(); this.onSelect(key); return; }
    if (this.selected === key) return;
    this.selected = key;
    this._renderStates();
    this._renderDetail();
  }

  // --- Detail: effects of the selected strip ----------------------------

  _renderDetail() {
    const P = this.P, key = this.selected;
    this.detailEl.innerHTML = "";
    const host = document.createElement("div");
    this.detailEl.appendChild(host);

    if (key === "reverb" || key === "delay" || key === "master") {
      const BUS = {
        reverb: {
          title: "Reverb (shared)",
          ids: ["reverbIr", "reverbSize", "reverbDamp", "reverbPre", "reverbLowCut", "reverbHighCut"],
          schema: () => {
            const ir = this.project.mix.reverbIr || "", algo = /^algo:/.test(ir);
            return [
              { group: "Reverb", id: "reverbIr", label: "Room", type: "dropdown",
                options: [["", "Synthetic room"],
                  // (needs AudioWorklets — any page served by start.bat has them)
                  ...(window.AudioWorkletNode && location.protocol !== "file:" ? Object.entries(SoundPad.FxBuses.ALGO).map(([k, a]) => ["algo:" + k, a.label]) : []),
                  ...SoundPad.Samples.reverbIRs().map((f) => [f, SoundPad.Samples.label(f)])] },
              // A recorded room has its own length: the decay slider is for the synthetic / algorithmic ones.
              ...(ir && !algo ? [] : [{ group: "Reverb", id: "reverbSize", label: algo ? "Decay" : "Room size", type: "range", min: 0.4, max: 8, step: 0.1, unit: "s" }]),
              ...(algo ? [{ group: "Reverb", id: "reverbDamp", label: "Damping", type: "range", min: 0, max: 0.95, step: 0.01, unit: "%" }] : []),
              { group: "Tone", id: "reverbPre", label: "Pre-delay", type: "range", min: 0, max: 150, step: 1, unit: "ms" },
              { group: "Tone", id: "reverbLowCut", label: "Low cut", type: "range", min: 20, max: 1000, step: 1, unit: "Hz", scale: "log" },
              { group: "Tone", id: "reverbHighCut", label: "High cut", type: "range", min: 1500, max: 20000, step: 10, unit: "Hz", scale: "log" },
            ];
          },
        },
        delay: {
          title: "Delay (shared, synced to the tempo)",
          ids: ["delayTime", "delayFeedback"],
          schema: () => [
            { group: "Delay", id: "delayTime", label: "Time", type: "select", options: P.DELAY_TIMES.map(([k]) => [k, k]) },
            { group: "Delay", id: "delayFeedback", label: "Feedback", type: "range", min: 0, max: 0.9, step: 0.01, unit: "%" },
          ],
        },
        master: {
          title: "Master",
          ids: ["glue", "multiband", "loudness"],
          schema: () => [
            { group: "Master bus", id: "glue", label: "Glue", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
            { group: "Master bus", id: "multiband", label: "Multiband", type: "range", min: 0, max: 1, step: 0.01, unit: "%" },
            { group: "Master bus", id: "loudness", label: "Loudness", type: "range", min: 0, max: 12, step: 0.5, unit: "dB" },
          ],
        },
      }[key];
      const ids = BUS.ids;
      const panel = new SoundPad.ParamPanel(host, {
        title: BUS.title,
        schema: BUS.schema,
        values: () => this.project.mix,
        edited: () => ids.some((id) => this.project.mix[id] !== P.MIX_DEFAULTS[id]),
        texts: { edited: "edited — saved with the song", clean: "default", reset: "Reset" },
        onChange: (id, value, commit) => {
          this._setMix(id, value);
          if (commit) panel.render();
        },
        onReset: () => {
          ids.forEach((id) => P.setMix(this.project, id, P.MIX_DEFAULTS[id]));
          this.engine.setMix(this.project.mix);
          panel.render();
        },
      });
      panel.render();
      if (key === "master") this._renderLoudness();
      return;
    }

    const group = this.groups.find((g) => g.track.id === key);
    if (group) return this._renderBusDetail(host, group);

    const rt = this.tracks.find((r) => r.track.id === key);
    if (!rt) return;
    const strip = this.strips.find((s) => s.key === key) || { refreshBadges() {} };
    const panel = new SoundPad.ParamPanel(host, {
      title: `Effects — ${rt.track.name}`,
      schema: () => SoundPad.fxTabs(SoundPad.trackFxSchema(this.project, rt.track), rt.channel),
      values: () => ({ ...rt.track.fx, bus: rt.track.bus || "" }),
      edited: () => P.hasFx(rt.track),
      texts: { edited: "saved with this track", clean: "no effects", reset: "Reset effects" },
      onChange: (id, value, commit) => {
        if (id === "bus") {                       // routing, not an effect
          P.setTrackBus(this.project, rt.track.id, value);
          rt.channel.reroute();
          this.render();                          // bus strips show how many tracks they get
          return;
        }
        P.setTrackFx(this.project, rt.track.id, id, value);
        rt.channel.update();
        if (id === "double" && rt.instrument.updateDouble) rt.instrument.updateDouble();
        if (commit) { panel.render(); strip.refreshBadges(); }
      },
      onReset: () => {
        P.resetTrackFx(this.project, rt.track.id);
        rt.channel.update();
        if (rt.instrument.updateDouble) rt.instrument.updateDouble();
        panel.render();
        strip.refreshBadges();
      },
    });
    panel.render();
  }

  /** A group bus: its effect chain + rename / delete. */
  _renderBusDetail(host, g) {
    const P = this.P, bus = g.track;
    const strip = this.strips.find((s) => s.key === bus.id) || { refreshBadges() {} };
    const panel = new SoundPad.ParamPanel(host, {
      title: `Bus — ${bus.name}`,
      schema: () => SoundPad.fxTabs(SoundPad.busFxSchema(this.project, bus), g.channel),
      values: () => bus.fx,
      edited: () => P.hasFx(bus),
      texts: { edited: "saved with the song", clean: "no effects", reset: "Reset effects" },
      onChange: (id, value, commit) => {
        bus.fx = { ...bus.fx, [id]: value };
        g.channel.update();
        if (commit) { panel.render(); strip.refreshBadges(); }
      },
      onReset: () => {
        bus.fx = { ...P.TRACK_FX_DEFAULTS };
        g.channel.update();
        panel.render();
        strip.refreshBadges();
      },
    });
    panel.render();
    const tools = document.createElement("div");
    tools.className = "mx-bus-tools";
    const names = this.project.tracks.filter((t) => t.bus === bus.id).map((t) => t.name);
    tools.innerHTML = `<span></span><button class="tbtn small" data-a="rename">Rename bus</button>
      <button class="tbtn small danger" data-a="delete">Delete bus</button>`;
    tools.querySelector("span").textContent = names.length
      ? `Gets: ${names.join(", ")}`
      : "No tracks yet — pick a track's strip and set Output → Send to this bus";
    tools.querySelector('[data-a="rename"]').addEventListener("click", async () => {
      const name = await SoundPad.UI.prompt("Rename the bus", bus.name, { ok: "Rename" });
      if (name === null) return;
      P.renameBus(this.project, bus.id, name);
      this.render();
    });
    tools.querySelector('[data-a="delete"]').addEventListener("click", async () => {
      if (!(await SoundPad.UI.confirm(`Delete the bus "${bus.name}"?`, "Its tracks go straight to the master again.", { ok: "Delete", danger: true }))) return;
      P.deleteBus(this.project, bus.id);
      this.onRebuild();
    });
    this.detailEl.appendChild(tools);
  }

  /** Master: the loudness readout (filled in by the meter loop) + what the numbers mean. */
  _renderLoudness() {
    const box = document.createElement("div");
    box.className = "mx-loud";
    box.innerHTML = `
      <div class="mx-loud-row">
        <div><span class="mx-loud-v" data-l="shortTerm">—</span><em>LUFS short-term</em></div>
        <div><span class="mx-loud-v" data-l="integrated">—</span><em>LUFS integrated (since ▶)</em></div>
        <div><span class="mx-loud-v" data-l="gr">0.0</span><em>dB limiting (avg 3 s)</em></div>
        <div><span class="mx-loud-v" data-l="tp">—</span><em>dBTP true peak (max since ▶)</em></div>
      </div>
      <p>Every track and both effect returns add up here → <b>Glue</b> (a gentle bus compressor that makes the mix sit together)
        → <b>Loudness</b> (how hard the mix is pushed into the limiter) → a look-ahead <b>true-peak</b> limiter that keeps the
        waveform — also between the samples — under −1 dBTP, as Spotify / Apple Music ask (so encoding to Ogg / AAC can't clip).
        At 0 dB faders and 0 dB Loudness a typical mix lands near −14 LUFS with the limiter barely working: push Loudness to go louder.
        Targets: about <b>−14 LUFS</b> for streaming, <b>−10…−8</b> for a loud rock / metal master. If the limiting goes past
        ~6 dB a lot, the mix starts to flatten and pump — pull Loudness back or tame the loudest track instead.
        The Master fader and these controls are part of the WAV export; the transport's Volume slider is not.</p>`;
    this.detailEl.appendChild(box);
    this.loudEls = Object.fromEntries([...box.querySelectorAll("[data-l]")].map((el) => [el.dataset.l, el]));
    this._renderReference(box);
    // Spectrum of the master output (log frequency): where the mix's energy sits.
    const spec = document.createElement("canvas");
    spec.className = "mx-spectrum";
    spec.title = "Spectrum of the master output — a hump below 100 Hz that dwarfs everything = too much low end";
    box.insertBefore(spec, box.querySelector("p"));
    this.specCanvas = spec;
  }

  /** Reference track A/B (js/reference.js): load, switch A (mix) / B (reference), match loudness. */
  _renderReference(box) {
    const R = SoundPad.Reference;
    const el = document.createElement("div");
    el.className = "mx-ref";
    el.innerHTML = `
      <b>Reference</b>
      <span class="mx-ref-name" data-r="name"></span>
      <button class="tbtn small" data-r="load" title="A finished song to compare your mix with (kept in samples/user)">Load…</button>
      <span class="mx-ab">
        <button class="tbtn small" data-r="a" title="Hear your mix">A · Mix</button>
        <button class="tbtn small" data-r="b" title="Hear the reference (in sync, from the same position)">B · Reference</button>
      </span>
      <label title="Turn the reference to your mix's loudness, so you compare tone and balance — not volume"><input type="checkbox" data-r="match"> match loudness</label>`;
    box.insertBefore(el, box.querySelector("p"));
    const q = (r) => el.querySelector(`[data-r="${r}"]`);
    const show = () => {
      q("name").textContent = R.buf ? `${R.name} · ${Number.isFinite(R.lufs) ? R.lufs.toFixed(1) : "?"} LUFS` : "none loaded";
      q("a").classList.toggle("on", !R.active);
      q("b").classList.toggle("on", R.active);
      q("b").disabled = !R.buf;
      q("match").checked = R.match;
    };
    q("load").addEventListener("click", () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a";
      input.addEventListener("change", async () => {
        if (!input.files[0]) return;
        q("name").textContent = "loading…";
        try { await R.choose(input.files[0]); } catch (err) { q("name").textContent = `failed: ${err.message || err}`; return; }
        show();
      });
      input.click();
    });
    q("a").addEventListener("click", () => { R.setActive(false); show(); });
    q("b").addEventListener("click", () => { R.engine = this.engine; R.setActive(true); show(); });
    q("match").addEventListener("change", () => { R.match = q("match").checked; R.setActive(R.active); show(); });
    show();
  }

  _drawSpectrum() {
    const c = this.specCanvas, an = this.engine._tap;
    if (!c || !an || !c.isConnected) return;
    const dpr = SoundPad.UI.dpr(), w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    if (!this._specBuf || this._specBuf.length !== an.frequencyBinCount) {
      this._specBuf = new Float32Array(an.frequencyBinCount);
      this._specSmooth = new Float32Array(an.frequencyBinCount).fill(-120);
    }
    an.getFloatFrequencyData(this._specBuf);
    const sm = this._specSmooth;
    for (let i = 0; i < sm.length; i++) sm[i] = Math.max(this._specBuf[i], sm[i] - 1.2);   // fast up, slow fall
    const g = c.getContext("2d"), sr = this.engine.ctx.sampleRate, nyq = sr / 2;
    const xOf = (f) => (Math.log10(f / 20) / Math.log10(20000 / 20)) * w;
    const yOf = (db) => h - ((Math.max(-100, Math.min(-10, db)) + 100) / 90) * h;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#0b0e12";
    g.fillRect(0, 0, w, h);
    g.font = "10px Segoe UI, system-ui, sans-serif";
    [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((f) => {
      const x = Math.round(xOf(f));
      g.fillStyle = "#1f252e";
      g.fillRect(x, 0, 1, h);
      g.fillStyle = "#5f6977";
      g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 3, h - 4);
    });
    g.beginPath();
    g.moveTo(0, h);
    for (let i = 1; i < sm.length; i++) {
      const f = (i * nyq) / sm.length;
      if (f < 20) continue;
      g.lineTo(xOf(f), yOf(sm[i]));
    }
    g.lineTo(w, h);
    g.closePath();
    g.fillStyle = "rgba(77, 208, 167, 0.25)";
    g.fill();
    g.strokeStyle = "#4dd0a7";
    g.stroke();
  }

  _drawLoudness() {
    if (this.selected !== "master" || !this.loudEls || !this.engine.loudness) return;
    this._drawSpectrum();
    const now = performance.now();
    if (this._loudT && now - this._loudT < 100) return;       // 10× a second is plenty
    this._loudT = now;
    const r = this.engine.loudness.read();
    const fmt = (v) => (Number.isFinite(v) ? v.toFixed(1) : "—");
    this.loudEls.shortTerm.textContent = fmt(r.shortTerm);
    this.loudEls.integrated.textContent = fmt(r.integrated);
    const gr = this.engine.isPlaying ? this.engine.limitingDb() : 0;
    this.loudEls.gr.textContent = gr.toFixed(1);
    this.loudEls.gr.classList.toggle("hot", gr > 3);
    const tp = this.engine.truePeakMax;
    this.loudEls.tp.textContent = tp > 0 ? (20 * Math.log10(tp)).toFixed(1) : "—";
  }

  // --- Meters ----------------------------------------------------------

  _addMeter(strip) {
    strip.canvas = strip.el.querySelector(".mx-meter");
    strip.g = strip.canvas.getContext("2d");
    this.strips.push(strip);
  }

  _startMeters() {
    if (this._raf) return;
    const tick = () => {
      // Stop when nothing of the mixer is on screen (the strips, or the master's readout in the dock); render() starts it again.
      const readout = this.loudEls && this.loudEls.shortTerm.isConnected && this.loudEls.shortTerm.offsetParent;
      if (!this.root.offsetParent && !readout) { this._raf = null; return; }
      this._raf = requestAnimationFrame(tick);
      this._drawMeters();
      this._drawLoudness();
    };
    this._raf = requestAnimationFrame(tick);
  }

  _drawMeters() {
    const now = performance.now();
    const MIN = -60, MAX = 6;
    for (const s of this.strips) {
      const c = s.canvas;
      const dpr = SoundPad.UI.dpr();
      const w = c.clientWidth, h = c.clientHeight;
      if (!w || !h) continue;
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const pk = this.engine.ctx ? s.level() : 0;
      const db = pk > 0 ? 20 * Math.log10(pk) : -90;
      s.disp = Math.max(db, s.disp - 0.9);                     // fast up, smooth fall
      if (db >= s.hold || now - s.holdT > 1200) { s.hold = db; s.holdT = now; }

      const y = (v) => h - (Math.min(MAX, Math.max(MIN, v)) - MIN) / (MAX - MIN) * h;
      const g = s.g;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = "#0b0e12";
      g.fillRect(0, 0, w, h);
      if (s.disp > MIN) {
        const top = y(s.disp);
        const grad = g.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, "#4dd0a7");
        grad.addColorStop((-12 - MIN) / (MAX - MIN), "#4dd0a7");
        grad.addColorStop((-6 - MIN) / (MAX - MIN), "#e6d35a");
        grad.addColorStop((0 - MIN) / (MAX - MIN), "#ff5d5d");
        grad.addColorStop(1, "#ff5d5d");
        g.fillStyle = grad;
        g.fillRect(0, top, w, h - top);
      }
      // 0 dB mark + peak hold.
      g.fillStyle = "#39424f";
      g.fillRect(0, Math.round(y(0)), w, 1);
      if (s.hold > MIN) {
        g.fillStyle = s.hold > -0.5 ? "#ff5d5d" : "#e6ebf2";
        g.fillRect(0, Math.round(y(s.hold)), w, 2);
      }
    }
  }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    this.root.innerHTML = "";
  }
};
