/* ------------------------------------------------------------------
 * Sound Pad — App orchestrator
 * Owns the current Project and wires it to audio + UI. The window is laid
 * out like a DAW and always fills the screen:
 *
 *   top bar     transport (▶ ● · Song | Part · position), undo / redo, BPM /
 *               time / swing, MIDI, monitor volume, song name + Save, File ▾,
 *               UI size, help
 *   song bar    the whole song at a glance (SongOverview) + notices
 *   browser     (left, resizable, Ctrl+B) Sounds · Parts library · Songs (js/browser.js)
 *   workspace   view tabs (tracks / ✎ Lines / ♫ Song / 🎚 Mixer), the part
 *               bar (Patterns, a track open), the editor, and the dock
 *   dock        (bottom, resizable, Ctrl+P) Sound + Effects of the FOCUSED
 *               track — or of the bus / Reverb / Delay / Master picked in the Mixer
 *   status bar  the latest message
 *
 * Two kinds of projects, picked with the Patterns | Lines switch:
 *   Patterns — tracks with parts, arranged on the Song timeline
 *   Lines    — every instrument is one line of notes on one timeline
 * Each mode keeps its open project in memory, so switching loses nothing.
 * What ▶ plays: the Song | Part switch (a track tab can loop its part or play
 * the song); Song / Mixer / Lines always play the song.
 * ------------------------------------------------------------------ */
