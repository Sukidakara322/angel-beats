# Sound Pad — Roadmap to production-quality songs

Goal: write, arrange, mix and export a complete song (metal / grunge first, any genre later)
whose sound holds up next to a track made in FL Studio.

What decides "production quality", in order of impact:

1. **Source sounds.** Real recordings (sampled drums, guitar through real cabinet impulse
   responses) beat any synthesis for rock and metal. → Stage 2
2. **Performance.** Timing feel (swing, humanize), double-tracked guitars, articulations. → Stages 1, 3
3. **Mix.** Automation, buses, glue compression, a loud and clean master at a target loudness. → Stage 3–4
4. **Workflow.** Undo, fast editing and arranging, so a whole song is practical to finish. → Stages 1, 5

Status legend: ✅ done · 🟡 partly · ⬜ not started — last updated 2026-12-23 (Stage 8: built, not published yet)

**Stages 1–7 are built.** Known limits: one time signature per song; the Patterns piano roll
edits on a 1/16 grid (Lines has triplets / 1/32); recorded takes are placed linearly (a take recorded
across a loop wrap just runs on past the loop end); a part is at most 32 bars (a longer MIDI file
imported into a part is cut there — import it in Lines mode instead).

## Stage 8 — works without installation (GitHub Pages) — built 2026-12-23, publishing is left
Goal: open **https://sukidakara322.github.io/angel-beats/** (GitHub Pages, repo `Sukidakara322/angel-beats`)
and have a fully working app — no Node, no `start.bat`. Pages only serves files, so everything
`server.js` does today needs a browser-side replacement. With `start.bat` nothing changes.

Before this stage, on Pages the audio worked fully (https → worklets, true-peak limiter, algorithmic reverb), but
**saving broke** (the app assumed a server on any http(s) page). Decision 2026-12-23: songs live in **one folder
the user picks**, not in browser storage; put it in OneDrive / Google Drive to have it on several computers.

