/* ------------------------------------------------------------------
 * Sound Pad — App orchestrator
 * Owns the current Project and wires it to audio + UI:
 *   • for every track: a Channel (mixer strip: EQ, comp, chorus, sidechain,
 *     fader, pan, sends), an Instrument (from the registry) and an editor
 *     view, plus a tab in the top bar
 *   • "+ Add track", and the track bar (sound / rename / delete track)
 *   • the Song tab (timeline) and the Mixer tab. What plays follows the open
 *     tab: a track tab loops only its open part, Song / Mixer play the song
 *   • WAV export of the song
 *   • the shared transport (play / record / tempo / volume / position)
 *   • parts bar, save / load, keyboard routing, playhead drawing
 * The Player decides what to play on each step; views only edit data.
 *
 * Two kinds of projects, picked with the Patterns | Lines switch:
 *   Patterns — tracks with parts, arranged on the Song timeline (above)
 *   Lines    — every instrument is one line of notes on one timeline
 *              (SoundPad.Lines + LinesView): tabs Lines + Mixer, saved as
 *              its own kind of record
 * Each mode keeps its open project in memory, so switching loses nothing.
 * ------------------------------------------------------------------ */
(function () {
  const P = SoundPad.Project;
  const L = SoundPad.Lines;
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
  let recordArmed = false;
  let currentSeqId = null;
  let mode = "patterns";      // "patterns" | "lines" — the kind of the open project
  // The project each mode had open when you switched away: { project, seqId, active, name }.
  const parked = { patterns: null, lines: null };

  const isLines = () => mode === "lines";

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
    if (history.undo()) statusHint.textContent = "Undone (Ctrl+Y redoes)";
  }
  function redo() {
    if (history.redo()) statusHint.textContent = "Redone";
  }

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const playBtn = $("playBtn");
  const recBtn = $("recBtn");
  const clearBtn = $("clearBtn");
  const bpmInput = $("bpm");
  const swingInput = $("swing");
  const meterInput = $("meter");
  const volumeInput = $("volume");
  const statusHint = $("statusHint");
  const posEl = $("position");
  const seqNameInput = $("seqName");
  const saveBtn = $("saveBtn");
  const libListEl = $("libList");
  const storeNoteEl = $("storeNote");
  const tabsEl = $("trackTabs");
  const songTab = $("songTab");
  const mixerTab = $("mixerTab");
  const viewsEl = $("views");
  const songRoot = $("songView");
  const mixerRoot = $("mixerView");
  const exportBtn = $("exportBtn");
  const exportFmt = $("exportFmt");
  const stageEl = $("stage");
  const partBarEl = $("partBar");
  const pbTrackEl = $("pbTrack");
  const pbChipsEl = $("pbChips");
  const pbNew = $("pbNew");
  const pbDup = $("pbDup");
  const pbRename = $("pbRename");
  const pbDelete = $("pbDelete");
  const tbNameEl = $("tbName");
  const tbPreset = $("tbPreset");
  const tbRename = $("tbRename");
  const tbDelete = $("tbDelete");
  const addTrackBtn = $("addTrackBtn");
  const addMenu = $("addMenu");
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
  const pbToLib = $("pbToLib");
  const pbFromLib = $("pbFromLib");
  const pbMidiIn = $("pbMidiIn");
  const pbMidiOut = $("pbMidiOut");
  // The whole song at a glance under the transport: length, sections, playhead, loudness.
  const overview = new SoundPad.SongOverview($("songBar"), { engine, onLoop: (sec) => loopSection(sec) });

  const IDLE_HINT = "▶ / Space plays the open tab: a track's part, or the whole song";
  const LINES_HINT = "▶ / Space plays every line together · the keyboard plays the selected line";

  const rtOf = (trackId) => rts.find((rt) => rt.track.id === trackId);
  const activeRt = () => rtOf(active);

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

      // Instruments with adjustable sound get a "Sound controls" panel above the editor.
      let panel = null;
      if (def.params || def.paramsFor) {
        const host = document.createElement("section");
        root.appendChild(host);
        panel = new SoundPad.ParamPanel(host, {
          ...SoundPad.ParamPanel.optionsFor(def, track.type),
          schema: () => SoundPad.Instruments.paramsOf(track),
          values: () => def.effectiveParams(track),
          edited: () => Object.keys(track.params).length > 0,
          onChange: (id, value, commit) => {
            P.setTrackParam(project, track.id, id, value);
            instrument.setParams(track.params);
            if (commit) { panel.render(); previewSound(rtOf(track.id)); }
          },
          onReset: () => {
            P.resetTrackParams(project, track.id);
            instrument.setParams(track.params);
            panel.render();
            previewSound(rtOf(track.id));
          },
          actions: def.panelActions ? def.panelActions(track, (id) => presetSaved(track.id, id)) : [],
          onDefault: (id) => {
            const { [id]: _, ...rest } = track.params;
            track.params = rest;
            instrument.setParams(track.params);
            panel.render();
          },
        });
        panel.render();
      }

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
      tab.title = `${SoundPad.Instruments.presetOf(track).name} · double-click to rename`;
      tab.addEventListener("click", () => setActive(track.id));
      tab.addEventListener("dblclick", () => renameTrack(track.id));
      tabsEl.appendChild(tab);

      return { track, channel, instrument, view, root, tab, panel };
    });

    songView = new SoundPad.SongView({
      root: songRoot,
      project,
      tracks: rts,
      onOpenPart: openPart,
      onPickPart: (trackId) => rtOf(trackId).view.refresh(),
      onConvert: convertProject,
      onArranged: () => player.sync(),
    });
    songView.build();

    mixerView = new SoundPad.MixerView({
      root: mixerRoot,
      project,
      tracks: rts,
      groups,
      engine,
      onChange: () => {},     // mute / solo: the Song lanes re-read them when shown
      onRebuild: () => mountProject(project, MIXER),   // a bus was added / deleted
    });
    mixerView.build();

    player.setProject(project, rts, groups);
    clearPlayheads();
    addTrackBtn.disabled = project.tracks.length >= P.MAX_TRACKS;

    if (prevActive === SONG || prevActive === MIXER) return setActive(prevActive);
    const keep = rtOf(prevActive) || rts.find((rt) => rt.track.type === prevType) || rts[0];
    setActive(keep.track.id);
  }

  /** A Lines project: a Channel + instrument per line, the Lines view and the Mixer. */
  function mountLines(prevActive) {
    rts = project.tracks.map((track) => {
      const def = SoundPad.Instruments.get(track.type);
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
      onAddLine: () => toggleAddMenu(true),
      onDeleteLine: (id) => {
        L.deleteLine(project, id);
        mountProject(project);
      },
      onConvert: convertProject,
      onPresetSaved: presetSaved,
      onImportMidi: async () => { const f = await pickFile(".mid,.midi,audio/midi"); if (f) importMidi(f); },
    });
    linesView.build();

    mixerView = new SoundPad.MixerView({ root: mixerRoot, project, tracks: rts, groups, engine, onChange: () => {}, onRebuild: () => mountProject(project, MIXER) });
    mixerView.build();

    player.setProject(project, rts, groups);
    clearPlayheads();
    addTrackBtn.disabled = project.tracks.length >= L.MAX_LINES;
    setActive(prevActive === MIXER ? MIXER : LINES);
  }

  /** Top bar for the open project's kind: track tabs + Song (Patterns), or the Lines tab (Lines). */
  function applyModeChrome() {
    const lines = isLines();
    modeBtns.forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    tabsEl.classList.toggle("hidden", lines);
    songTab.classList.toggle("hidden", lines);
    linesTab.classList.toggle("hidden", !lines);
    addTrackBtn.textContent = lines ? "+ Add line" : "+ Add track";
    addTrackBtn.title = lines ? "Add an instrument line" : "Add an instrument track";
  }

  /**
   * Patterns ⇄ Lines. The project you leave stays open in the background
   * (with its name, saved-file link and tab), so coming back loses nothing.
   */
  function switchMode(next) {
    if (next === mode) return;
    showStopped();
    toggleAddMenu(false);
    history.check();
    parked[mode] = { project, seqId: currentSeqId, active, name: seqNameInput.value, history: history.park() };
    const back = parked[next];
    parked[next] = null;
    currentSeqId = back ? back.seqId : null;
    seqNameInput.value = back ? back.name : "";
    if (back) mountProject(back.project, back.active);
    else mountProject(next === "lines" ? L.create() : P.create(), next === "lines" ? LINES : "");
    history.unpark(back && back.history);
    renderLibrary();
  }

  /**
   * Lines → Patterns (sections become parts, repeats share a part) or
   * Patterns → Lines (every clip written out). The result opens in the other
   * mode as a new, unsaved song; the one you converted stays as it was.
   */
  function convertProject() {
    const toPatterns = isLines();
    const other = toPatterns ? "patterns" : "lines";
    const msg = toPatterns
      ? "Make a Patterns song from this one? Each section (between markers, or every 4 bars) of each line becomes a part — repeats share one part. It opens in Patterns mode, replacing what's open there (this Lines song stays as it is)."
      : "Write this song out as a Lines song? Every clip becomes notes on its track's line. It opens in Lines mode, replacing what's open there (this Patterns song stays as it is).";
    if (!confirm(msg)) return;
    const next = toPatterns ? SoundPad.Arrange.toPatterns(project) : SoundPad.Arrange.toLines(project);
    showStopped();
    history.check();
    parked[mode] = { project, seqId: currentSeqId, active, name: seqNameInput.value, history: history.park() };
    parked[other] = null;
    currentSeqId = null;
    seqNameInput.value = (project.name || "Untitled song").slice(0, 40);
    mountProject(next, toPatterns ? SONG : LINES);
    history.reset();
    renderLibrary();
    statusHint.textContent = toPatterns
      ? `Converted: ${project.parts.length} parts on ${project.timeline.clips.length} clips — Save to keep it (saved as a Patterns song)`
      : "Converted to Lines — Save to keep it (saved as a Lines song)";
  }

  // --- Tabs: tracks + song ------------------------------------------

  /** Show a track editor (its part loops), the Song timeline or the Mixer (both play the song). */
  function setActive(id) {
    active = id;
    const song = id === SONG, mixer = id === MIXER, lines = id === LINES, whole = song || mixer || lines;
    songTab.classList.toggle("active", song);
    mixerTab.classList.toggle("active", mixer);
    linesTab.classList.toggle("active", lines);
    stageEl.classList.toggle("wide", whole);     // timeline / lines / mixer use the full window width
    songRoot.classList.toggle("hidden", !song);
    linesRoot.classList.toggle("hidden", !lines);
    mixerRoot.classList.toggle("hidden", !mixer);
    partBarEl.classList.toggle("hidden", whole);
    viewsEl.classList.toggle("hidden", whole);
    clearBtn.disabled = mixer;                   // nothing to clear in the mixer
    rts.forEach((rt) => {
      if (!rt.tab) return;
      const on = rt.track.id === id;
      rt.tab.classList.toggle("active", on);
      rt.root.classList.toggle("hidden", !on);
    });
    // What plays follows the tab: a track tab loops only its open part, Song / Mixer play the song.
    // A Lines project always plays all its lines.
    if (isLines()) player.setMode("lines");
    else player.setMode(whole ? "song" : "pattern", whole ? null : id);
    clearPlayheads();
    if (song) songView.render();         // parts / mute / solo may have changed elsewhere
    else if (lines) linesView.render();
    else if (mixer) mixerView.render();
    else renderPartBar();
    applyRecordArm();      // record arming follows the visible track
  }

  /** Jump from a timeline cell to that part in its track editor. */
  function openPart(trackId, partId) {
    P.setCurrentPart(project, trackId, partId);
    setActive(trackId);
    rtOf(trackId).view.refresh();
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

  // --- Transport ----------------------------------------------------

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
        statusHint.textContent = "Disarmed";
        return;
      }
      try {
        await engine.init();
        await Rec.open(engine.ctx);
      } catch (err) {
        statusHint.textContent = `Can't record: ${err.message || err}`;
        return;
      }
      this.armedId = trackId;
      this._monitor();
      const name = rtOf(trackId)?.track.name || "";
      statusHint.textContent = `Armed "${name}"${Rec.deviceName() ? ` (input: ${Rec.deviceName()})` : ""} — turn on ● REC and press ▶ to record`;
      if (!recordArmed) toggleRecord();
    },
    toggleMonitor() {
      this.monitoring = !this.monitoring;
      this._monitor();
      statusHint.textContent = this.monitoring ? "Monitoring the input through the armed track (use headphones)" : "Input monitoring off";
    },
    _monitor() {
      const rt = this.armedId && rtOf(this.armedId);
      Rec.monitor(this.monitoring && !!rt, rt ? rt.channel.input : null);
    },
    settings() {
      const v = prompt(
        "Recording latency compensation, in ms.\nIf your takes land late, raise it; early, lower it.\n" +
        "(Tip: record a few clicks along with a kick, then line the waveform up with the grid.)", String(Rec.latencyMs));
      if (v === null || !Number.isFinite(parseFloat(v))) return;
      Rec.latencyMs = parseFloat(v);
      statusHint.textContent = `Recording latency compensation: ${Rec.latencyMs} ms`;
    },
  };
  SoundPad.audioRec = audioRec;

  /** Start capturing with the transport (an armed audio track + ● REC, playing the whole song). */
  function maybeStartTake() {
    if (!recordArmed || !audioRec.armedId || !Rec.isOpen || !player.whole) return;
    if (!rtOf(audioRec.armedId)) return;
    Rec.start();
    recTake = { trackId: audioRec.armedId, rangeStart: player._range().start, startTime: engine.startTime };
    statusHint.textContent = "● Recording… press ■ to stop";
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
    if (dur < 0.15) { statusHint.textContent = "Take too short — nothing recorded"; return; }
    statusHint.textContent = "Saving the take…";
    try {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
      const file = Rec.toWavFile(take, `Rec ${rt.track.name} ${stamp}.wav`.replace(/[^\w .()+-]+/g, "_"));
      const [path] = await SoundPad.Samples.upload(file, "user");
      await SoundPad.Samples.load(path);
      rt.track.audio = rt.track.audio || [];
      rt.track.audio.push({ id: P.uid("aud"), path, start: Math.round(start * 6) / 6, offset, dur, gain: 1 });
      refreshAudioViews();
      history.check();
      statusHint.textContent = `Recorded ${dur.toFixed(1)} s into "${rt.track.name}" at ${L.fmtPos(Math.floor(start))} — Ctrl+Z removes it`;
    } catch (err) {
      statusHint.textContent = `Saving the take failed: ${err.message || err}`;
    }
  }

  function refreshAudioViews() {
    if (linesView) linesView.render();
    if (songView) songView.render();
    rts.forEach((rt) => { if (rt.view && rt.track.type === "audio") rt.view.refresh(); });
  }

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
    if (!recordArmed) statusHint.textContent = isLines() ? LINES_HINT : IDLE_HINT;
    else if (rt) statusHint.textContent = `Recording ${rt.track.name} — play the pads/keys while it loops`;
    else if (active === LINES) statusHint.textContent = "Recording into the selected line — play its keys while the song plays";
    else statusHint.textContent = isLines()
      ? "Recording works in the Lines tab — open it to record"
      : "Recording works in a track tab — open a track to record";
  }

  function toggleRecord() {
    recordArmed = !recordArmed;
    recBtn.classList.toggle("on", recordArmed);
    applyRecordArm();
  }

  function clearActive() {
    if (active === MIXER) return;
    if (active === LINES) { linesView.clearSelected(); return; }
    if (active === SONG) {
      if (!confirm("Remove every clip from the song timeline? (The parts themselves are kept.)")) return;
      P.clearTimeline(project);
      songView.render();
      return;
    }
    const rt = activeRt();
    if (rt) rt.view.clear();
  }

  // --- Tracks: add / sound / rename / delete -------------------------

  /** Build the "+ Add track" menu from every instrument preset, by category. */
  function buildAddMenu() {
    addMenu.innerHTML = "";
    SoundPad.Instruments.catalog().forEach(({ category, items }) => {
      const col = document.createElement("div");
      col.className = "am-col";
      const h = document.createElement("h3");
      h.textContent = category;
      col.appendChild(h);
      items.forEach((it) => {
        const b = document.createElement("button");
        b.className = "am-item";
        b.textContent = it.name;
        b.addEventListener("click", () => addTrack(it));
        col.appendChild(b);
      });
      addMenu.appendChild(col);
    });
    addMenu.appendChild(buildImportColumn());
  }

  /**
   * "Import" column: bring real recordings in (saved into ./samples on the
   * server, so they're there next time too). Without the server it explains why not.
   */
  function buildImportColumn() {
    const col = document.createElement("div");
    col.className = "am-col am-import";
    col.innerHTML = "<h3>Import</h3>";
    if (!SoundPad.Samples.available) {
      const p = document.createElement("p");
      p.className = "am-note";
      p.textContent = "Samples need the local server — start Sound Pad with start.bat.";
      col.appendChild(p);
      return col;
    }
    const item = (text, title, opts, onFiles) => {
      const b = document.createElement("button");
      b.className = "am-item";
      b.textContent = text;
      b.title = title;
      b.addEventListener("click", () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a";
        if (opts.multiple) input.multiple = true;
        if (opts.folder) input.webkitdirectory = true;
        input.addEventListener("change", async () => {
          const files = [...input.files];
          if (!files.length) return;
          toggleAddMenu(false);
          statusHint.textContent = `Importing ${files.length} file${files.length === 1 ? "" : "s"}…`;
          try {
            await onFiles(files);
          } catch (err) {
            statusHint.textContent = `Import failed: ${err.message || err}`;
          }
          history.check();
        });
        input.click();
      });
      col.appendChild(b);
    };

    item("Sample → Sampler track…", "Any recording (a note, a hit, a vocal chop, a loop) played from the piano roll", {}, async ([file]) => {
      const [path] = await SoundPad.Samples.upload(file, "user");
      if (!path) throw new Error("not an audio file");
      addTrack({ type: "sampler", preset: path, name: SoundPad.Samples.label(path) });
      statusHint.textContent = `Imported "${file.name}" — set its Root note in Sound controls if it isn't a C`;
    });
    item("Drum kit folder…", "A folder of drum one-shots (kick, snare, hats, toms, cymbals…) → a sampled kit", { folder: true }, async (files) => {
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
      statusHint.textContent = `Imported kit "${kit}": ${audio.length} samples on ${pads} pads (missing pads use the synth kit)`;
    });
    item("Cabinet IR…", "Guitar / bass cabinet impulse responses → the amp's Cabinet control", { multiple: true }, async (files) => {
      const paths = await SoundPad.Samples.upload(files, "ir/cab");
      statusHint.textContent = `Imported ${paths.length} cabinet IR(s) — pick one in a guitar or bass track's Sound controls → Cabinet`;
      rts.forEach((rt) => rt.panel && rt.panel.render());
    });
    item("Reverb IR…", "Room / hall / plate impulse responses → Mixer → Reverb → Room", { multiple: true }, async (files) => {
      const paths = await SoundPad.Samples.upload(files, "ir/reverb");
      statusHint.textContent = `Imported ${paths.length} reverb IR(s) — pick one in Mixer → Reverb → Room`;
    });
    return col;
  }

  /** After a sample scan: sampled kits, sampler presets and IR lists follow the ./samples folder. */
  SoundPad.Samples.onScan(() => {
    SoundPad.registerSampleKits();
    SoundPad.refreshSamplerPresets();
    SoundPad.refreshCabOptions();
    buildAddMenu();
  });

  function toggleAddMenu(open = addMenu.classList.contains("hidden")) {
    addMenu.classList.toggle("hidden", !open);
    addTrackBtn.classList.toggle("active", open);
  }

  function addTrack({ type, preset, name }) {
    toggleAddMenu(false);
    if (isLines()) {
      if (project.tracks.length >= L.MAX_LINES) return;
      const line = L.addLine(project, type, type === "drums" ? "Drums" : type === "audio" ? "Audio" : name, preset);
      SoundPad.LinesView.prefs.selected = line.id;      // the new line opens selected
      mountProject(project, LINES);
      previewSound(rtOf(line.id));
      return;
    }
    if (project.tracks.length >= P.MAX_TRACKS) return;
    const trackName = type === "drums" ? "Drums" : type === "audio" ? "Audio" : name;
    const track = P.addTrack(project, type, trackName, preset);
    mountProject(project);
    setActive(track.id);
    previewSound(rtOf(track.id));
  }

  /** A short sample of a track's sound (after picking or changing it). */
  async function previewSound(rt) {
    await engine.init();
    const t = engine.ctx.currentTime + 0.02;
    if (rt.track.type === "drums") {
      rt.instrument.trigger("kick", t, 0);
      rt.instrument.trigger("hat", t + 0.18, 0);
      rt.instrument.trigger("snare", t + 0.36, 0);
    } else if (rt.track.type === "guitar") {
      // Distorted: an E5 power chord · clean: an open E major chord.
      const keys = rt.instrument.p.dist ? [40, 47, 52] : [40, 47, 52, 56, 59, 64];
      rt.instrument.triggerChord(keys.map((key) => ({ key, dur: 1.4, vel: SoundPad.DEFAULT_VEL })), t);
    } else if (rt.track.type === "bass-guitar") {
      // A short riff on the low E: E1 · E1 · G1 · E2.
      [[28, 0, 0.2], [28, 0.22, 0.2], [31, 0.44, 0.2], [40, 0.66, 0.7]].forEach(([key, at, dur]) =>
        rt.instrument.trigger(key, t + at, dur));
    } else if (rt.track.type === "sampler") {
      await rt.instrument.ready();
      rt.instrument.trigger(SoundPad.samplerParams(rt.track.params).root, engine.ctx.currentTime + 0.02, 0.8);
    } else {
      const base = SoundPad.synthPreset(rt.track.preset).base;
      const root = base < 40 ? base + 12 : base;
      rt.instrument.trigger(root, t, 0.6);
    }
  }

  /** A track's sound was saved as a user preset ("Save as preset…"): the track now uses it, menus list it. */
  function presetSaved(trackId, presetId) {
    const rt = rtOf(trackId);
    if (!rt) return;
    P.setTrackPreset(project, trackId, presetId);
    rt.instrument.setPreset(presetId);
    if (rt.panel) rt.panel.render();
    if (rt.tab) rt.tab.title = `${SoundPad.Instruments.presetOf(rt.track).name} · double-click to rename`;
    buildAddMenu();
    if (active === trackId) renderPartBar();
    if (linesView) linesView.render();
    history.check();
    statusHint.textContent = `Saved "${SoundPad.Instruments.presetOf(rt.track).name}" to My sounds — pick it for any synth track, in any song`;
  }

  function changePreset(preset) {
    const rt = activeRt();
    P.setTrackPreset(project, rt.track.id, preset);    // also resets the track's tweaks
    rt.instrument.setPreset(preset);
    if (rt.panel) rt.panel.render();
    const def = SoundPad.Instruments.get(rt.track.type);
    if (def.editorOptions && rt.view.setBase) rt.view.setBase(def.editorOptions(rt.track).base);
    rt.tab.title = `${SoundPad.Instruments.presetOf(rt.track).name} · double-click to rename`;
    previewSound(rt);
  }

  function renameTrack(trackId) {
    const rt = rtOf(trackId);
    if (!rt || !rt.view) return;
    const name = prompt("Rename track", rt.track.name);
    if (name === null) return;
    P.renameTrack(project, trackId, name);
    rt.tab.textContent = rt.track.name;
    rt.view.refresh();
    renderPartBar();
  }

  function deleteTrack() {
    const rt = activeRt();
    const parts = P.partsOf(project, rt.track.id).length;
    const clips = P.clipsOf(project, rt.track.id).length;
    if (!confirm(`Delete the track "${rt.track.name}" with its ${parts} part(s)${clips ? ` and ${clips} clip(s) in the song` : ""}?`)) return;
    P.deleteTrack(project, rt.track.id);
    active = null;
    mountProject(project);
  }

  addTrackBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleAddMenu(); });
  addMenu.addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", () => toggleAddMenu(false));
  tbPreset.addEventListener("change", () => changePreset(tbPreset.value));
  tbRename.addEventListener("click", () => renameTrack(active));
  tbDelete.addEventListener("click", deleteTrack);

  // --- Parts (per track) --------------------------------------------

  /** Track bar (sound, rename, delete) + chips for the active track's parts. */
  function renderPartBar() {
    const rt = activeRt();
    if (!rt || !rt.view) return;
    const track = rt.track;
    const parts = P.partsOf(project, track.id);

    tbNameEl.textContent = track.name;
    const def = SoundPad.Instruments.get(track.type);
    tbPreset.innerHTML = "";
    const groups = {};
    def.presets.forEach((pr) => {
      if (!groups[pr.category]) {
        groups[pr.category] = document.createElement("optgroup");
        groups[pr.category].label = pr.category;
        tbPreset.appendChild(groups[pr.category]);
      }
      const opt = document.createElement("option");
      opt.value = pr.id;
      opt.textContent = pr.name;
      groups[pr.category].appendChild(opt);
    });
    tbPreset.value = track.preset;
    tbDelete.disabled = project.tracks.length <= 1;

    pbTrackEl.textContent = "Parts";
    partBarEl.querySelector(".partrow").classList.toggle("hidden", track.type === "audio");   // audio tracks have clips, not parts
    pbMidiOut.disabled = pbToLib.disabled = !P.currentPart(project, track)?.notes.length;
    pbChipsEl.innerHTML = "";
    parts.forEach((part) => {
      const chip = document.createElement("button");
      chip.className = "chip" + (part.id === track.currentPartId ? " active" : "");
      chip.style.setProperty("--c", SoundPad.partColor(project, part.id));
      chip.textContent = part.name;
      chip.title = "Click to edit · double-click to rename";
      chip.addEventListener("click", () => selectPart(part.id));
      chip.addEventListener("dblclick", () => renamePart(part.id));
      pbChipsEl.appendChild(chip);
    });
    pbDelete.disabled = parts.length <= 1;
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

  function renamePart(partId) {
    const part = P.part(project, partId);
    const name = prompt("Rename part", part.name);
    if (name === null) return;
    P.renamePart(project, partId, name);
    partChanged();
  }

  pbNew.addEventListener("click", () => { P.addPart(project, active); partChanged(); });
  pbDup.addEventListener("click", () => {
    P.duplicatePart(project, activeRt().track.currentPartId);
    partChanged();
  });
  pbRename.addEventListener("click", () => renamePart(activeRt().track.currentPartId));
  pbDelete.addEventListener("click", () => {
    const part = P.currentPart(project, activeRt().track);
    const used = project.timeline.clips.filter((c) => c.partId === part.id).length;
    const warn = [];
    if (part.notes.length) warn.push(`its ${part.notes.length} notes`);
    if (used) warn.push(`${used} clip(s) in the song`);
    if (warn.length && !confirm(`Delete "${part.name}"? This removes ${warn.join(" and ")}.`)) return;
    P.deletePart(project, part.id);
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
    statusHint.textContent = sec ? `Looping "${sec.name}" (${L.fmtPos(sec.start)} → ${L.fmtPos(sec.end)}) — click outside the sections to play the whole song` : "Loop off — the whole song plays";
  }

  // --- Parts library + MIDI files (part bar) --------------------------------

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

  pbToLib.addEventListener("click", async () => {
    const rt = activeRt();
    if (!rt || rt.track.type === "audio") return;
    const part = P.currentPart(project, rt.track);
    if (!part.notes.length) { statusHint.textContent = "This part is empty — nothing to keep"; return; }
    const name = prompt("Name it in your parts library", part.name);
    if (name === null) return;
    try {
      const rec = await SoundPad.PartsLibrary.save({
        name, drums: rt.track.type === "drums", type: rt.track.type, preset: rt.track.preset,
        notes: part.notes, length: P.partLength(part), bpm: project.bpm,
      });
      statusHint.textContent = `"${rec.name}" is in your parts library — Library ▾ adds it to any ${rt.track.type === "drums" ? "drum " : ""}track, in any song`;
    } catch (err) {
      statusHint.textContent = `Saving to the library failed: ${err.message || err}`;
    }
  });

  pbFromLib.addEventListener("click", () => {
    const rt = activeRt();
    if (!rt || rt.track.type === "audio") return;
    SoundPad.PartsLibrary.menu(pbFromLib, { drums: rt.track.type === "drums" }, (lib) => {
      const part = P.addPart(project, rt.track.id, P._uniqueName(project, rt.track.id, lib.name, false));
      part.notes = SoundPad.PartsLibrary.notesAt(lib).filter((n) => n.step < P.MAX_PART_STEPS);
      P.setPartLength(part, lib.length);
      partChanged();
      history.check();
      statusHint.textContent = `Added "${part.name}" from the library — place it on the Song timeline`;
    });
  });

  pbMidiOut.addEventListener("click", () => {
    const rt = activeRt();
    if (!rt || rt.track.type === "audio") return;
    const part = P.currentPart(project, rt.track);
    if (!part.notes.length) { statusHint.textContent = "This part is empty — nothing to export"; return; }
    const data = SoundPad.MidiFile.partToMidi(part, rt.track, project);
    SoundPad.Export.download(new Blob([data], { type: "audio/midi" }), `${part.name.replace(/[\\/:*?"<>|]+/g, "_")}.mid`);
    statusHint.textContent = `Saved "${part.name}.mid"`;
  });

  pbMidiIn.addEventListener("click", async () => {
    const file = await pickFile(".mid,.midi,audio/midi");
    if (file) importMidi(file, activeRt());
  });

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
      statusHint.textContent = `Can't read "${file.name}": ${err.message || err}`;
      return;
    }
    if (!mf.tracks.length) { statusHint.textContent = `"${file.name}" has no notes`; return; }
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
      statusHint.textContent = `Imported ${add.length} line${add.length === 1 ? "" : "s"} from "${file.name}"${add.length < mf.tracks.length ? ` (${mf.tracks.length - add.length} didn't fit — 32 lines max)` : ""}${tempoNote}`;
      return;
    }
    const fits = rt && rt.track.type !== "audio" && mf.tracks.length === 1 && (rt.track.type === "drums") === mf.tracks[0].drums;
    if (fits) {
      const t = mf.tracks[0];
      const part = P.addPart(project, rt.track.id, P._uniqueName(project, rt.track.id, base, false));
      part.notes = fit(t.notes.filter((n) => n.step < P.MAX_PART_STEPS), rt.track);
      partChanged();
      history.check();
      statusHint.textContent = `Imported "${file.name}" as the part "${part.name}" (${part.notes.length} notes)${tempoNote}`;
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
    statusHint.textContent = `Imported ${add.length} track${add.length === 1 ? "" : "s"} from "${file.name}" — placed at bar 1 on the Song timeline${tempoNote}`;
  }

  // --- Save / load ---------------------------------------------------

  /** What gets saved: a Lines project as its own kind of record; your own synth sounds travel along. */
  function currentRecord() {
    const rec = isLines() ? L.toRecord(project) : { ...project };
    rec.userPresets = SoundPad.SynthUser.usedBy(project);
    return rec;
  }

  async function saveCurrent() {
    project.name = (seqNameInput.value || "").trim() || "Untitled song";
    let record;
    try {
      record = await SoundPad.Store.save(currentRecord());
    } catch (err) {
      statusHint.textContent = `Saving failed: ${err.message || err}`;
      return;
    }
    currentSeqId = record.id;
    seqNameInput.value = record.name;
    markAutosaved();
    SoundPad.Store.clearAutosave(mode);           // saved for real: nothing to restore
    statusHint.textContent = `Saved "${record.name}"${SoundPad.Store.folder ? ` in ${SoundPad.Store.folder}` : ""}`;
    renderLibrary();
  }

  // --- Autosave: the work in progress, every few seconds (in the storage folder) ----------

  const lastAuto = { patterns: null, lines: null };
  const autoJson = () => JSON.stringify(isLines() ? L.toRecord(project) : project, (k, v) => (VIEW_KEYS.has(k) ? undefined : v));
  /** The open project as it is now counts as saved (a fresh / loaded / just-saved song needs no autosave). */
  function markAutosaved() { if (project) lastAuto[mode] = autoJson(); }

  function autosaveNow(beacon = false) {
    if (!project) return;
    const json = autoJson();
    if (json === lastAuto[mode]) return;
    lastAuto[mode] = json;
    const body = { record: currentRecord(), seqId: currentSeqId, name: seqNameInput.value };
    if (beacon && SoundPad.Store.useServer && navigator.sendBeacon) {
      navigator.sendBeacon("/api/autosave", new Blob([JSON.stringify({ ...body, kind: mode })], { type: "text/plain" }));
    } else {
      SoundPad.Store.autosave(mode, body).catch(() => { lastAuto[mode] = null; });
    }
  }
  setInterval(() => autosaveNow(), 8000);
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
      statusHint.textContent = "Restored your unsaved work — Save to keep it";
      lastAuto[mode] = null;                      // still unsaved: keep autosaving it
    };
    $("restoreDiscard").onclick = () => {
      restoreBar.classList.add("hidden");
      ["patterns", "lines"].forEach((k) => SoundPad.Store.clearAutosave(k));
    };
  }

  /** True peak (linear) → "−1.1 dBTP". */
  const fmtTp = (tp) => (tp > 0 ? `${(20 * Math.log10(tp)).toFixed(1)} dBTP` : "−∞ dBTP");

  /** Render the whole song offline and download it as a .wav (mix, effects and master included). */
  async function exportWav() {
    if (isLines() ? !L.end(project) : !P.songEnd(project)) {
      statusHint.textContent = isLines()
        ? "Nothing to export yet — write some notes in the lines first"
        : "Nothing to export yet — place parts on the Song timeline first";
      return;
    }
    const safe = (s) => s.replace(/[\\/:*?"<>|]+/g, "_");
    const name = safe((seqNameInput.value || project.name || "").trim() || "Sound Pad song");
    const fmt = exportFmt.value;
    exportBtn.disabled = true;
    const label = exportBtn.textContent;
    await new Promise((r) => setTimeout(r, 0));
    exportBtn.textContent = "Rendering…";
    try {
      if (fmt === "midi") {
        const data = SoundPad.MidiFile.fromProject(project);
        SoundPad.Export.download(new Blob([data], { type: "audio/midi" }), `${name}.mid`);
        statusHint.textContent = `Exported "${name}.mid" — every track's notes (drums on channel 10), tempo and time signature`;
        return;
      }
      if (fmt === "stems") {
        const stems = await SoundPad.Export.stems(project, {
          bits: 24,
          onProgress: (i, n, track) => { statusHint.textContent = `Rendering stem ${i + 1} / ${n}: ${track}…`; },
        });
        // One download per stem (the browser may ask once to allow several files).
        for (const st of stems) {
          SoundPad.Export.download(st.blob, `${name} - ${safe(st.name)}.wav`);
          await new Promise((r) => setTimeout(r, 350));
        }
        statusHint.textContent = `Exported ${stems.length} stems (24-bit, same length — drop them in at 0:00)`;
        return;
      }
      if (fmt === "mp3") {
        statusHint.textContent = "Rendering and encoding MP3…";
        const r = await SoundPad.Export.mp3(project, { kbps: 320 });
        SoundPad.Export.download(r.blob, `${name}.mp3`);
        const m = Math.floor(r.seconds / 60), s = Math.round(r.seconds % 60);
        statusHint.textContent = `Exported "${name}.mp3" (320 kbps) · ${m}:${String(s).padStart(2, "0")} · ${Number.isFinite(r.lufs) ? r.lufs.toFixed(1) + " LUFS" : "silent"} · true peak ${fmtTp(r.truePeak)} · ${(r.blob.size / 1048576).toFixed(1)} MB`;
        return;
      }
      const bits = fmt === "wav24" ? 24 : 16;
      const { blob, seconds, truePeak, lufs } = await SoundPad.Export.wav(project, { bits });
      SoundPad.Export.download(blob, `${name}.wav`);
      const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
      const lu = Number.isFinite(lufs) ? `${lufs.toFixed(1)} LUFS` : "silent";
      statusHint.textContent = `Exported "${name}.wav" (${bits}-bit) · ${m}:${String(s).padStart(2, "0")} · ${lu} · true peak ${fmtTp(truePeak)}`;
    } catch (err) {
      statusHint.textContent = `Export failed: ${err.message || err}`;
      console.error(err);
    } finally {
      exportBtn.disabled = false;
      exportBtn.textContent = label;
    }
  }

  async function loadSequence(id) {
    const rec = await SoundPad.Store.get(id);
    if (!rec) return;
    openRecord(rec, rec.id, rec.name);
  }

  /** Open a saved (or autosaved) record; the other kind switches mode — what you had open there stays parked. */
  function openRecord(rec, seqId, name) {
    SoundPad.SynthUser.register(Object.values(rec.userPresets || {}));   // the song's own sounds
    const kind = L.isLines(rec) ? "lines" : "patterns";
    if (kind !== mode) {
      showStopped();
      history.check();
      parked[mode] = { project, seqId: currentSeqId, active, name: seqNameInput.value, history: history.park() };
      parked[kind] = null;
    }
    mountProject(kind === "lines" ? L.fromRecord(rec) : P.fromRecord(rec), kind !== mode ? (kind === "lines" ? LINES : "") : undefined);
    history.reset();          // a loaded song starts with a clean history
    currentSeqId = seqId;
    seqNameInput.value = name || project.name;
    markAutosaved();
    buildAddMenu();
    renderLibrary();
  }

  async function deleteSequence(id) {
    await SoundPad.Store.remove(id);
    if (currentSeqId === id) currentSeqId = null;
    Object.values(parked).forEach((w) => { if (w && w.seqId === id) w.seqId = null; });
    renderLibrary();
  }

  async function renderLibrary() {
    const list = await SoundPad.Store.all();
    libListEl.innerHTML = "";

    if (!list.length) {
      const empty = document.createElement("li");
      empty.className = "lib-empty";
      empty.textContent = "No saved projects yet — make something and hit Save.";
      libListEl.appendChild(empty);
      return;
    }

    list.forEach((rec) => {
      const li = document.createElement("li");
      li.className = "lib-item" + (rec.id === currentSeqId ? " current" : "");

      const name = document.createElement("span");
      name.className = "name";
      name.textContent = rec.name;

      const lines = L.isLines(rec);
      const kind = document.createElement("span");
      kind.className = "kind " + (lines ? "lines" : "patterns");
      kind.textContent = lines ? "Lines" : "Patterns";
      kind.title = lines ? "Every instrument as one line" : "Parts arranged on the Song timeline";

      const meta = document.createElement("span");
      meta.className = "meta";
      if (lines) {
        const ls = Array.isArray(rec.lines) ? rec.lines : [];
        const notes = ls.reduce((a, l) => a + (Array.isArray(l.notes) ? l.notes.length : 0), 0);
        meta.textContent = `${rec.bpm} BPM · ${ls.length} lines · ${notes} notes`;
      } else {
        const tracks = Array.isArray(rec.tracks) ? rec.tracks.length : 0;
        const parts = Array.isArray(rec.parts) ? rec.parts.length : 0;
        meta.textContent = `${rec.bpm} BPM · ${tracks} tracks · ${parts} parts`;
      }

      const spacer = document.createElement("span");
      spacer.className = "spacer";

      const loadBtn = document.createElement("button");
      loadBtn.className = "load";
      loadBtn.textContent = "Load";
      loadBtn.addEventListener("click", () => loadSequence(rec.id));

      const delBtn = document.createElement("button");
      delBtn.className = "del";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteSequence(rec.id));

      li.append(kind, name, meta, spacer, loadBtn, delBtn);
      libListEl.appendChild(li);
    });
  }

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
    posEl.textContent = `${what} · Bar ${bar} · ${beat}`;
    posEl.title = isLines() ? "Playing every line together" : song ? "Playing the whole song" : `Playing only "${what}" (this track's open part)`;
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
  clearBtn.addEventListener("click", clearActive);
  songTab.addEventListener("click", () => setActive(SONG));
  mixerTab.addEventListener("click", () => setActive(MIXER));
  linesTab.addEventListener("click", () => setActive(LINES));
  modeBtns.forEach((b) => b.addEventListener("click", () => switchMode(b.dataset.mode)));
  exportBtn.addEventListener("click", exportWav);

  bpmInput.addEventListener("change", () => {
    engine.setBpm(parseInt(bpmInput.value, 10));
    bpmInput.value = engine.bpm;
    project.bpm = engine.bpm;
  });
  meterInput.addEventListener("change", () => {
    const m = SoundPad.Meter.parse(meterInput.value);
    if (!m) { meterInput.value = SoundPad.Meter.label(); statusHint.textContent = "Time signature: like 4/4, 3/4, 6/8, 7/8, 5/4 (bottom number 2, 4, 8 or 16)"; return; }
    showStopped();
    project.meter = m;
    mountProject(project);                   // every grid / ruler redraws with the new bar length
    history.check();
    statusHint.textContent = `Time signature ${SoundPad.Meter.label()}: a bar is ${SoundPad.Meter.bar} sixteenths — notes stay where they are`;
  });
  swingInput.addEventListener("change", () => {
    project.swing = P.clampSwing(swingInput.value);
    swingInput.value = project.swing;
  });
  volumeInput.addEventListener("input", () => engine.setVolume(parseFloat(volumeInput.value)));

  saveBtn.addEventListener("click", saveCurrent);
  seqNameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") saveCurrent(); });

  document.addEventListener("keydown", (e) => {
    if (e.repeat || ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    // Ctrl / Cmd combinations are editing shortcuts (Lines: copy / paste…) — never play, record or notes.
    if (e.ctrlKey || e.metaKey) {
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
    midi: { note: (k, v) => midiNote(k, v), off: (k) => midiNoteOff(k) },
    finishTake,
    importMidi: (file, trackId) => importMidi(file, trackId ? rtOf(trackId) : activeRt()),
    autosaveNow: () => autosaveNow(),
    save: () => saveCurrent(),
    get overview() { return overview; },
    get tracks() { return rts; },
    player,
    engine,
  };

  function showStoreNote() {
    storeNoteEl.textContent = SoundPad.Store.backendLabel();
    storeNoteEl.classList.toggle("warn", !SoundPad.Store.useServer);
    folderBtn.disabled = !SoundPad.Store.useServer;
    folderBtn.title = SoundPad.Store.useServer
      ? "Where songs, the parts library, your sounds, samples and the autosave are kept — pick any folder on this computer"
      : "Start Sound Pad with start.bat to save files in a folder you choose";
  }
  showStoreNote();

  /** Pick another storage folder (a path typed in — the browser can't hand out folder paths). */
  folderBtn.addEventListener("click", async () => {
    const cur = SoundPad.Store.folder || "";
    const next = prompt(
      "Storage folder — a full path on this computer, e.g. D:\\Music\\Sound Pad\n" +
      "Songs, the parts library, your synth sounds, samples and the autosave go there (it's created if needed).\n" +
      "Leave it empty for the app's own folder.", cur);
    if (next === null || next.trim() === cur) return;
    const copy = confirm("Copy your saved songs, parts, sounds and samples into the new folder too?\n(Nothing already there is overwritten.)");
    try {
      const st = await SoundPad.Store.setFolder(next.trim(), copy);
      await Promise.all([SoundPad.Samples.scan(), SoundPad.SynthUser.load().catch(() => {})]);
      showStoreNote();
      renderLibrary();
      statusHint.textContent = `Saving everything in ${st.folder} now${copy ? " (copied what you had)" : ""}`;
    } catch (err) {
      statusHint.textContent = `Couldn't use that folder: ${err.message || err}`;
    }
  });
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
      statusHint.textContent = names.length
        ? `MIDI: ${names.join(", ")} — it plays the open line / track (REC records it)`
        : "MIDI is on — plug in a keyboard (it's picked up automatically)";
    } catch (err) {
      statusHint.textContent = `MIDI unavailable: ${err.message || err}`;
    }
  });
  if (!SoundPad.Midi.supported) midiBtn.disabled = true;

  // Where things are saved, your own sounds and the sample folders first (sampled kits,
  // sampler presets, IRs), so songs that use them load right.
  Promise.all([SoundPad.Store.settings(), SoundPad.SynthUser.load().catch(() => {}), SoundPad.Samples.scan()]).then(() => {
    showStoreNote();
    SoundPad.Reference.restore();
    mountProject(P.create());
    history.reset();
    markAutosaved();
    buildAddMenu();
    renderLibrary();
    drawLoop();
    offerRestore();
  });
})();