(function () {
  const P = SoundPad.Project;
  const L = SoundPad.Lines;
  const UI = SoundPad.UI;
  UI.initScale();
  const engine = new SoundPad.Engine();
  const player = new SoundPad.Player(engine);
  engine.onStep = (step, time) => player.onStep(step, time);

  const SONG = "song";        // id of the Song tab (track tabs use track ids)
  const MIXER = "mixer";      // id of the Mixer tab
  const LINES = "lines";      // id of the Lines tab (Lines projects)

  let project = null;
  let rts = [];               // per-track runtime: { track, channel, instrument, view, root, tab } (Lines: no view/root/tab)
  let groups = [];            // per group bus: { track: bus, channel }
  let songView = null;
  let mixerView = null;
  let linesView = null;
  let active = null;          // track id, SONG, MIXER or LINES
  let focusId = null;         // what the dock shows: a track / bus id, "master", "reverb" or "delay"
  let recordArmed = false;
  let currentSeqId = null;
  let mode = "patterns";      // "patterns" | "lines" — the kind of the open project
  let savedJson = null;       // the project as last saved / loaded (unsaved changes = differs)
  // The project each mode had open when you switched away: { project, seqId, active, name }.
  const parked = { patterns: null, lines: null };

  const isLines = () => mode === "lines";
  const store = (k, v) => { try { localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); } catch { /* blocked */ } };
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };

  // --- Undo / redo ---------------------------------------------------
  // Snapshots leave out pure view state, so opening another part or resizing a line adds no step.
  const VIEW_KEYS = new Set(["currentPartId", "size"]);
  const history = new SoundPad.History({
    snapshot: () => JSON.stringify(isLines() ? L.toRecord(project) : project, (k, v) => (VIEW_KEYS.has(k) ? undefined : v)),
    restore: (snap) => {
      const next = isLines() ? L.fromRecord(JSON.parse(snap)) : P.fromRecord(JSON.parse(snap));
      // Keep the view state the snapshot doesn't carry.
      next.tracks.forEach((t) => {
        const old = project.tracks.find((o) => o.id === t.id);
        if (!old) return;
        if (old.size) t.size = old.size;
        if (old.currentPartId && next.parts && next.parts.some((x) => x.id === old.currentPartId && x.trackId === t.id)) {
          t.currentPartId = old.currentPartId;
        }
      });
      mountProject(next, active);
    },
    onChange: () => {
      if (!undoBtn) return;
      undoBtn.disabled = !history.canUndo;
      redoBtn.disabled = !history.canRedo;
    },
  });
  // After every gesture (once its handlers have run): record a step if the project changed.
  const afterGesture = () => setTimeout(() => { if (project) history.check(); }, 0);
  ["pointerup", "keyup", "change", "click", "contextmenu", "dblclick"].forEach((ev) => document.addEventListener(ev, afterGesture, true));

  function undo() {
    if (history.undo()) say("Undone (Ctrl+Y redoes)");
  }
  function redo() {
    if (history.redo()) say("Redone");
  }

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const appEl = $("app");
  const playBtn = $("playBtn");
  const recBtn = $("recBtn");
  const bpmInput = $("bpm");
  const swingInput = $("swing");
  const meterInput = $("meter");
  const volumeInput = $("volume");
  const statusHint = $("statusHint");
  const posEl = $("position");
  const seqNameInput = $("seqName");
  const saveBtn = $("saveBtn");
  const fileBtn = $("fileBtn");
  const libListEl = $("libList");
  const storeNoteEl = $("storeNote");
  const tabsEl = $("trackTabs");
  const songTab = $("songTab");
  const mixerTab = $("mixerTab");
  const viewsEl = $("views");
  const songRoot = $("songView");
  const mixerRoot = $("mixerView");
  const editorEl = $("editor");
  const partBarEl = $("partBar");
  const pbChipsEl = $("pbChips");
  const pbNew = $("pbNew");
  const pbDup = $("pbDup");
  const pbMore = $("pbMore");
  const tbNameEl = $("tbName");
  const tbPreset = $("tbPreset");
  const addTrackBtn = $("addTrackBtn");
  const audioWarn = $("audioWarn");
  const audioWarnText = $("audioWarnText");
  const audioRestart = $("audioRestart");
  const linesTab = $("linesTab");
  const linesRoot = $("linesView");
  const modeBtns = [$("modePatterns"), $("modeLines")];
  const undoBtn = $("undoBtn");
  const redoBtn = $("redoBtn");
  const folderBtn = $("folderBtn");
  const restoreBar = $("restoreBar");
  const restoreText = $("restoreText");
  const folderBar = $("folderBar");
  const folderBarText = $("folderBarText");
  const scopeEl = $("scopeSwitch");
  const sidebarEl = $("sidebar");
  const dockEl = $("dock");
  const dockSound = $("dockSound");
  const dockFx = $("dockFx");
  const dockTitle = $("dockTitle");
  // The whole song at a glance under the top bar: length, sections, playhead, loudness.
  const overview = new SoundPad.SongOverview($("songBar"), { engine, onLoop: (sec) => loopSection(sec) });

  /** The status bar's message (the latest thing that happened / what to do next). */
  function say(text) { statusHint.textContent = text; statusHint.title = text; }

  const IDLE_HINT = "▶ plays the song or the open part (the Song | Part switch) · right-click for options · ? for help";
  const LINES_HINT = "▶ plays every line together · the keyboard plays the selected line · right-click a selection or a line for options";

  const rtOf = (trackId) => rts.find((rt) => rt.track.id === trackId);
  const activeRt = () => rtOf(active);

  // --- Layout: browser, dock, UI size ------------------------------------

  // Default panel height: about a third of the window (bigger screens get a bigger panel).
  const defDock = Math.round(Math.min(380, Math.max(170, (window.innerHeight / UI.zoom) * 0.3)));
  const layout = { sbw: 260, sbOpen: true, dockh: defDock, dockOpen: true, dockTab: "sound", pane: "sounds", ...load("soundpad.layout", {}) };
  const saveLayout = () => store("soundpad.layout", layout);
  function applyLayout() {
    appEl.style.setProperty("--sbw", layout.sbw + "px");
    appEl.style.setProperty("--dockh", layout.dockh + "px");
    sidebarEl.classList.toggle("collapsed", !layout.sbOpen);
    $("sidebarReveal").classList.toggle("hidden", layout.sbOpen);
    dockEl.classList.toggle("folded", !layout.dockOpen);
    $("dockFold").textContent = layout.dockOpen ? "▾" : "▴";
    document.querySelectorAll(".dock-tabs [data-dock]").forEach((b) => b.classList.toggle("active", b.dataset.dock === layout.dockTab));
    document.querySelectorAll(".dock-pane").forEach((p) => p.classList.toggle("hidden", p.dataset.dock !== layout.dockTab));
    document.querySelectorAll(".sb-tabs [data-pane]").forEach((b) => b.classList.toggle("active", b.dataset.pane === layout.pane));
    document.querySelectorAll(".sb-pane").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== layout.pane));
  }
  function toggleSidebar(open = !layout.sbOpen) {
    layout.sbOpen = open;
    saveLayout();
    applyLayout();
    window.dispatchEvent(new Event("resize"));
  }
  function toggleDock(open = !layout.dockOpen) {
    layout.dockOpen = open;
    saveLayout();
    applyLayout();
    window.dispatchEvent(new Event("resize"));
  }
  function showPane(pane) {
    layout.pane = pane;
    if (!layout.sbOpen) layout.sbOpen = true;
    saveLayout();
    applyLayout();
    if (pane === "parts") browser.renderParts();
    if (pane === "songs") renderLibrary();
  }
  function showDockTab(tab) {
    layout.dockTab = tab;
    if (!layout.dockOpen) layout.dockOpen = true;
    saveLayout();
    applyLayout();
    renderDock();
  }
  UI.splitter($("sidebarSplit"), {
    axis: "x", min: 190, max: () => 520,
    get: () => layout.sbw,
    set: (px) => { layout.sbw = Math.round(px); appEl.style.setProperty("--sbw", px + "px"); saveLayout(); },
  });
  UI.splitter($("dockSplit"), {
    axis: "y", invert: true, min: 120, max: () => Math.max(160, appEl.clientHeight - 260),
    get: () => (layout.dockOpen ? layout.dockh : 0),
    set: (px) => { layout.dockh = Math.round(px); if (!layout.dockOpen) { layout.dockOpen = true; applyLayout(); } appEl.style.setProperty("--dockh", px + "px"); saveLayout(); },
    onDblClick: () => toggleDock(),
  });
  $("sidebarToggle").addEventListener("click", () => toggleSidebar(false));
  $("sidebarReveal").addEventListener("click", () => toggleSidebar(true));
  $("dockFold").addEventListener("click", () => toggleDock());
  document.querySelectorAll(".dock-tabs [data-dock]").forEach((b) => b.addEventListener("click", () => showDockTab(b.dataset.dock)));
  document.querySelectorAll(".sb-tabs [data-pane]").forEach((b) => b.addEventListener("click", () => showPane(b.dataset.pane)));
  document.querySelectorAll(".ui-size [data-ui]").forEach((b) => b.addEventListener("click", () => UI.step(b.dataset.ui === "+" ? 1 : -1)));
  $("helpBtn").addEventListener("click", () => UI.help());
  applyLayout();

  // --- Mounting a project -------------------------------------------

  /**
   * Tear down the old project's tracks and build the new one's (either kind).
   * `want` = the tab to open (default: keep the one that was open).
   */
  function mountProject(next, want) {
    // Remember what was open so a rebuild/load keeps that tab.
    const prevActive = want ?? active;
    const prevType = rtOf(prevActive)?.track.type;

    rts.forEach((rt) => {
      if (rt.view) rt.view.destroy();
      if (rt.root) rt.root.remove();
      if (rt.tab) rt.tab.remove();
      rt.channel.dispose();
    });
    groups.forEach((g) => g.channel.dispose());
    engine.groups.clear();
    if (songView) songView.destroy();
    if (mixerView) mixerView.destroy();
    if (linesView) linesView.destroy();
    songView = linesView = null;

    project = next;
    overview.setProject(project);
    SoundPad.Meter.apply(project);           // bar length for every view (time signature)
    meterInput.value = SoundPad.Meter.label();
    mode = L.isLines(project) ? "lines" : "patterns";
    engine.setMix(project.mix);
    engine.setBpm(project.bpm);
    project.bpm = engine.bpm;
    bpmInput.value = engine.bpm;
    project.swing = P.clampSwing(project.swing);
    swingInput.value = project.swing;
    applyModeChrome();

    // Group buses (both kinds): channels the tracks route into, built before the tracks'.
    groups = P.buses(project).map((bus) => {
      const channel = new SoundPad.Channel(engine, bus);
      engine.groups.set(bus.id, channel);
      return { track: bus, channel };
    });

    if (isLines()) return mountLines(prevActive);

    rts = project.tracks.map((track) => {
      const def = SoundPad.Instruments.get(track.type);
      const channel = new SoundPad.Channel(engine, track);   // reads the track's volume / pan / fx
      const instrument = SoundPad.makeInstrument(engine, channel, track);

      const root = document.createElement("div");
      root.className = "inst-view hidden";
      viewsEl.appendChild(root);
      const editorRoot = document.createElement("div");
      editorRoot.className = "inst-editor";
      root.appendChild(editorRoot);
      const View = SoundPad[def.editor];
      const options = def.editorOptions ? def.editorOptions(track) : {};
      const view = new View({ engine, player, root: editorRoot, project, track, instrument, options });
      view.build();

      const tab = document.createElement("button");
      tab.className = "inst";
      tab.textContent = track.name;
      tab.title = `${SoundPad.Instruments.presetOf(track).name} · double-click to rename · right-click for options`;
      tab.addEventListener("click", () => setActive(track.id));
      tab.addEventListener("dblclick", () => renameTrack(track.id));
      tab.addEventListener("contextmenu", (e) => { e.preventDefault(); setActive(track.id); UI.menu(e, trackMenu(track.id)); });
      tabsEl.appendChild(tab);

      return { track, channel, instrument, view, root, tab };
    });

    songView = new SoundPad.SongView({
      root: songRoot,
      project,
      tracks: rts,
      onOpenPart: openPart,
      onPickPart: (trackId) => { rtOf(trackId).view.refresh(); setFocus(trackId); },
      onConvert: convertProject,
      onArranged: () => player.sync(),
      onFocus: (trackId) => setFocus(trackId),
    });
    songView.build();

    mixerView = makeMixer();
    player.setProject(project, rts, groups);
    clearPlayheads();
    addTrackBtn.disabled = project.tracks.length >= P.MAX_TRACKS;

    if (prevActive === SONG || prevActive === MIXER) return setActive(prevActive);
    const keep = rtOf(prevActive) || rts.find((rt) => rt.track.type === prevType) || rts[0];
    setActive(keep.track.id);
  }

  /** The Mixer (both kinds): its effects panel lives in the dock (Effects tab). */
  function makeMixer() {
    const mv = new SoundPad.MixerView({
      root: mixerRoot, project, tracks: rts, groups, engine,
      detailHost: dockFx,
      onChange: () => { if (linesView) linesView.render(); },     // mute / solo: other views re-read them
      onRebuild: () => mountProject(project, MIXER),             // a bus was added / deleted
      onSelect: (key) => {
        setFocus(key, false);
        // A bus / return / the master has only effects: show them.
        if (!rtOf(key)) showDockTab("fx"); else renderDock();
      },
    });
    mv.build();
    return mv;
  }

  /** A Lines project: a Channel + instrument per line, the Lines view and the Mixer. */
  function mountLines(prevActive) {
    rts = project.tracks.map((track) => {
      const channel = new SoundPad.Channel(engine, track);
      const instrument = SoundPad.makeInstrument(engine, channel, track);
      return { track, channel, instrument };
    });

    linesView = new SoundPad.LinesView({
      root: linesRoot,
      project,
      tracks: rts,
      engine,
      player,
      preview: (rt) => previewSound(rt),
      onAddLine: () => openSoundBrowser(),
      onDeleteLine: (id) => deleteLine(id),
      onConvert: convertProject,
      onImportMidi: async () => { const f = await pickFile(".mid,.midi,audio/midi"); if (f) importMidi(f); },
      onSelect: (id) => setFocus(id),
      onSavePart: () => saveSelectionToLibrary(),
      onOpenParts: () => showPane("parts"),
    });
    linesView.build();

    mixerView = makeMixer();
    player.setProject(project, rts, groups);
    clearPlayheads();
    addTrackBtn.disabled = project.tracks.length >= L.MAX_LINES;
    setActive(prevActive === MIXER ? MIXER : LINES);
  }

  /** View tabs for the open project's kind: track tabs + Song (Patterns), or the Lines tab (Lines). */
  function applyModeChrome() {
    const lines = isLines();
    modeBtns.forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    tabsEl.classList.toggle("hidden", lines);
    songTab.classList.toggle("hidden", lines);
    linesTab.classList.toggle("hidden", !lines);
    addTrackBtn.textContent = lines ? "+ Add line" : "+ Add track";
    addTrackBtn.title = lines ? "Add an instrument line — opens the sound browser" : "Add an instrument track — opens the sound browser";
  }

  /**
   * Patterns ⇄ Lines. The project you leave stays open in the background
   * (with its name, saved-file link and tab), so coming back loses nothing.
   */
  function switchMode(next) {
    if (next === mode) return;
    showStopped();
    history.check();
    parked[mode] = { project, seqId: currentSeqId, active, name: seqNameInput.value, history: history.park(), savedJson };
    const back = parked[next];
    parked[next] = null;
    currentSeqId = back ? back.seqId : null;
    seqNameInput.value = back ? back.name : "";
    if (back) mountProject(back.project, back.active);
    else mountProject(next === "lines" ? L.create() : P.create(), next === "lines" ? LINES : "");
    history.unpark(back && back.history);
    savedJson = back ? back.savedJson : autoJson();
    renderLibrary();
  }

  /**
   * Lines → Patterns (sections become parts, repeats share a part) or
   * Patterns → Lines (every clip written out). The result opens in the other
   * mode as a new, unsaved song; the one you converted stays as it was.
   */
  async function convertProject() {
    const toPatterns = isLines();
    const other = toPatterns ? "patterns" : "lines";
    const ok = await UI.confirm(toPatterns ? "Make a Patterns song from this one?" : "Write this song out as a Lines song?",
      toPatterns
        ? "Each section (between markers, or every 4 bars) of each line becomes a part — repeats share one part. It opens in Patterns mode, replacing what's open there. This Lines song stays as it is."
        : "Every clip becomes notes on its track's line. It opens in Lines mode, replacing what's open there. This Patterns song stays as it is.",
      { ok: "Convert" });
    if (!ok) return;
    const next = toPatterns ? SoundPad.Arrange.toPatterns(project) : SoundPad.Arrange.toLines(project);
    showStopped();
    history.check();
    parked[mode] = { project, seqId: currentSeqId, active, name: seqNameInput.value, history: history.park(), savedJson };
    parked[other] = null;
    currentSeqId = null;
    seqNameInput.value = (project.name || "Untitled song").slice(0, 40);
    mountProject(next, toPatterns ? SONG : LINES);
    history.reset();
    savedJson = null;
    renderLibrary();
    say(toPatterns
      ? `Converted: ${project.parts.length} parts on ${project.timeline.clips.length} clips — Save to keep it (saved as a Patterns song)`
      : "Converted to Lines — Save to keep it (saved as a Lines song)");
  }

  // --- Tabs: tracks + song ------------------------------------------

  /** Show a track editor, the Song timeline, the Lines or the Mixer. */
  function setActive(id) {
    active = id;
    const song = id === SONG, mixer = id === MIXER, lines = id === LINES, whole = song || mixer || lines;
    songTab.classList.toggle("active", song);
    mixerTab.classList.toggle("active", mixer);
    linesTab.classList.toggle("active", lines);
    songRoot.classList.toggle("hidden", !song);
    linesRoot.classList.toggle("hidden", !lines);
    mixerRoot.classList.toggle("hidden", !mixer);
    partBarEl.classList.toggle("hidden", whole);
    viewsEl.classList.toggle("hidden", whole);
    editorEl.classList.toggle("fill", lines || mixer);    // these two size themselves to the editor (no outer scroll)
    rts.forEach((rt) => {
      if (!rt.tab) return;
      const on = rt.track.id === id;
      rt.tab.classList.toggle("active", on);
      rt.root.classList.toggle("hidden", !on);
      rt.root.classList.toggle("active-view", on);
    });
    applyScope();
    clearPlayheads();
    if (song) songView.render();         // parts / mute / solo may have changed elsewhere
    else if (lines) linesView.render();
    else if (mixer) mixerView.render();
    else renderPartBar();
    applyRecordArm();      // record arming follows the visible track
    // The dock follows: a track tab shows that track; Lines shows its selected line.
    if (!whole) setFocus(id);
    else if (lines) setFocus(linesView.selectedId);
    else if (!focusId || (!rtOf(focusId) && !mixer)) setFocus(rts[0] && rts[0].track.id);
    else renderDock();
  }

  // --- What ▶ plays: Song | Part ---------------------------------------

  let playScope = load("soundpad.playScope", "part");
  /** Song / Mixer / Lines always play the song; a track tab follows the switch. */
  function applyScope() {
    const trackTab = !isLines() && !!rtOf(active);
    if (isLines()) player.setMode("lines");
    else if (!trackTab) player.setMode("song");
    else player.setMode(playScope === "song" ? "song" : "pattern", active);
    const eff = trackTab ? playScope : "song";
    scopeEl.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("on", b.dataset.scope === eff);
      b.disabled = !trackTab;
    });
    scopeEl.classList.toggle("locked", !trackTab);
    scopeEl.title = trackTab ? "What ▶ plays: the whole song, or only this track's open part (on a loop)" : "This view always plays the whole song";
    if (!engine.isPlaying) showPosition(null);
  }
  scopeEl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    playScope = b.dataset.scope;
    store("soundpad.playScope", playScope);
    applyScope();
    say(playScope === "song" ? "▶ plays the whole song (the open track lights up where its part plays)" : "▶ loops only the open track's part");
  }));

  /** Jump from a timeline cell to that part in its track editor. */
  function openPart(trackId, partId) {
    P.setCurrentPart(project, trackId, partId);
    setActive(trackId);
    rtOf(trackId).view.refresh();
  }

  // --- Dock: the focused track's Sound + Effects ---------------------------------

  /** Focus a track / bus / "master" / "reverb" / "delay" → the dock shows it. */
  function setFocus(id, render = true) {
    focusId = id || null;
    if (mixerView && focusId) mixerView.selected = focusId;
    if (render) renderDock();
  }

  function focusName() {
    if (!focusId) return "";
    const rt = rtOf(focusId);
    if (rt) return rt.track.name;
    const bus = P.bus(project, focusId);
    if (bus) return `Bus: ${bus.name}`;
    return { master: "Master", reverb: "Reverb (shared)", delay: "Delay (shared)" }[focusId] || "";
  }

  function renderDock() {
    const name = focusName();
    dockTitle.textContent = name ? `— ${name}` : "";
    if (!layout.dockOpen) return;
    if (layout.dockTab === "sound") renderSoundPane();
    else renderFxPane();
  }

  /** The focused track's sound controls (synth, amp, kit, sampler…). */
  function renderSoundPane() {
    const host = dockSound;
    host.innerHTML = "";
    const rt = rtOf(focusId);
    const note = (text) => { host.innerHTML = `<p class="dock-empty"></p>`; host.firstChild.textContent = text; };
    if (!rt) { note(focusId ? `${focusName()} has no sound of its own — see its Effects tab.` : "Pick a track (or a line) to see its sound here."); return; }
    const track = rt.track, def = SoundPad.Instruments.get(track.type);
    if (!def.params && !def.paramsFor) { note(track.type === "audio" ? `"${track.name}" is an audio track: its clips play as recorded — shape it with the Effects tab.` : `"${track.name}" has no sound controls.`); return; }
    const panel = new SoundPad.ParamPanel(host, {
      compact: !!(def.panel && def.panel.compact),
      title: `${SoundPad.Instruments.presetOf(track).name}`,
      schema: () => SoundPad.Instruments.paramsOf(track),
      values: () => def.effectiveParams(track),
      edited: () => Object.keys(track.params).length > 0,
      onChange: (id, value, commit) => {
        P.setTrackParam(project, track.id, id, value);
        rt.instrument.setParams(track.params);
        if (commit) { panel.render(); previewSound(rt); }
      },
      onReset: () => {
        P.resetTrackParams(project, track.id);
        rt.instrument.setParams(track.params);
        panel.render();
        previewSound(rt);
      },
      actions: def.panelActions ? def.panelActions(track, (id) => presetSaved(track.id, id)) : [],
      onDefault: (id) => {
        const { [id]: _, ...rest } = track.params;
        track.params = rest;
        rt.instrument.setParams(track.params);
        panel.render();
      },
    });
    panel.render();
  }

  /** The focused strip's mixer effects (track, bus, Reverb, Delay or Master) — from the Mixer view. */
  function renderFxPane() {
    if (!mixerView) return;
    const key = focusId || (rts[0] && rts[0].track.id) || "master";
    mixerView.showDetail(key);
  }

  // --- Audio problems ------------------------------------------------

  const PROBLEM_TEXT = {
    error: (m) => `A note failed to play (${m}). Playback goes on — if it sounds wrong, restart audio.`,
    suspended: (m) => `No sound: ${m}. Trying to resume — if it stays silent, restart audio.`,
    stalled: (m) => `No sound: ${m} (output device changed or busy?). Restart audio to get it back.`,
    invalid: (m) => `No sound: ${m}. Restart audio to get it back.`,
  };

  engine.onProblem = (kind, message) => {
    if (!kind) { audioWarn.classList.add("hidden"); return; }   // recovered on its own
    audioWarnText.textContent = (PROBLEM_TEXT[kind] || PROBLEM_TEXT.error)(message);
    audioWarn.classList.remove("hidden");
  };

  /** New audio context + every track's instrument rebuilt on it. The song itself is untouched. */
  async function restartAudio() {
    audioRestart.disabled = true;
    showStopped();
    audioRec.armedId = null;           // the input belongs to the old audio context
    previewInsts.clear();
    await engine.restart();
    mountProject(project);
    audioWarn.classList.add("hidden");
    audioRestart.disabled = false;
    const rt = activeRt();
    if (rt) previewSound(rt);           // proof it's back
  }
  audioRestart.addEventListener("click", restartAudio);

  // Errors outside the scheduler (note previews, live keys…) are shown too, not just logged.
  window.addEventListener("error", (e) => {
    // Chrome's "ResizeObserver loop…" notice is harmless (a view resized itself while being measured).
    if (/ResizeObserver loop/.test(e.message || "")) return;
    engine._report("error", e.message || "script error");
  });
  window.addEventListener("unhandledrejection", (e) => engine._report("error", (e.reason && e.reason.message) || String(e.reason)));

  // --- Recording audio (an armed audio track) ----------------------------
  const Rec = SoundPad.Recorder;
  let recTake = null;          // { trackId, rangeStart, startTime } while a take is being recorded
  const audioRec = {
    armedId: null,
    monitoring: false,
    async toggleArm(trackId) {
      if (this.armedId === trackId) {
        this.armedId = null;
        Rec.monitor(false);
        say("Disarmed");
        return;
      }
      try {
        await engine.init();
        await Rec.open(engine.ctx);
      } catch (err) {
        say(`Can't record: ${err.message || err}`);
        return;
      }
      this.armedId = trackId;
      this._monitor();
      const name = rtOf(trackId)?.track.name || "";
      say(`Armed "${name}"${Rec.deviceName() ? ` (input: ${Rec.deviceName()})` : ""} — turn on ● and press ▶ to record`);
      if (!recordArmed) toggleRecord();
    },
    toggleMonitor() {
      this.monitoring = !this.monitoring;
      this._monitor();
      say(this.monitoring ? "Monitoring the input through the armed track (use headphones)" : "Input monitoring off");
    },
    _monitor() {
      const rt = this.armedId && rtOf(this.armedId);
      Rec.monitor(this.monitoring && !!rt, rt ? rt.channel.input : null);
    },
    async settings() {
      const v = await UI.prompt("Recording latency compensation (ms)", String(Rec.latencyMs), {
        label: "If your takes land late, raise it; early, lower it. Tip: record a few clicks along with a kick, then line the waveform up with the grid.",
      });
      if (v === null || !Number.isFinite(parseFloat(v))) return;
      Rec.latencyMs = parseFloat(v);
      say(`Recording latency compensation: ${Rec.latencyMs} ms`);
    },
  };
  SoundPad.audioRec = audioRec;

  /** Start capturing with the transport (an armed audio track + ●, playing the whole song). */
  function maybeStartTake() {
    if (!recordArmed || !audioRec.armedId || !Rec.isOpen || !player.whole) return;
    if (!rtOf(audioRec.armedId)) return;
    Rec.start();
    recTake = { trackId: audioRec.armedId, rangeStart: player._range().start, startTime: engine.startTime };
    say("● Recording… press ■ to stop");
  }

  /** The transport stopped: place the take on the armed track (saved as a WAV in samples/user). */
  async function finishTake() {
    const info = recTake;
    recTake = null;
    const take = Rec.stop();
    if (!info || !take) return;
    const rt = rtOf(info.trackId);
    if (!rt) return;
    const since = take.time - Rec.latencyMs / 1000 - info.startTime;     // performance time of the first sample
    let start = info.rangeStart, offset = 0;
    if (since >= 0) start = SoundPad.Tempo.stepAfter(project, info.rangeStart, since);
    else offset = -since;
    const dur = take.data[0].length / take.sampleRate - offset;
    if (dur < 0.15) { say("Take too short — nothing recorded"); return; }
    say("Saving the take…");
    let file = null, path = null;
    try {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
      file = Rec.toWavFile(take, `Rec ${rt.track.name} ${stamp}.wav`.replace(/[^\w .()+-]+/g, "_"));
      [path] = await SoundPad.Samples.upload(file, "user");
      await SoundPad.Samples.load(path);
      rt.track.audio = rt.track.audio || [];
      rt.track.audio.push({ id: P.uid("aud"), path, start: Math.round(start * 6) / 6, offset, dur, gain: 1 });
      refreshAudioViews();
      history.check();
      UI.toast(`Recorded ${dur.toFixed(1)} s into "${rt.track.name}"`, { action: { label: "Undo", onClick: undo } });
      say(`Recorded ${dur.toFixed(1)} s into "${rt.track.name}" at ${L.fmtPos(Math.floor(start))}`);
    } catch (err) {
      if (file && !path) SoundPad.Export.download(file, file.name);      // never lose a recording
      say(`Saving the take failed: ${err.message || err}${file && !path ? " — it was downloaded as a file instead" : ""}`);
    }
  }

  function refreshAudioViews() {
    if (linesView) linesView.render();
    if (songView) songView.render();
    rts.forEach((rt) => { if (rt.view && rt.track.type === "audio") rt.view.refresh(); });
  }

  // --- Transport ----------------------------------------------------

  function showStopped() {
    if (recTake) finishTake();
    engine.stop();
    player.stopAudio();
    SoundPad.Reference.stop();
    player.resetAutomation();        // the mixer's own values again (automation only moves them while playing)
    playBtn.textContent = "▶";
    playBtn.classList.remove("on");
    clearPlayheads();
  }

  async function togglePlay() {
    await engine.init();
    if (engine.isPlaying) {
      showStopped();
    } else {
      player.sync();
      if (engine.loudness) engine.loudness.reset();     // integrated LUFS = this playback
      engine.resetMeters();                             // true-peak max + limiter history too
      engine.start();
      maybeStartTake();
      // The reference track (A/B) runs alongside, from the same song position.
      SoundPad.Reference.start(engine, player.whole ? SoundPad.Tempo.timeBetween(project, 0, player._range().start) : 0);
      playBtn.textContent = "■";
      playBtn.classList.add("on");
    }
  }

  function applyRecordArm() {
    rts.forEach((rt) => { if (rt.view) rt.view.recordArmed = recordArmed && rt.track.id === active; });
    if (linesView) linesView.recordArmed = recordArmed && active === LINES;
    const rt = activeRt();
    if (!recordArmed) say(isLines() ? LINES_HINT : IDLE_HINT);
    else if (rt) say(`Recording ${rt.track.name} — play the pads / keys while it loops`);
    else if (active === LINES) say("Recording into the selected line — play its keys while the song plays");
    else say(isLines() ? "Recording works in the Lines tab — open it to record" : "Recording works in a track tab — open a track to record");
  }

  function toggleRecord() {
    recordArmed = !recordArmed;
    recBtn.classList.toggle("on", recordArmed);
    applyRecordArm();
  }

  // --- Tracks: add / sound / rename / delete -------------------------

  /** "+ Add track": the sound browser, with the search box ready. */
  function openSoundBrowser() {
    showPane("sounds");
    browser.focusSearch();
  }

  function addTrack({ type, preset, name }) {
    if (isLines()) {
      if (project.tracks.length >= L.MAX_LINES) { say("32 lines is the most a song can have"); return; }
      const line = L.addLine(project, type, type === "drums" ? "Drums" : type === "audio" ? "Audio" : name, preset);
      SoundPad.LinesView.prefs.selected = line.id;      // the new line opens selected
      mountProject(project, LINES);
      previewSound(rtOf(line.id));
      browser.noteUsed({ type, preset });
      say(`Added the line "${line.name}"`);
      return;
    }
    if (project.tracks.length >= P.MAX_TRACKS) { say("32 tracks is the most a song can have"); return; }
    const trackName = type === "drums" ? "Drums" : type === "audio" ? "Audio" : name;
    const track = P.addTrack(project, type, trackName, preset);
    mountProject(project);
    setActive(track.id);
    previewSound(rtOf(track.id));
    browser.noteUsed({ type, preset });
    say(`Added the track "${track.name}" — write its first part below`);
  }

  /** A short sample of an instrument's sound. */
  async function previewWith(inst, type, preset, params) {
    await engine.init();
    const t = engine.ctx.currentTime + 0.02;
    if (type === "drums") {
      inst.trigger("kick", t, 0);
      inst.trigger("hat", t + 0.18, 0);
      inst.trigger("snare", t + 0.36, 0);
    } else if (type === "guitar") {
      // Distorted: an E5 power chord · clean: an open E major chord.
      const keys = inst.p.dist ? [40, 47, 52] : [40, 47, 52, 56, 59, 64];
      inst.triggerChord(keys.map((key) => ({ key, dur: 1.4, vel: SoundPad.DEFAULT_VEL })), t);
    } else if (type === "bass-guitar") {
      // A short riff on the low E: E1 · E1 · G1 · E2.
      [[28, 0, 0.2], [28, 0.22, 0.2], [31, 0.44, 0.2], [40, 0.66, 0.7]].forEach(([key, at, dur]) => inst.trigger(key, t + at, dur));
    } else if (type === "sampler") {
      await inst.ready();
      inst.trigger(SoundPad.samplerParams(params).root, engine.ctx.currentTime + 0.02, 0.8);
    } else if (type === "synth") {
      const base = SoundPad.synthPreset(preset).base;
      const root = base < 40 ? base + 12 : base;
      inst.trigger(root, t, 0.6);
      inst.trigger(root + 7, t + 0.32, 0.5);
    }
  }
  const previewSound = (rt) => (rt ? previewWith(rt.instrument, rt.track.type, rt.track.preset, rt.track.params) : null);

  /** Hear a sound from the browser without adding it (one instrument per sound, kept for re-use). */
  const previewInsts = new Map();
  async function previewPreset({ type, preset }) {
    if (type === "audio") return;
    await engine.init();
    const key = `${type}|${preset}`;
    if (!previewInsts.has(key)) {
      if (previewInsts.size > 24) previewInsts.clear();
      previewInsts.set(key, SoundPad.Instruments.get(type).create(engine, null, preset, {}));
    }
    previewWith(previewInsts.get(key), type, preset, {});
  }

  /** A track's sound was saved as a user preset ("Save as preset…"): the track now uses it, menus list it. */
  function presetSaved(trackId, presetId) {
    const rt = rtOf(trackId);
    if (!rt) return;
    P.setTrackPreset(project, trackId, presetId);
    rt.instrument.setPreset(presetId);
    if (rt.tab) rt.tab.title = `${SoundPad.Instruments.presetOf(rt.track).name} · double-click to rename`;
    browser.renderSounds();
    if (active === trackId) renderPartBar();
    if (linesView) linesView.render();
    renderDock();
    history.check();
    say(`Saved "${SoundPad.Instruments.presetOf(rt.track).name}" to My sounds — pick it for any synth track, in any song`);
  }

  /** Give a track another sound of its kind (its notes stay; its sound tweaks reset). */
  function changePreset(rt, preset) {
    if (!rt) return;
    P.setTrackPreset(project, rt.track.id, preset);    // also resets the track's tweaks
    rt.instrument.setPreset(preset);
    const def = SoundPad.Instruments.get(rt.track.type);
    if (rt.view && def.editorOptions && rt.view.setBase) rt.view.setBase(def.editorOptions(rt.track).base);
    if (rt.tab) rt.tab.title = `${SoundPad.Instruments.presetOf(rt.track).name} · double-click to rename`;
    if (active === rt.track.id) renderPartBar();
    if (linesView) linesView.render();
    if (focusId === rt.track.id) renderDock();
    previewSound(rt);
  }

  async function renameTrack(trackId) {
    const rt = rtOf(trackId);
    if (!rt) return;
    const name = await UI.prompt(isLines() ? "Rename the line" : "Rename the track", rt.track.name, { ok: "Rename" });
    if (name === null) return;
    P.renameTrack(project, trackId, name);
    if (rt.tab) rt.tab.textContent = rt.track.name;
    if (rt.view) rt.view.refresh();
    if (linesView) linesView.render();
    renderPartBar();
    renderDock();
    history.check();
  }

  function deleteTrack(trackId = active) {
    const rt = rtOf(trackId);
    if (!rt) return;
    if (project.tracks.length <= 1) { say("A song keeps at least one track"); return; }
    const name = rt.track.name;
    P.deleteTrack(project, trackId);
    active = null;
    mountProject(project);
    history.check();
    UI.toast(`Deleted the track "${name}"`, { action: { label: "Undo", onClick: undo } });
  }

  function deleteLine(id) {
    const t = L.line(project, id);
    if (!t) return;
    if (project.tracks.length <= 1) { say("A song keeps at least one line"); return; }
    L.deleteLine(project, id);
    mountProject(project);
    history.check();
    UI.toast(`Deleted the line "${t.name}"`, { action: { label: "Undo", onClick: undo } });
  }

  /** Right-click a track tab (or More ▾): everything about the track and its open part. */
  function trackMenu(trackId) {
    const rt = rtOf(trackId);
    if (!rt) return [];
    const audio = rt.track.type === "audio";
    const part = audio ? null : P.currentPart(project, rt.track);
    const parts = audio ? [] : P.partsOf(project, trackId);
    return [
      { heading: `Part${part ? ` — ${part.name}` : ""}` },
      { label: "Rename part…", disabled: audio, onClick: () => renamePart(part.id) },
      { label: "Clear part (remove its notes)", disabled: audio || !part.notes.length, onClick: () => clearPart() },
      { label: "Delete part", danger: true, disabled: audio || parts.length <= 1, onClick: () => deletePart() },
      "-",
      { label: "Save part to the library…", disabled: audio || !part.notes.length, onClick: () => savePartToLibrary(rt) },
      { label: "Add a part from the library…", disabled: audio, onClick: () => showPane("parts") },
      { label: "Import MIDI file…", disabled: audio, onClick: async () => { const f = await pickFile(".mid,.midi,audio/midi"); if (f) importMidi(f, rt); } },
      { label: "Export part as MIDI file", disabled: audio || !part.notes.length, onClick: () => exportPartMidi(rt) },
      "-",
      { heading: `Track — ${rt.track.name}` },
      { label: "Rename track…", onClick: () => renameTrack(trackId) },
      { label: "Change sound…", hint: "browser", onClick: () => openSoundBrowser() },
      { label: "Delete track", danger: true, disabled: project.tracks.length <= 1, onClick: () => deleteTrack(trackId) },
    ];
  }

  tbPreset.addEventListener("change", () => changePreset(activeRt(), tbPreset.value));
  addTrackBtn.addEventListener("click", () => openSoundBrowser());
  pbMore.addEventListener("click", () => UI.menu(pbMore, trackMenu(active)));

  // --- Imports (samples, kits, impulse responses) ----------------------------

  /** Pick audio files (several / a folder) → onFiles(files), with errors in the status bar. */
  function pickAudio(opts, onFiles) {
    if (!SoundPad.Samples.available) { say(SoundPad.Store.isLocal ? "Samples need a folder to live in — open Sound Pad in Chrome or Edge" : "Samples need the local server — start Sound Pad with start.bat"); return; }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a";
    if (opts.multiple) input.multiple = true;
    if (opts.folder) input.webkitdirectory = true;
    input.addEventListener("change", async () => {
      const files = [...input.files];
      if (!files.length) return;
      say(`Importing ${files.length} file${files.length === 1 ? "" : "s"}…`);
      try { await onFiles(files); } catch (err) { say(`Import failed: ${err.message || err}`); }
      history.check();
    });
    input.click();
  }

  const importers = {
    sample: () => pickAudio({}, async ([file]) => {
      const [path] = await SoundPad.Samples.upload(file, "user");
      if (!path) throw new Error("not an audio file");
      addTrack({ type: "sampler", preset: path, name: SoundPad.Samples.label(path) });
      say(`Imported "${file.name}" — set its Root note in the Sound panel if it isn't a C`);
    }),
    kit: () => pickAudio({ folder: true }, async (files) => {
      const kit = ((files[0].webkitRelativePath || "").split("/")[0] || "Imported kit").slice(0, 60);
      // A pad recognized only from its folder ("Kick/01.wav") gets the pad in its name ("kick 01.wav"):
      // the kit is stored flat.
      const audio = [];
      files.filter((f) => SoundPad.Samples.AUDIO.test(f.name)).forEach((f) => {
        if (SoundPad.drumPadFor(f.name)) { audio.push(f); return; }
        const rel = (f.webkitRelativePath || "").split("/").slice(1, -1).join(" ");
        const pad = rel && SoundPad.drumPadFor(rel);
        if (pad) audio.push(new File([f], `${pad} ${f.name}`, { type: f.type }));
      });
      if (!audio.length) throw new Error("no drum samples recognized (name files kick, snare, hat…)");
      await SoundPad.Samples.upload(audio, `drums/${kit}`);
      const id = "smp:" + kit.replace(/[^\w .()+-]+/g, "_").trim();
      const found = SoundPad.DRUM_KITS.find((k) => k.id === id);
      addTrack({ type: "drums", preset: found ? found.id : "hard", name: "Drums" });
      const pads = found ? Object.keys(found.samples).length : 0;
      say(`Imported kit "${kit}": ${audio.length} samples on ${pads} pads (missing pads use the synth kit)`);
    }),
    cab: () => pickAudio({ multiple: true }, async (files) => {
      const paths = await SoundPad.Samples.upload(files, "ir/cab");
      say(`Imported ${paths.length} cabinet IR(s) — pick one in a guitar or bass track's Sound panel → Cabinet`);
      renderDock();
    }),
    reverb: () => pickAudio({ multiple: true }, async (files) => {
      const paths = await SoundPad.Samples.upload(files, "ir/reverb");
      say(`Imported ${paths.length} reverb IR(s) — pick one in Mixer → Reverb → Room`);
    }),
  };

  // --- The browser (left): sounds, parts library, saved songs ----------------------

  const browser = new SoundPad.Browser({
    soundsEl: $("soundsPane"),
    partsEl: $("partsPane"),
    onPreview: (item) => previewPreset(item),
    onAdd: (item) => addTrack(item),
    target: () => { const rt = rtOf(focusId); return rt ? { type: rt.track.type, name: rt.track.name, preset: rt.track.preset } : null; },
    onUse: (item) => { const rt = rtOf(focusId); if (rt && rt.track.type === item.type) { changePreset(rt, item.preset); history.check(); browser.noteUsed(item); say(`"${rt.track.name}" now plays ${item.name}`); } },
    importers,
    partTarget: () => {
      if (isLines()) { const row = linesView && linesView.selectedRow; return row && !row.audio ? { drums: row.drums, name: row.rt.track.name } : null; }
      const rt = activeRt();
      return rt && rt.track.type !== "audio" ? { drums: rt.track.type === "drums", name: rt.track.name } : null;
    },
    onInsertPart: (lib) => insertLibraryPart(lib),
    onPreviewPart: (lib) => previewLibraryPart(lib),
    onSavePart: () => (isLines() ? saveSelectionToLibrary() : savePartToLibrary(activeRt())),
  });

  new SoundPad.TabHelper($("tabPane"));       // guitar / bass tab → notes

  /** After a sample scan: sampled kits, sampler presets and IR lists follow the samples folder. */
  SoundPad.Samples.onScan(() => {
    SoundPad.registerSampleKits();
    SoundPad.refreshSamplerPresets();
    SoundPad.refreshCabOptions();
    browser.renderSounds();
  });

  // --- Parts (per track) --------------------------------------------

  /** Part bar: the active track's name, sound, and chips for its parts. */
  function renderPartBar() {
    const rt = activeRt();
    if (!rt || !rt.view) return;
    const track = rt.track;
    const parts = P.partsOf(project, track.id);

    tbNameEl.textContent = track.name;
    const def = SoundPad.Instruments.get(track.type);
    tbPreset.innerHTML = "";
    const grp = {};
    def.presets.forEach((pr) => {
      if (!grp[pr.category]) {
        grp[pr.category] = document.createElement("optgroup");
        grp[pr.category].label = pr.category;
        tbPreset.appendChild(grp[pr.category]);
      }
      const opt = document.createElement("option");
      opt.value = pr.id;
      opt.textContent = pr.name;
      grp[pr.category].appendChild(opt);
    });
    tbPreset.value = track.preset;
    tbPreset.classList.toggle("hidden", track.type === "audio");

    const audio = track.type === "audio";      // audio tracks have clips, not parts
    partBarEl.querySelectorAll(".pb-label, .pb-chips, #pbNew, #pbDup").forEach((el) => el.classList.toggle("hidden", audio));
    pbChipsEl.innerHTML = "";
    parts.forEach((part) => {
      const chip = document.createElement("button");
      chip.className = "chip" + (part.id === track.currentPartId ? " active" : "");
      chip.style.setProperty("--c", SoundPad.partColor(project, part.id));
      chip.textContent = part.name;
      chip.title = "Click to edit · double-click to rename · right-click for options";
      chip.addEventListener("click", () => selectPart(part.id));
      chip.addEventListener("dblclick", () => renamePart(part.id));
      chip.addEventListener("contextmenu", (e) => { e.preventDefault(); selectPart(part.id); UI.menu(e, trackMenu(active)); });
      pbChipsEl.appendChild(chip);
    });
  }

  /** Something changed which part the active track has open. */
  function partChanged() {
    activeRt().view.refresh();
    renderPartBar();
    player.sync();                              // the loop is now this part's length
    if (!engine.isPlaying) showPosition(null);  // its name is in the position box
  }

  function selectPart(partId) {
    P.setCurrentPart(project, active, partId);
    partChanged();
  }

  async function renamePart(partId) {
    const part = P.part(project, partId);
    const name = await UI.prompt("Rename the part", part.name, { ok: "Rename" });
    if (name === null) return;
    P.renamePart(project, partId, name);
    partChanged();
    history.check();
  }

  function deletePart() {
    const part = P.currentPart(project, activeRt().track);
    if (!P.deletePart(project, part.id)) { say("A track keeps at least one part"); return; }
    partChanged();
    history.check();
    UI.toast(`Deleted the part "${part.name}"`, { action: { label: "Undo", onClick: undo } });
  }

  function clearPart() {
    const rt = activeRt();
    if (!rt) return;
    const part = P.currentPart(project, rt.track);
    rt.view.clear();
    history.check();
    UI.toast(`Cleared "${part.name}"`, { action: { label: "Undo", onClick: undo } });
  }

  pbNew.addEventListener("click", () => { P.addPart(project, active); partChanged(); });
  pbDup.addEventListener("click", () => {
    P.duplicatePart(project, activeRt().track.currentPartId);
    partChanged();
  });

  // --- Song overview: click a section = loop it ---------------------------

  function loopSection(sec) {
    if (isLines()) {
      if (sec) { L.setLoop(project, sec.start, sec.end); L.setLoopOn(project, true); }
      else L.setLoopOn(project, false);
    } else if (sec) P.setLoop(project, sec.start, sec.end);
    else P.clearLoop(project);
    player.sync();
    if (linesView) linesView.render();
    if (songView && active === SONG) songView.render();
    history.check();
    say(sec ? `Looping "${sec.name}" (${L.fmtPos(sec.start)} → ${L.fmtPos(sec.end)}) — click outside the sections to play the whole song` : "Loop off — the whole song plays");
  }

  // --- Parts library + MIDI files -----------------------------------------------

  /** Ask for a file (accept = extensions) → the File, or null. */
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept;
      input.addEventListener("change", () => resolve(input.files[0] || null));
      input.click();
    });
  }

  async function savePartToLibrary(rt) {
    if (!rt || rt.track.type === "audio") return;
    const part = P.currentPart(project, rt.track);
    if (!part.notes.length) { say("This part is empty — nothing to keep"); return; }
    const name = await UI.prompt("Save to your parts library", part.name, { label: "Reuse it in any song: Browser → Parts.", ok: "Save" });
    if (name === null) return;
    try {
      const rec = await SoundPad.PartsLibrary.save({
        name, drums: rt.track.type === "drums", type: rt.track.type, preset: rt.track.preset,
        notes: part.notes, length: P.partLength(part), bpm: project.bpm,
      });
      browser.renderParts();
      UI.toast(`"${rec.name}" is in your parts library`);
    } catch (err) {
      say(`Saving to the library failed: ${err.message || err}`);
    }
  }

  function saveSelectionToLibrary() {
    if (linesView) return linesView.saveToLibrary().then(() => browser.renderParts());
  }

  /** A library part → a new part on the open track (Patterns), or pasted into the selected line (Lines). */
  function insertLibraryPart(lib) {
    if (isLines()) {
      if (!linesView.insertLibraryPart(lib)) say(lib.kind === "drums" ? "Select a drum line first" : "Select a line with notes (not drums) first");
      history.check();
      return;
    }
    const rt = activeRt();
    if (!rt || rt.track.type === "audio" || (rt.track.type === "drums") !== (lib.kind === "drums")) {
      say(lib.kind === "drums" ? "Open a drum track to add a drum part" : "Open an instrument track (not drums) to add this part");
      return;
    }
    const part = P.addPart(project, rt.track.id, P._uniqueName(project, rt.track.id, lib.name, false));
    part.notes = SoundPad.PartsLibrary.notesAt(lib).filter((n) => n.step < P.MAX_PART_STEPS);
    P.setPartLength(part, lib.length);
    partChanged();
    history.check();
    say(`Added "${part.name}" from the library — place it on the Song timeline`);
  }

  /** Hear a library part with the open track's / selected line's instrument (or a fitting preview sound). */
  async function previewLibraryPart(lib) {
    await engine.init();
    const drums = lib.kind === "drums";
    let inst = null, type;
    const rt = isLines() ? linesView && linesView.selectedRow && linesView.selectedRow.rt : activeRt();
    if (rt && rt.track.type !== "audio" && (rt.track.type === "drums") === drums) { inst = rt.instrument; type = rt.track.type; }
    if (!inst) {
      type = drums ? "drums" : lib.type && lib.type !== "drums" && lib.type !== "audio" ? lib.type : "synth";
      const preset = drums ? "hard" : lib.preset || "saw-lead";
      const key = `${type}|${preset}`;
      if (!previewInsts.has(key)) previewInsts.set(key, SoundPad.Instruments.get(type).create(engine, null, preset, {}));
      inst = previewInsts.get(key);
    }
    const sps = engine.secondsPerStep(), t0 = engine.ctx.currentTime + 0.05;
    SoundPad.Slides.flat(lib.notes.filter((n) => n.step < 64), sps, type)
      .forEach(({ note: n, art, dur }) => inst.trigger(n.key, t0 + n.step * sps, Math.max(0.05, dur), n.vel ?? SoundPad.DEFAULT_VEL, art));
  }

  function exportPartMidi(rt) {
    if (!rt || rt.track.type === "audio") return;
    const part = P.currentPart(project, rt.track);
    if (!part.notes.length) { say("This part is empty — nothing to export"); return; }
    const data = SoundPad.MidiFile.partToMidi(part, rt.track, project);
    SoundPad.Export.download(new Blob([data], { type: "audio/midi" }), `${part.name.replace(/[\\/:*?"<>|]+/g, "_")}.mid`);
    say(`Saved "${part.name}.mid"`);
  }

  /**
   * A MIDI file → notes. Lines: every MIDI track becomes a new line. Patterns: a single
   * track goes into a new part of the open track (if it fits: drums ↔ drums); otherwise
   * every MIDI track becomes a new track with its part placed at bar 1 on the Song timeline.
   */
  async function importMidi(file, rt = null) {
    let mf;
    try {
      mf = SoundPad.MidiFile.read(await file.arrayBuffer());
    } catch (err) {
      say(`Can't read "${file.name}": ${err.message || err}`);
      return;
    }
    if (!mf.tracks.length) { say(`"${file.name}" has no notes`); return; }
    const base = file.name.replace(/\.midi?$/i, "").slice(0, 30);
    // An empty song takes the file's tempo.
    const empty = isLines() ? !L.end(project) : !P.songEnd(project) && project.parts.every((x) => !x.notes.length);
    let tempoNote = "";
    if (mf.bpm && mf.bpm !== project.bpm) {
      if (empty) { engine.setBpm(mf.bpm); project.bpm = engine.bpm; bpmInput.value = engine.bpm; tempoNote = ` · tempo set to ${project.bpm} BPM`; }
      else tempoNote = ` · the file is at ${mf.bpm} BPM, the song stays at ${project.bpm}`;
    }
    const sound = (t) => SoundPad.MidiFile.soundFor(t.program, t.drums, t.name);
    // Notes outside the instrument's keyboard (its editor's range) move by octaves into it.
    const fit = (notes, track) => {
      const def = SoundPad.Instruments.get(track.type);
      const o = def.editorOptions ? def.editorOptions(track) : null;
      if (!o || track.type === "drums") return notes;
      return notes.map((n) => {
        let k = n.key;
        while (k < o.low) k += 12;
        while (k > o.high) k -= 12;
        return k === n.key ? n : { ...n, key: k };
      });
    };
    if (isLines()) {
      const room = L.MAX_LINES - project.tracks.length;
      const add = mf.tracks.slice(0, Math.max(0, room));
      add.forEach((t) => {
        const snd = sound(t);
        const line = L.addLine(project, snd.type, mf.tracks.length === 1 ? base : t.name, snd.preset);
        line.notes = fit(t.notes.filter((n) => n.step < L.MAX_STEPS), line);
      });
      mountProject(project, LINES);
      history.check();
      say(`Imported ${add.length} line${add.length === 1 ? "" : "s"} from "${file.name}"${add.length < mf.tracks.length ? ` (${mf.tracks.length - add.length} didn't fit — 32 lines max)` : ""}${tempoNote}`);
      return;
    }
    const fits = rt && rt.track.type !== "audio" && mf.tracks.length === 1 && (rt.track.type === "drums") === mf.tracks[0].drums;
    if (fits) {
      const t = mf.tracks[0];
      const part = P.addPart(project, rt.track.id, P._uniqueName(project, rt.track.id, base, false));
      part.notes = fit(t.notes.filter((n) => n.step < P.MAX_PART_STEPS), rt.track);
      partChanged();
      history.check();
      say(`Imported "${file.name}" as the part "${part.name}" (${part.notes.length} notes)${tempoNote}`);
      return;
    }
    const room = P.MAX_TRACKS - project.tracks.length;
    const add = mf.tracks.slice(0, Math.max(0, room));
    add.forEach((t) => {
      const snd = sound(t);
      const track = P.addTrack(project, snd.type, mf.tracks.length === 1 ? base : t.name, snd.preset);
      const part = P.currentPart(project, track);
      part.name = P._uniqueName(project, track.id, base, false);
      part.notes = fit(t.notes.filter((n) => n.step < P.MAX_PART_STEPS), track);
      P.addClip(project, part.id, 0);
    });
    mountProject(project, SONG);
    history.check();
    say(`Imported ${add.length} track${add.length === 1 ? "" : "s"} from "${file.name}" — placed at bar 1 on the Song timeline${tempoNote}`);
  }

  // --- Save / load ---------------------------------------------------

  /** What gets saved: a Lines project as its own kind of record; your own synth sounds travel along. */
  function currentRecord() {
    const rec = isLines() ? L.toRecord(project) : { ...project };
    rec.userPresets = SoundPad.SynthUser.usedBy(project);
    return rec;
  }

  const autoJson = () => JSON.stringify(isLines() ? L.toRecord(project) : project, (k, v) => (VIEW_KEYS.has(k) ? undefined : v));
  const dirty = () => !!project && autoJson() !== savedJson;

  let saving = false;
  async function saveCurrent(asName = null) {
    if (saving) return;                              // still asking (folder, overwrite…)
    saving = true;
    try { await doSave(asName); } finally { saving = false; }
  }

  async function doSave(asName) {
    const S = SoundPad.Store;
    project.name = (asName ?? seqNameInput.value ?? "").trim() || "Untitled song";
    if (S.isLocal && !S.canFolder) { saveSongFile(); return; }
    let record;
    try {
      const rec = currentRecord();
      try {
        record = await S.save(rec);
      } catch (err) {
        if (err.code !== "conflict") throw err;
        const when = new Date(err.existing.savedAt || 0).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
        const pick = await UI.choose(`"${rec.name}" is already in your folder`,
          `It was saved on ${when}, and it isn't the version you have open. Replace it, or keep both?`,
          [{ id: "over", label: "Replace it", danger: true }, { id: "copy", label: "Keep both", primary: true }]);
        if (!pick) { say("Not saved"); return; }
        if (pick === "copy") rec.name = project.name = await freeSongName(rec);
        record = await S.save(rec, { overwrite: pick === "over" });
      }
    } catch (err) {
      say(`Not saved: ${err.message || err}`);
      UI.toast(`Not saved: ${err.message || err}`, { kind: "warn" });
      return;
    }
    currentSeqId = record.id;
    seqNameInput.value = record.name;
    markAutosaved();
    savedJson = autoJson();
    SoundPad.Store.clearAutosave(mode);           // saved for real: nothing to restore
    UI.toast(`Saved "${record.name}"`);
    say(`Saved "${record.name}"${SoundPad.Store.folder ? ` in ${SoundPad.Store.folder}` : ""}`);
    renderLibrary();
  }

  /** "Riff" → "Riff (2)", the first name no saved song of this kind has. */
  async function freeSongName(rec) {
    const taken = new Set((await SoundPad.Store.all()).filter((s) => L.isLines(s) === L.isLines(rec)).map((s) => s.name));
    const base = rec.name.replace(/ \(\d+\)$/, "");
    let n = 2;
    while (taken.has(`${base} (${n})`)) n++;
    return `${base} (${n})`;
  }

  /** The song as one file in the downloads — to move it to another computer, or where there's no folder. */
  function saveSongFile() {
    const rec = currentRecord();
    rec.name = (seqNameInput.value || project.name || "").trim() || "Untitled song";
    const file = rec.name.replace(/[\\/:*?"<>|]+/g, "_") + ".json";
    SoundPad.Export.download(new Blob([JSON.stringify(rec, null, 2)], { type: "application/json" }), file);
    savedJson = autoJson();
    say(`Downloaded "${file}" — open it anywhere with File ▾ → Open song file… (recordings and samples aren't inside)`);
  }

  async function openSongFile() {
    const file = await pickFile(".json,application/json");
    if (!file) return;
    let rec = null;
    try { rec = JSON.parse(await file.text()); } catch { /* not JSON */ }
    if (!rec || !(L.isLines(rec) ? Array.isArray(rec.lines) : Array.isArray(rec.tracks) && Array.isArray(rec.parts))) {
      say(`"${file.name}" isn't a Sound Pad song`);
      return;
    }
    if (!(await okToLeave(`Open "${file.name}"?`))) return;
    openRecord(rec, null, rec.name || file.name.replace(/\.json$/i, ""));
    keepUnsaved();
    say(`Opened "${file.name}" — Save to keep it with your songs`);
  }

  /** The song just opened isn't saved anywhere yet: autosave it, and ask before replacing it. */
  function keepUnsaved() {
    savedJson = null;
    lastAuto[mode] = null;
  }

  async function okToLeave(title) {
    if (!dirty() || !(isLines() ? L.end(project) : P.songEnd(project) || project.parts.some((x) => x.notes.length))) return true;
    return UI.confirm(title, `"${seqNameInput.value || "This song"}" has changes that aren't saved.`, { ok: "Open", danger: true });
  }

  async function saveAs() {
    const name = await UI.prompt("Save as", (seqNameInput.value || project.name || "").trim(), { label: "A new name keeps the old song as it was.", ok: "Save" });
    if (name === null || !name.trim()) return;
    seqNameInput.value = name.trim();
    saveCurrent(name.trim());
  }

  // --- Autosave: the work in progress, every few seconds (in the storage folder) ----------

  const lastAuto = { patterns: null, lines: null };
  /** The open project as it is now counts as saved (a fresh / loaded / just-saved song needs no autosave). */
  function markAutosaved() { if (project) lastAuto[mode] = autoJson(); }

  function autosaveNow(beacon = false) {
    if (!project) return;
    const json = autoJson();
    if (json === lastAuto[mode]) return;
    lastAuto[mode] = json;
    const body = { record: currentRecord(), seqId: currentSeqId, name: seqNameInput.value };
    if (beacon && SoundPad.Store.useServer && navigator.sendBeacon) {
      navigator.sendBeacon("api/autosave", new Blob([JSON.stringify({ ...body, kind: mode })], { type: "text/plain" }));
    } else {
      SoundPad.Store.autosave(mode, body).catch(() => { lastAuto[mode] = null; });
    }
  }
  // Without the server the page can't be sure to finish a save while it closes, so the browser's
  // safety copy follows closely (Store passes it on to the folder at most every 8 s).
  let autoTick = 0;
  setInterval(() => { if (SoundPad.Store.isLocal || ++autoTick % 8 === 0) autosaveNow(); }, 1000);
  document.addEventListener("visibilitychange", () => { if (document.hidden && SoundPad.Store.isLocal) autosaveNow(); });
  window.addEventListener("beforeunload", () => autosaveNow(true));

  /** At start: unsaved work from last time (the newer of the two kinds) → a bar offering to restore it. */
  async function offerRestore() {
    const found = (await Promise.all(["patterns", "lines"].map((k) => SoundPad.Store.restore(k))))
      .filter((a) => a && a.record).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    const a = found[0];
    if (!a) return;
    const when = new Date(a.savedAt || Date.now());
    const lines = L.isLines(a.record);
    restoreText.textContent = `Unsaved work from ${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` +
      ` — "${a.name || a.record.name || "Untitled song"}" (${lines ? "Lines" : "Patterns"})`;
    restoreBar.classList.remove("hidden");
    $("restoreBtn").onclick = () => {
      restoreBar.classList.add("hidden");
      openRecord(a.record, a.seqId || null, a.name || a.record.name || "");
      SoundPad.Store.opened(a.seqId, a.base);     // the saved version this work started from
      keepUnsaved();
      say("Restored your unsaved work — Save to keep it");
    };
    $("restoreDiscard").onclick = () => {
      restoreBar.classList.add("hidden");
      ["patterns", "lines"].forEach((k) => SoundPad.Store.clearAutosave(k));
    };
  }

  /** File ▾ → New / template: a fresh song (the kind the template is), after asking if this one has unsaved changes. */
  async function newSong(tpl) {
    if (dirty() && (L.isLines(project) ? L.end(project) : P.songEnd(project) || project.parts.some((x) => x.notes.length))) {
      const ok = await UI.confirm("Start a new song?", `"${seqNameInput.value || "This song"}" has changes that aren't saved. Save it first if you want to keep them.`, { ok: "New song", danger: true });
      if (!ok) return;
    }
    const next = tpl.build();
    const kind = L.isLines(next) ? "lines" : "patterns";
    showStopped();
    if (kind !== mode) {
      history.check();
      parked[mode] = { project, seqId: currentSeqId, active, name: seqNameInput.value, history: history.park(), savedJson };
      parked[kind] = null;
    }
    mountProject(next, kind === "lines" ? LINES : next.timeline && next.timeline.clips.length ? SONG : "");
    history.reset();
    currentSeqId = null;
    seqNameInput.value = tpl.songName || "";
    savedJson = autoJson();
    markAutosaved();
    renderLibrary();
    say(tpl.hint || `New song: ${tpl.name}`);
  }

  /** True peak (linear) → "−1.1 dBTP". */
  const fmtTp = (tp) => (tp > 0 ? `${(20 * Math.log10(tp)).toFixed(1)} dBTP` : "−∞ dBTP");

  let exporting = false;
  /** Render the whole song offline and download it (fmt: wav16 | wav24 | mp3 | stems | midi). */
  async function exportSong(fmt) {
    if (exporting) return;
    if (isLines() ? !L.end(project) : !P.songEnd(project)) {
      say(isLines() ? "Nothing to export yet — write some notes in the lines first" : "Nothing to export yet — place parts on the Song timeline first");
      return;
    }
    const safe = (s) => s.replace(/[\\/:*?"<>|]+/g, "_");
    const name = safe((seqNameInput.value || project.name || "").trim() || "Sound Pad song");
    exporting = true;
    fileBtn.textContent = "Rendering…";
    fileBtn.disabled = true;
    await new Promise((r) => setTimeout(r, 0));
    try {
      if (fmt === "midi") {
        const data = SoundPad.MidiFile.fromProject(project);
        SoundPad.Export.download(new Blob([data], { type: "audio/midi" }), `${name}.mid`);
        say(`Exported "${name}.mid" — every track's notes (drums on channel 10), tempo and time signature`);
        return;
      }
      if (fmt === "stems") {
        const stems = await SoundPad.Export.stems(project, {
          bits: 24,
          onProgress: (i, n, track) => say(`Rendering stem ${i + 1} / ${n}: ${track}…`),
        });
        // One download per stem (the browser may ask once to allow several files).
        for (const st of stems) {
          SoundPad.Export.download(st.blob, `${name} - ${safe(st.name)}.wav`);
          await new Promise((r) => setTimeout(r, 350));
        }
        say(`Exported ${stems.length} stems (24-bit, same length — drop them in at 0:00)`);
        return;
      }
      if (fmt === "mp3") {
        say("Rendering and encoding MP3…");
        const r = await SoundPad.Export.mp3(project, { kbps: 320 });
        SoundPad.Export.download(r.blob, `${name}.mp3`);
        const m = Math.floor(r.seconds / 60), s = Math.round(r.seconds % 60);
        say(`Exported "${name}.mp3" (320 kbps) · ${m}:${String(s).padStart(2, "0")} · ${Number.isFinite(r.lufs) ? r.lufs.toFixed(1) + " LUFS" : "silent"} · true peak ${fmtTp(r.truePeak)} · ${(r.blob.size / 1048576).toFixed(1)} MB`);
        return;
      }
      say("Rendering…");
      const bits = fmt === "wav24" ? 24 : 16;
      const { blob, seconds, truePeak, lufs } = await SoundPad.Export.wav(project, { bits });
      SoundPad.Export.download(blob, `${name}.wav`);
      const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
      const lu = Number.isFinite(lufs) ? `${lufs.toFixed(1)} LUFS` : "silent";
      say(`Exported "${name}.wav" (${bits}-bit) · ${m}:${String(s).padStart(2, "0")} · ${lu} · true peak ${fmtTp(truePeak)}`);
      UI.toast(`Exported "${name}.wav" · ${lu}`);
    } catch (err) {
      say(`Export failed: ${err.message || err}`);
      console.error(err);
    } finally {
      exporting = false;
      fileBtn.textContent = "File ▾";
      fileBtn.disabled = false;
    }
  }

  async function loadSequence(id) {
    const rec = await SoundPad.Store.get(id);
    if (!rec) return;
    if (!(await okToLeave(`Open "${rec.name}"?`))) return;
    openRecord(rec, rec.id, rec.name);
    SoundPad.Store.opened(rec.id, rec.savedAt);
    say(`Opened "${rec.name}"`);
  }

  /** Open a saved (or autosaved) record; the other kind switches mode — what you had open there stays parked. */
  function openRecord(rec, seqId, name) {
    SoundPad.SynthUser.register(Object.values(rec.userPresets || {}));   // the song's own sounds
    const kind = L.isLines(rec) ? "lines" : "patterns";
    if (kind !== mode) {
      showStopped();
      history.check();
      parked[mode] = { project, seqId: currentSeqId, active, name: seqNameInput.value, history: history.park(), savedJson };
      parked[kind] = null;
    }
    mountProject(kind === "lines" ? L.fromRecord(rec) : P.fromRecord(rec), kind !== mode ? (kind === "lines" ? LINES : "") : undefined);
    history.reset();          // a loaded song starts with a clean history
    currentSeqId = seqId;
    seqNameInput.value = name || project.name;
    markAutosaved();
    savedJson = autoJson();
    browser.renderSounds();
    renderLibrary();
  }

  async function deleteSequence(rec) {
    const ok = await UI.confirm(`Delete "${rec.name}"?`, "The saved song file is removed from the storage folder. This can't be undone.", { ok: "Delete", danger: true });
    if (!ok) return;
    try { await SoundPad.Store.remove(rec.id); } catch (err) { say(`Not deleted: ${err.message || err}`); return; }
    if (currentSeqId === rec.id) currentSeqId = null;
    Object.values(parked).forEach((w) => { if (w && w.seqId === rec.id) w.seqId = null; });
    renderLibrary();
    say(`Deleted "${rec.name}"`);
  }

  async function renderLibrary() {
    const list = await SoundPad.Store.all();
    libListEl.innerHTML = "";

    if (!list.length) {
      const empty = document.createElement("li");
      empty.className = "lib-empty";
      empty.textContent = SoundPad.Store.isLocal && SoundPad.Store.waiting
        ? "Reconnect your folder to see your songs."
        : "No saved songs yet — make something and press Save (Ctrl+S).";
      libListEl.appendChild(empty);
      return;
    }

    list.forEach((rec) => {
      const li = document.createElement("li");
      li.className = "lib-item" + (rec.id === currentSeqId ? " current" : "");

      const name = document.createElement("span");
      name.className = "name";
      name.textContent = rec.name;
      name.title = `${rec.name} — double-click to open`;

      const lines = L.isLines(rec);
      const kind = document.createElement("span");
      kind.className = "kind " + (lines ? "lines" : "patterns");
      kind.textContent = lines ? "Lines" : "Patterns";
      kind.title = lines ? "Every instrument as one line" : "Parts arranged on the Song timeline";

      const meta = document.createElement("span");
      meta.className = "meta";
      if (lines) {
        const ls = Array.isArray(rec.lines) ? rec.lines : [];
        meta.textContent = `${rec.bpm} BPM · ${ls.length} lines`;
      } else {
        const tracks = Array.isArray(rec.tracks) ? rec.tracks.length : 0;
        meta.textContent = `${rec.bpm} BPM · ${tracks} tracks`;
      }

      const loadBtn = document.createElement("button");
      loadBtn.className = "load";
      loadBtn.textContent = "Open";
      loadBtn.addEventListener("click", () => loadSequence(rec.id));

      const delBtn = document.createElement("button");
      delBtn.className = "del";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteSequence(rec));

      li.addEventListener("dblclick", () => loadSequence(rec.id));
      li.append(name, kind, meta, loadBtn, delBtn);
      libListEl.appendChild(li);
    });
  }

  // --- File menu --------------------------------------------------------------

  function fileMenu() {
    const T = SoundPad.Templates;
    return [
      { heading: "New song" },
      ...T.list.map((t) => ({ label: t.name, hint: t.kind === "lines" ? "Lines" : "Patterns", title: t.desc, onClick: () => newSong(t) })),
      "-",
      { label: "Open…", hint: "Browser → Songs", onClick: () => showPane("songs") },
      { label: "Save", hint: "Ctrl+S", onClick: () => saveCurrent() },
      { label: "Save as…", onClick: () => saveAs() },
      { label: "Open song file…", hint: "from another computer", onClick: () => openSongFile() },
      { label: "Download song file", hint: ".json", onClick: () => saveSongFile() },
      "-",
      { label: "Export", sub: [
        { label: "WAV 16-bit", hint: "release", onClick: () => exportSong("wav16") },
        { label: "WAV 24-bit", hint: "mastering", onClick: () => exportSong("wav24") },
        { label: "MP3 320 kbps", hint: "sharing", onClick: () => exportSong("mp3") },
        { label: "Stems", hint: "one WAV per track", onClick: () => exportSong("stems") },
        { label: "MIDI file", hint: "the notes", onClick: () => exportSong("midi") },
      ] },
      { label: "Import MIDI file…", onClick: async () => { const f = await pickFile(".mid,.midi,audio/midi"); if (f) importMidi(f, activeRt()); } },
      { label: "Import audio", sub: [
        { label: "Sample → Sampler track…", onClick: importers.sample },
        { label: "Drum kit folder…", onClick: importers.kit },
        { label: "Cabinet IR…", onClick: importers.cab },
        { label: "Reverb IR…", onClick: importers.reverb },
      ] },
      "-",
      { label: isLines() ? "Convert to Patterns song…" : "Convert to Lines song…", onClick: () => convertProject() },
      { label: "Storage folder…", disabled: !SoundPad.Store.useServer && !SoundPad.Store.canFolder, onClick: () => chooseFolder() },
      { label: "Recording latency…", onClick: () => audioRec.settings() },
      "-",
      { label: "Show hints in the editors", checked: document.body.classList.contains("show-hints"), onClick: () => {
        document.body.classList.toggle("show-hints");
        store("soundpad.hints", document.body.classList.contains("show-hints") ? "1" : "0");
      } },
      { label: "UI size: automatic for this screen", onClick: () => { UI.setScale(UI.autoScale(), false); store(UI.KEY, "auto"); } },
    ];
  }
  fileBtn.addEventListener("click", () => UI.menu(fileBtn, fileMenu()));
  if (load("soundpad.hints", "0") === "1") document.body.classList.add("show-hints");

  // --- Playhead + position (decoupled from audio clock) --------------

  /** "Song · Bar 5 · 2" or "Drums 1 · Bar 2 · 3" (the looping part) from the player's info (null = stopped). */
  function showPosition(info) {
    const song = player.whole;
    let step;
    if (info) step = info.songStep >= 0 ? info.songStep : info.step;
    else if (!song) step = 0;
    else step = (isLines() ? L.range(project) : P.songRange(project)).start;
    const bar = Math.floor(step / P.BAR) + 1;
    const beat = Math.floor((step % P.BAR) / SoundPad.Meter.beat) + 1;
    const what = isLines() ? "Lines" : song ? "Song" : player.patternPart()?.name || "Part";
    posEl.textContent = `${what} · ${bar} · ${beat}`;
    posEl.title = isLines() ? "Playing every line together · bar · beat" : song ? "Playing the whole song · bar · beat" : `Playing only "${what}" (this track's open part) · bar · beat`;
  }

  function clearPlayheads() {
    rts.forEach((rt) => { if (rt.view) rt.view.clearPlayhead(); });
    if (songView) songView.clearPlayhead();
    if (linesView) linesView.clearPlayhead();
    showPosition(null);
  }

  let lastInfo = null;
  function drawLoop() {
    requestAnimationFrame(drawLoop);
    if (!engine.isPlaying) { lastInfo = null; overview.tick(null); return; }
    const now = engine.ctx.currentTime;
    let item = null;
    while (engine.drawQueue.length && engine.drawQueue[0].time <= now) item = engine.drawQueue.shift();
    if (item && item.info) lastInfo = item.info;
    overview.tick(player.whole ? lastInfo : null);
    if (!item || !item.info) return;
    const { songStep, locals } = item.info;
    // Each editor lights up its own position (or nothing if its part isn't playing).
    rts.forEach((rt) => { if (rt.view) rt.view.highlightColumn(locals[rt.track.id] ?? -1); });
    if (songView) songView.setPlayhead(songStep);
    if (linesView) linesView.setPlayhead(songStep);
    showPosition(item.info);
  }

  // --- Events --------------------------------------------------------

  playBtn.addEventListener("click", togglePlay);
  recBtn.addEventListener("click", toggleRecord);
  songTab.addEventListener("click", () => setActive(SONG));
  mixerTab.addEventListener("click", () => setActive(MIXER));
  linesTab.addEventListener("click", () => setActive(LINES));
  modeBtns.forEach((b) => b.addEventListener("click", () => switchMode(b.dataset.mode)));

  bpmInput.addEventListener("change", () => {
    engine.setBpm(parseInt(bpmInput.value, 10));
    bpmInput.value = engine.bpm;
    project.bpm = engine.bpm;
  });
  meterInput.addEventListener("change", () => {
    const m = SoundPad.Meter.parse(meterInput.value);
    if (!m) { meterInput.value = SoundPad.Meter.label(); say("Time signature: like 4/4, 3/4, 6/8, 7/8, 5/4 (bottom number 2, 4, 8 or 16)"); return; }
    showStopped();
    project.meter = m;
    mountProject(project);                   // every grid / ruler redraws with the new bar length
    history.check();
    say(`Time signature ${SoundPad.Meter.label()}: a bar is ${SoundPad.Meter.bar} sixteenths — notes stay where they are`);
  });
  swingInput.addEventListener("change", () => {
    project.swing = P.clampSwing(swingInput.value);
    swingInput.value = project.swing;
  });
  volumeInput.addEventListener("input", () => engine.setVolume(parseFloat(volumeInput.value)));

  saveBtn.addEventListener("click", () => saveCurrent());
  seqNameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); saveCurrent(); seqNameInput.blur(); } });

  document.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    // App shortcuts that work everywhere (also while typing a name).
    if (mod && k === "s") { e.preventDefault(); saveCurrent(); return; }
    if (mod && (k === "=" || k === "+")) { e.preventDefault(); UI.step(1); return; }
    if (mod && k === "-") { e.preventDefault(); UI.step(-1); return; }
    if (mod && k === "0") { e.preventDefault(); UI.setScale(UI.autoScale(), false); store(UI.KEY, "auto"); return; }
    if (e.repeat || ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
    if (document.querySelector(".ui-modal")) return;        // a dialog is open
    if (mod && k === "b") { e.preventDefault(); toggleSidebar(); return; }
    if (mod && k === "p") { e.preventDefault(); toggleDock(); return; }
    if (k === "f1" || (e.key === "?" && !mod)) { e.preventDefault(); UI.help(); return; }
    // Ctrl / Cmd combinations are editing shortcuts (Lines: copy / paste…) — never play, record or notes.
    if (mod) {
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); return; }
      if (active === LINES && linesView.handleKey(k, e)) e.preventDefault();
      return;
    }
    if (k === " ") { e.preventDefault(); togglePlay(); return; }
    if (k === "r") { toggleRecord(); return; }
    if (active === LINES) { if (linesView.handleKey(k, e)) e.preventDefault(); return; }
    const rt = activeRt();
    if (rt && rt.view.handleKey(k)) e.preventDefault();
  });

  // --- Init ----------------------------------------------------------

  // Read-only handle for debugging in the browser console.
  SoundPad.app = {
    get project() { return project; },
    get songView() { return songView; },
    get linesView() { return linesView; },
    get mode() { return mode; },
    switchMode,
    get mixerView() { return mixerView; },
    checkpoint: () => history.check(),         // record an undo step after an async edit (imports…)
    undo: () => undo(),
    midi: { note: (k, v) => midiNote(k, v), off: (k) => midiNoteOff(k) },
    finishTake,
    importMidi: (file, trackId) => importMidi(file, trackId ? rtOf(trackId) : activeRt()),
    autosaveNow: () => autosaveNow(),
    save: () => saveCurrent(),
    newSong: (id) => newSong(SoundPad.Templates.list.find((t) => t.id === id)),
    setFocus: (id) => setFocus(id),
    showDockTab,
    get focusId() { return focusId; },
    get overview() { return overview; },
    get browser() { return browser; },
    get tracks() { return rts; },
    player,
    engine,
  };

  function showStoreNote() {
    storeNoteEl.textContent = SoundPad.Store.backendLabel();
    const S = SoundPad.Store;
    storeNoteEl.classList.toggle("warn", !S.useServer && !S.local);
    folderBtn.disabled = !S.useServer && !S.canFolder;
    folderBtn.textContent = S.isLocal ? (S.local ? "📁 Change folder…" : "📁 Choose folder…") : "📁 Storage folder…";
    folderBtn.title = S.useServer || S.canFolder
      ? "Where songs, the parts library, your sounds, samples and the autosave are kept — pick any folder on this computer"
      : S.isLocal ? "Folders need Chrome or Edge" : "Start Sound Pad with start.bat to save files in a folder you choose";
    folderBar.classList.toggle("hidden", !S.waiting);
    if (S.waiting) folderBarText.textContent = `Your folder "${S.waiting.label}" isn't connected — the browser needs your OK to open it`;
  }

  // --- The folder on this computer (web page without the server) -----------------------

  /** Another folder is in use (or the old one is back): everything that comes from it again. */
  async function folderChanged() {
    showStoreNote();
    SoundPad.Samples.reset();
    await Promise.all([SoundPad.Samples.scan(), SoundPad.SynthUser.load().catch(() => {})]);
    browser.renderSounds();
    browser.renderParts();
    renderLibrary();
  }

  /** The open song uses files from the folder: build its instruments again so they are heard. */
  function reloadSamples() {
    const json = autoJson();
    if (!json.includes('"smp:') && !SoundPad.Samples.files.some((f) => json.includes(JSON.stringify(f)))) return;
    showStopped();
    mountProject(project);
  }

  /** Pick a folder in the browser's dialog and use it → true if one is in use now. */
  async function pickFolder() {
    const S = SoundPad.Store, old = S.local;
    const next = await S.pick();
    if (!next) return false;
    if (old && (await old.handle.isSameEntry(next.folder.handle))) { say(`Already saving to "${S.folder}"`); return true; }
    const copy = !!old && (await UI.confirm("Copy what you have?", `Copy your songs, parts, sounds and samples from "${S.folder}" into "${next.label}" too? Nothing already there is overwritten, and the old folder stays as it is.`, { ok: "Copy", cancel: "Don't copy" }));
    if (copy) { say("Copying…"); await old.copyTo(next.folder); }
    await S.use(next);
    await folderChanged();
    UI.toast(`Everything you save goes to "${S.folder}" now`);
    say(`Saving to "${S.folder}"${copy ? " (copied what you had)" : ""}`);
    return true;
  }

  /** Reopen the remembered folder → true if it worked. */
  async function reconnectFolder() {
    const S = SoundPad.Store;
    try {
      if (!(await S.reconnect())) { say("The folder wasn't opened — allow access to use it"); return false; }
    } catch (err) {
      console.warn("[Sound Pad folder]", err);
      say(`"${S.waiting ? S.waiting.label : "The folder"}" can't be opened — was it moved, or is its drive unplugged? Choose another… to pick it again`);
      return false;
    }
    await folderChanged();
    say(`Connected to "${S.folder}"`);
    return true;
  }

  /** Something has to be saved but no folder is connected (Store calls this once at a time). */
  let asking = null;
  function askFolder() {
    if (!asking) asking = (async () => {
      if (SoundPad.Store.waiting && (await reconnectFolder())) return true;
      const ok = await UI.confirm("Where should your songs live?",
        "Pick one folder on this computer, for example in Documents or OneDrive. Everything Sound Pad makes stays inside it. If the folder already has other files in it, a “Sound Pad” folder is created there.",
        { ok: "Choose folder…" });
      return ok && pickFolder();
    })().finally(() => { asking = null; });
    return asking;
  }
  SoundPad.Store.askFolder = askFolder;
  SoundPad.Store.onLost = () => { showStoreNote(); UI.toast("Your folder can't be reached any more — reconnect it to save", { kind: "warn", timeout: 10000 }); };

  $("folderReconnect").addEventListener("click", async () => {
    if (!(await reconnectFolder())) return;
    reloadSamples();
    if (!dirty()) offerRestore();
  });
  $("folderOther").addEventListener("click", () => chooseFolder());

  showStoreNote();

  /** Pick another storage folder (with the server: a path typed in — the browser can't hand out folder paths). */
  async function chooseFolder() {
    if (SoundPad.Store.isLocal) {
      try { if (await pickFolder()) reloadSamples(); } catch (err) { say(`Couldn't use that folder: ${err.message || err}`); }
      return;
    }
    const cur = SoundPad.Store.folder || "";
    const next = await UI.prompt("Storage folder", cur, {
      label: "A full path on this computer, e.g. D:\\Music\\Sound Pad. Songs, the parts library, your synth sounds, samples and the autosave go there (it's created if needed). Empty = the app's own folder.",
      ok: "Use this folder",
    });
    if (next === null || next.trim() === cur) return;
    const copy = await UI.confirm("Copy what you have?", "Copy your saved songs, parts, sounds and samples into the new folder too? Nothing already there is overwritten.", { ok: "Copy", cancel: "Don't copy" });
    try {
      const st = await SoundPad.Store.setFolder(next.trim(), copy);
      await Promise.all([SoundPad.Samples.scan(), SoundPad.SynthUser.load().catch(() => {})]);
      showStoreNote();
      renderLibrary();
      browser.renderParts();
      say(`Saving everything in ${st.folder} now${copy ? " (copied what you had)" : ""}`);
    } catch (err) {
      say(`Couldn't use that folder: ${err.message || err}`);
    }
  }
  folderBtn.addEventListener("click", chooseFolder);
  engine.setVolume(parseFloat(volumeInput.value));
  undoBtn.addEventListener("click", undo);
  redoBtn.addEventListener("click", redo);

  // --- MIDI keyboard ---------------------------------------------------
  /** A MIDI note → the open editor (the selected line, or the open track). Drums: General MIDI map. */
  function midiNote(key, vel) {
    if (recordArmed) setTimeout(() => history.check(), 50);   // recorded notes → undoable (no DOM event fires)
    const gm = SoundPad.Midi.GM_DRUMS[key];
    const t0 = engine.ctx ? engine.ctx.currentTime : 0;
    const hold = (p) => Promise.resolve(p).then((note) => { if (note) midiHeld.set(key, { note, t0 }); });
    if (active === LINES && linesView) {
      const row = linesView.selectedRow;
      if (!row) return;
      if (row.drums) { if (gm) linesView.playLive(row, gm, vel); }
      else hold(linesView.playLive(row, key, vel));
      return;
    }
    const rt = activeRt();
    if (!rt || !rt.view) return;
    if (rt.track.type === "drums") { if (gm) rt.view.playLive(gm); }
    else hold(rt.view.playLive(key, vel));
  }

  /** Recorded MIDI notes being held: key → { note, t0 }. Note-off = the note's real length. */
  const midiHeld = new Map();
  function midiNoteOff(key) {
    const h = midiHeld.get(key);
    if (!h) return;
    midiHeld.delete(key);
    const steps = (engine.ctx.currentTime - h.t0) / engine.stepDuration(0);
    h.note.len = Math.max(1, Math.round(steps));
    if (linesView) linesView._drawAll();
    const rt = activeRt();
    if (rt && rt.view && rt.view.refresh) rt.view.refresh();
    setTimeout(() => history.check(), 0);
  }
  const midiBtn = $("midiBtn");
  const showMidi = (names) => {
    midiBtn.classList.toggle("on", names.length > 0);
    midiBtn.title = names.length ? `MIDI: ${names.join(", ")}` : "MIDI connected, but no device is plugged in";
  };
  midiBtn.addEventListener("click", async () => {
    try {
      await engine.init();
      SoundPad.Midi.onDevices = showMidi;
      SoundPad.Midi.onNoteOff = midiNoteOff;
      const names = await SoundPad.Midi.connect(midiNote);
      showMidi(names);
      say(names.length
        ? `MIDI: ${names.join(", ")} — it plays the open line / track (● records it)`
        : "MIDI is on — plug in a keyboard (it's picked up automatically)");
    } catch (err) {
      say(`MIDI unavailable: ${err.message || err}`);
    }
  });
  if (!SoundPad.Midi.supported) midiBtn.disabled = true;

  // Where things are saved, your own sounds and the sample folders first (sampled kits,
  // sampler presets, IRs), so songs that use them load right.
  SoundPad.Store.init().then(() => Promise.all([SoundPad.SynthUser.load().catch(() => {}), SoundPad.Samples.scan()])).then(() => {
    showStoreNote();
    SoundPad.Reference.restore();
    mountProject(P.create());
    history.reset();
    markAutosaved();
    savedJson = autoJson();
    browser.renderSounds();
    browser.renderParts();
    renderLibrary();
    drawLoop();
    offerRestore();
  });
})();