| | Item | Notes |
|---|---|---|
| ✅ | **Detect "no server" mode** | `Store.init()` probes `api/settings`: server, or "local" (a folder in the browser). All URLs are relative now |
| ✅ | **Browser storage (IndexedDB): only a safety net** | Which folder was picked + a copy of unsaved work, about a second behind the last edit. Songs aren't stored in the browser |
| ✅ | **A real folder on your computer (Chrome / Edge)** | `js/local-folder.js`, same layout as the server's storage folder. Picking a folder with other files in it creates one "Sound Pad" folder there. Remembered per browser (Reconnect bar when the browser wants a new OK), change folder with copying, "Replace it / Keep both" when the song was changed elsewhere. Other browsers: Save downloads the song file |
| ✅ | **Samples without the server** | Imports and recorded takes go into the folder's `samples/`; a take that can't be stored is downloaded instead of lost |
| ✅ | **Export / import a song file** | File ▾ → Download song file / Open song file… (samples and recordings aren't inside) |
| ⬜ | **Publish** | Repo Settings → Pages → Deploy from a branch → `main` / root. A free account needs the repo **public** (the committed `storage/*.json` songs become visible, and the whole git history with them: deleted songs, commit e-mail addresses — or publish from a separate clean repo) |
| 🟡 | **Test** | Done: static server under `/angel-beats/` + headless Chrome, with the browser's private file system standing in for the picked folder; server mode re-checked. Left: the real Windows folder dialog and permission prompt by hand, then the real Pages URL |

## Stage 7 — A comfortable workspace (2026-12-22)
The app is laid out like a DAW and always fills the window — nothing to scroll to find Play,
Save or the editor.

| | Item | Notes |
|---|---|---|
| ✅ | **Full-window layout** | Top bar (transport, BPM / time / swing, song name + Save, File ▾, UI size, help) · song bar · **browser** on the left (Sounds / Parts / Songs, drag to resize, Ctrl+B hides it) · the editor · the **bottom panel** with the selected track's **Sound** and **Effects** (drag its top edge, Ctrl+P folds it) · status bar |
| ✅ | **UI size for big screens** | A− / A+ (or Ctrl + = / −, Ctrl+0 = automatic): 80–175 %. Automatic picks 110 % from 1900 px, 120 % from 2400 px (a 27" 1440p monitor), 135 % from 3200 px. Every canvas editor stays sharp and clicks land exactly (measured at 135 %) |
| ✅ | **What ▶ plays** | Song / Part switch next to ▶: on a track tab it loops the part or plays the whole song; Song / Mixer / Lines always play the song |
| ✅ | **Less clutter** | Rarely used actions moved into More ▾ / File ▾ menus; hint texts hidden (File ▾ → Show hints); the Lines selection bar appears only while notes are selected; compact pads and keyboard |
| ✅ | **Right-click menus** | Track tabs and part chips, Lines line names, selections (copy / cut / duplicate / transpose / technique / to library / delete) and empty space (paste here, add marker…), markers on the ruler. Right-click a single note still deletes it |
| ✅ | **Tabs + pictures in the panels** | Synth: Sound · Filter · Envelopes · Modulation, with a draggable filter curve and envelopes. Drums: Kit & snare · Cymbals · Toms & more. Effects: EQ (a draggable curve for every band; mouse wheel = width) · Dynamics (live gain-reduction meter) · Sends & routing |
| ✅ | **Sound browser** | Search, categories, ★ favourites, recently used; click = hear it, + = new track / line, ⇄ = give the selected track that sound; imports (samples, kit folders, IRs) |
| ✅ | **Many more sounds** | Synth 30 → 78 presets (new categories Pluck, Orchestral; more Bass, Lead, Pad, Keys, FX), drum kits 4 → 11 (Rock, Metal, Grunge, Jazz, 808, House, Industrial), guitar 6 → 16, bass guitar 5 → 11 — every new sound level-measured to its category (within 0.3 dB). Full user guide: [README.md](README.md) |
| ✅ | **Friendlier feedback** | In-page dialogs instead of browser pop-ups; deleting a track / line / part or clearing notes happens at once with **Undo** in a message; File ▾ → New song from a **template** (Metal, Grunge, Synth-pop, Trap, or empty) |

## Stage 6 — Synth-only songs at release quality, song length, your own storage folder (2026-12-22)
Goal: fully synthesized songs that sound like Spotify releases, plus a clear song timeline and
storage in a folder you choose. Found by measuring a dense synth-only song (drums + supersaw
chords + 808 bass): −8.65 LUFS at 0 dB faders, Loudness +6 / +12 changed nothing (the limiter was
crushing it), true peak −0.72 dBTP.

| | Item | Notes |
|---|---|---|
| ✅ | **Gain staging** | Every synth preset measured on a standard phrase (bass / lead line, 4-note pad / keys chords) and levelled to its category (they spread over 12 dB: String Ensemble −7, Pluck Bass −19 LUFS); drum kits levelled to each other. Master trim −6 → **−9 dB**. Measured: the same synth song now −12.8 LUFS at 0 dB, and Loudness +6 really gives −9.5. A typical mix at 0 dB faders reads ≈ −14.6 LUFS with ~0.1 dB limiting. **Warning:** the song bar shows "⚠ Limiter −x dB" in red when the limiter's *average* gain reduction over 3 s passes 3 dB (Mixer → Master shows the same number) |
| ✅ | **True-peak limiter** | 4× oversampled peak detection in the limiter worklet (polyphase windowed sinc), ceiling −1.2 dBTP. Measured with an independent 8× check: −1.07 dBTP on the dense song, also at +12 dB Loudness and on a worst-case fs/4 sine. Exports report true peak ("… · true peak −1.2 dBTP"); Mixer → Master shows the max since ▶ |
| ✅ | **Full synth editor** | Synth tracks have Sound controls now: engine (Analog / FM / Organ), level, mono, glide · 3 oscillators (wave, level, pitch, fine, unison 1–8, detune spread, stereo width) + sub + noise + drive · filter LP / HP / BP (cutoff, resonance, key track, envelope amount) with its own ADSR · amp ADSR · pitch drop · vibrato · LFO → cutoff / volume / pan / pitch, free Hz or synced (1 bar … 1/16, triplet). Frequencies and times use log sliders; double-click a slider = back to the preset. **Save as preset…** keeps your sound in "My sounds" (in the storage folder; a song carries copies of the ones it uses). The 22 presets were turned into these controls without changing their sound (measured within 0.2 dB); 8 new ones: Wobble Bass, 808 Glide, Glide Lead, Chip Lead, Sweep Pad, Brass Stab, Vibe Keys, Arp Pluck. Every control can be automated |
| ✅ | **Drum kit controls** | Per pad: Tune (±12 st), Decay (25–200%), Level (dB) — synth voices and samples (tune = speed, shorter decay = fade). **Layer kit**: any other kit (synth or sampled) plays together with it at its own level. Folded by default (the panel's ▸ header) |
| ✅ | **Pro effects** | Per track / bus: parametric EQ (low cut, low shelf + freq, two bells with freq + Q, high shelf + freq, high cut) · compressor with threshold / ratio / attack / release / make-up (Chrome's hidden auto make-up is divided out, so the numbers are honest — old songs' one-knob setting is converted) · de-esser (amount + frequency, split-band) · stereo width 0–200% (mid / side). Reverb bus: algorithmic room / hall / plate (worklet, live decay + damping) next to the synthetic room and IR files, plus pre-delay, low cut, high cut for every kind |
| ✅ | **MIDI file import / export** | Export: Export → "MIDI file" (whole song, one track per track / line, drums on channel 10, tempo changes, time signature; triplets exact), MIDI out on a part / in Lines. Import: Lines → every track becomes a line (instrument picked from the GM program or the track name); Patterns → one track = a new part on the open track, several = new tracks placed at bar 1. An empty song takes the file's tempo |
| ✅ | **Song timeline: always see the song's length** | A song bar under the transport in every tab: length (m:ss with tempo changes, and bars), sections (markers) as coloured blocks, loop region, playhead and position (m:ss.s · bar). Click a section to loop it, outside = loop off |
| ✅ | **Storage in a folder you choose** | Saved Projects → 📁 **Storage folder…**: any folder on the computer (optionally copying what you have). It holds `songs/`, `samples/`, `parts/` (the parts library), `presets.json` (My sounds) and `autosave/`. Default = the app folder as before (./storage, ./samples). **Parts library**: "⤓ To library" / "Library ▾" in the part bar and in the Lines edit bar (a selection or a whole line) — reuse riffs in any song. **Autosave** every 8 s (and when the page closes); next start offers "Restore / Discard". Without the server (index.html opened directly) everything still falls back to browser storage — start with start.bat |

Also fixed on the way: Web Audio gives low / high-pass Q in dB — the master **Multiband** crossovers
(Q 0.707) peaked +7 dB at 200 Hz and 3 kHz whenever Multiband was on; they are Butterworth now
(measured flat 100 Hz–8 kHz).

### Gain staging (applies to every song)
- The summed mix is trimmed **−9 dB** before the master chain (−6 dB until 2026-12-21). At 0 dB
  faders a typical mix sits near −14 LUFS with the limiter catching only the odd peak; use
  **Loudness** on the Master strip to get louder on purpose, watching the LUFS meter / the song bar.
- Synth presets and drum kits are levelled by measurement (see Stage 6). Guitar amps −4 dB and bass
  amps −2 dB (2026-12-21): measured 5–6 dB / 2 dB louder than synths and drums at the same fader.
  Old songs: everything is 3 dB quieter at the same Loudness; synths that were too hot (pads,
  strings, supersaw) sit lower in the balance.

---

## Stage 1 — Safe, comfortable editing
| | Item | Notes |
|---|---|---|
| ✅ | Undo / redo (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z, ↶ ↷ buttons) | Whole-project snapshots after every edit gesture, in both modes; 200 steps; kept per mode |
| ✅ | Swing (project) | 0–75 %, delays every off-beat 16th; heard live and in the export |
| ✅ | Humanize (per track) | Timing (ms) and velocity spread, deterministic per note so the export matches what you hear |
| ✅ | Transpose selection (Lines) | Shift+↑/↓ = semitone, Ctrl+Shift+↑/↓ = octave |
| 🟡 | Quantize / nudge selection | Nudge done (Shift+←/→); quantize not needed until off-grid notes exist |
| ✅ | Triplet / 1/32 grids | Lines: Grid = 1/16, 1/32, 1/16 triplet, 1/8 triplet. Notes sit on a 1/6-step lattice; measured onsets exactly ⅔ of a 16th apart. The Patterns piano roll stays on 1/16 (plays triplet notes fine) |

## Stage 2 — Real sounds (samples)
| | Item | Notes |
|---|---|---|
| ✅ | Sample library on the server (`samples/` folder, `/api/samples`, upload) | Drop files into folders, or import from the app |
| ✅ | Sampled drum kits | `samples/drums/<Kit name>/<pad>*.wav`; several files per pad = round robin; `_v1`, `_v2`… = velocity layers; missing pads fall back to the synth kit |
| ✅ | Sampler instrument | Any WAV / MP3 / OGG played chromatically (root note, tune, ADSR, gain); "Import sample…" in Add track |
| ✅ | Cabinet impulse responses for guitar & bass amps | `samples/ir/cab/*.wav` show up in the amp's "Cabinet" control; each IR is level-matched to the built-in cabinet automatically (100 Hz–5 kHz) |
| ✅ | Reverb impulse responses | `samples/ir/reverb/*.wav` in the Reverb bus "Room" control (synthetic room stays the default) |
| ✅ | Audio tracks (vocals, recorded guitar, any file) | "Audio track" in Add track (both modes): waveform clips, drag to move, right-click delete, double-click = clip volume; through the full mixer chain; in stems / conversions |
| ✅ | Recording from microphone / audio interface | ● Arm on an audio track + ● REC + ▶; 24-bit takes saved to samples/user; latency compensation (⚙), input monitoring (🎧); Ctrl+Z removes a take |

## Stage 3 — Performance & mix quality
| | Item | Notes |
|---|---|---|
| ✅ | Double-tracking (guitar, bass, synths) | Two independent takes panned L/R with timing + pitch differences — the standard metal / grunge rhythm sound |
| ✅ | Look-ahead brickwall limiter (AudioWorklet) | Replaces the compressor + clipper; true-peak since Stage 6 (−1.2 dBTP ceiling) |
| ✅ | Master section: Glue compressor + Loudness (drive into limiter) | Mixer → Master |
| ✅ | Loudness meter (LUFS short-term / integrated) + limiting amount + true peak | Mixer master strip; exports report integrated LUFS (BS.1770 gating) and true peak |
| ✅ | Drive (saturation) per track | Mixer → track effects |
| ✅ | Export 16-bit (dithered) / 24-bit WAV, and stems (one WAV per track, same length) | Stems skip the master glue / loudness |
| ✅ | Automation lanes: volume, pan, low-pass, high-pass, reverb / delay send per track or bus, master volume, tempo, and every instrument sound control (amp drive, tone, sampler filter…) | "Automation" strip under Lines and under the Song timeline; click = point, drag, right-click = delete, Shift+drag = draw. Identical in the export (instrument controls are applied at exact render times) |
| ✅ | Stems keep the sidechain ducking of muted sources | |
| ✅ | Group buses (Drum bus, Guitar bus) with their own chain | Mixer → + Bus; a track's Output → Send to; bus = fader, pan, mute, EQ, drive, comp, chorus, sends |
| ✅ | More inserts | Per track / bus: drive, gate, transient shaper (attack / sustain). Master: multiband compressor (3 bands) |
| ✅ | Per-note articulations: palm mute, bend ½ / 1, vibrato, slide in / out | Lines selection bar (P = palm mute); guitar, bass and sampler; measured: bends land exactly on +1 / +2 semitones |
| ✅ | Slide to next (2026-12-23) | One hit, then the note / chord slides to the next one, any distance, chains too (guitar, bass, sampler). Songs without it send exactly the same audio instructions as before |
| ✅ | Articulations in the Patterns piano roll | Technique selector: click notes to switch it on / off |

## Stage 4 — Arrangement
| | Item | Notes |
|---|---|---|
| ✅ | Markers / sections (Intro, Verse, Chorus…) | Lines: double-click the ruler, click a marker = loop its section, right-click = rename / delete. Song: Markers… button |
| ✅ | Insert / delete bars across all tracks | Moves notes / clips, automation, markers and the loop together. Lines: − Bars offers the loop region |
| ✅ | Lines → Patterns and Patterns → Lines | Sections (markers, else every 4 bars) become parts; identical sections share one part. Round trip verified note-for-note |
| ✅ | Time signature and tempo changes | Time field in the transport (3/4, 6/8, 7/8, 5/4…) for the whole song; tempo changes / ramps = Automation → Song · Tempo. One time signature per song (no mid-song meter changes) |

## Stage 5 — Input & polish
| | Item | Notes |
|---|---|---|
| ✅ | MIDI keyboard input (Web MIDI) | 🎹 MIDI button; plays + records (with velocity) into the open line / track; drums use the General MIDI map |
| ✅ | MIDI note length on record (note-off) | |
| ✅ | MP3 export (320 kbps) | LAME encoder (js/vendor/lame.min.js, LGPL — unmodified, loaded only when exporting MP3) |
| ✅ | Spectrum analyser | Mixer → Master |
| ✅ | Reference track A/B | Mixer → Master: load a song, switch A (mix) / B (reference) in sync while playing, match loudness |

---

## Getting good sounds into `samples/`

The app ships without recordings (licensing). Put your own or free ones here — the folders
are scanned when the page loads:

```
samples/
  drums/<Kit name>/kick.wav, kick-2.wav, snare_v1.wav, snare_v2.wav, hat.wav, open.wav,
                   ltom.wav, mtom.wav, htom.wav, crash.wav, ride.wav, clap.wav, rim.wav, cow.wav
  instruments/     any one-shot / multisample note you want as a Sampler preset
  ir/cab/          guitar / bass cabinet impulse responses (mono WAV, a few hundred ms)
  ir/reverb/       room / hall / plate impulse responses
  user/            files imported from inside the app
```

Pad file names: the pad id first (`kick`, `snare`, `clap`, `hat`, `open`, `ltom`, `mtom`,
`htom`, `rim`, `cow`, `ride`, `crash`), then anything. Several files for a pad alternate
(round robin). Add `_v1`, `_v2`, `_v3`… (1 = softest) for velocity layers.

Free sources worth checking (read each license before use): free cabinet IR packs from
amp-sim makers, CC0 drum one-shots on freesound.org, and multi-velocity acoustic kits
released under Creative Commons.
