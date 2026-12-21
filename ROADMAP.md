# Sound Pad — Roadmap to production-quality songs

Goal: write, arrange, mix and export a complete song (metal / grunge first, any genre later)
whose sound holds up next to a track made in FL Studio.

What decides "production quality", in order of impact:

1. **Source sounds.** Real recordings (sampled drums, guitar through real cabinet impulse
   responses) beat any synthesis for rock and metal. → Stage 2
2. **Performance.** Timing feel (swing, humanize), double-tracked guitars, articulations. → Stages 1, 3
3. **Mix.** Automation, buses, glue compression, a loud and clean master at a target loudness. → Stage 3–4
4. **Workflow.** Undo, fast editing and arranging, so a whole song is practical to finish. → Stages 1, 5

Status legend: ✅ done · 🟡 partly · ⬜ not started — last updated 2026-12-21

**Stages 1–5 are built.** Known limits: one time signature per song; the Patterns piano roll
edits on a 1/16 grid (Lines has triplets / 1/32); recorded takes are placed linearly (a take recorded
across a loop wrap just runs on past the loop end).

## Next up — Stage 6 (agreed 2026-12-21, to start next session)
Goal: fully synthesized songs that sound like Spotify releases, plus a clear song timeline and
storage in a folder you choose. Found by measuring a dense synth-only song (drums + supersaw
chords + 808 bass).

| | Item | Why / notes |
|---|---|---|
| ⬜ | **Fix gain staging** | Measured: the synth test song hits −8.5 LUFS at 0 dB faders, and Loudness +6 / +12 dB changes nothing (−8.4): the limiter is already crushing it. Rebalance synth preset levels / headroom, and show a clear warning when limiting is constantly high |
| ⬜ | **True-peak limiter** | Measured −0.66 dBTP (sample peak −1.01 dBFS). Spotify asks for ≤ −1 dBTP, or encoding to Ogg / AAC can clip. Oversampled peak detection in the limiter worklet; export reports true peak |
| ⬜ | **Full synth editor** | Synths have NO sound controls today (22 fixed presets; one filter sweep, vibrato only). Add oscillators (2–3, waveforms, detune, unison), filter with its own envelope, LFOs, glide, amp ADSR, save your own presets, more built-in presets |
| ⬜ | **Drum kit controls** | Per drum: tune, decay, level (+ layering a sample with the synth voice). Kits have no controls today |
| ⬜ | **Pro effects** | Parametric EQ (bands with Q, high cut), compressor with attack / release / ratio, algorithmic reverb, stereo widener, de-esser |
| ⬜ | **MIDI file import / export** | Use chord / melody packs; take parts to other apps |
| ⬜ | **Song timeline: always see the song's length** | The song being made needs a visible timeline that shows the current length (time m:ss and bars), where the playhead is, and the sections — in Lines and Song views |
| ⬜ | **Storage in a folder you choose** | Save songs, created parts and samples locally, in a folder you pick (not in the browser). Today: songs are files in ./storage and samples in ./samples when started with start.bat (in the browser's storage only without the server). Needed: a settings field for the storage folder (server.js reads / writes there), a library of saved parts (reuse a riff in any song), autosave of the work in progress |

### Gain staging (done 2026-12-21, applies to every song)
- The summed mix is trimmed **−6 dB** before the master chain. Before, a plain drums + guitar
  song drove the limiter 8 dB deep; now ~1–2 dB (transients only). Use **Loudness** on the
  Master strip to get level back on purpose, watching the LUFS meter.
- Guitar amps −4 dB and bass amps −2 dB: measured on a standard phrase they were 5–6 dB / 2 dB
  louder than synths and drums at the same fader. (Metal Rhythm preset +2.3 dB to compensate
  for its short palm-muted notes.) Old songs: the guitar sits a bit lower in the balance.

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
| ✅ | Look-ahead brickwall limiter (AudioWorklet, ceiling −1 dBFS) | Replaces the compressor + clipper; peaks measured at −1.01 dBFS even at +12 dB Loudness |
| ✅ | Master section: Glue compressor + Loudness (drive into limiter) | Mixer → Master |
| ✅ | Loudness meter (LUFS short-term / integrated) + limiting amount | Mixer master strip; exports report integrated LUFS (BS.1770 gating). True peak: not yet |
| ✅ | Drive (saturation) per track | Mixer → track effects |
| ✅ | Export 16-bit (dithered) / 24-bit WAV, and stems (one WAV per track, same length) | Stems skip the master glue / loudness |
| ✅ | Automation lanes: volume, pan, low-pass, high-pass, reverb / delay send per track or bus, master volume, tempo, and every instrument sound control (amp drive, tone, sampler filter…) | "Automation" strip under Lines and under the Song timeline; click = point, drag, right-click = delete, Shift+drag = draw. Identical in the export (instrument controls are applied at exact render times) |
| ✅ | Stems keep the sidechain ducking of muted sources | |
| ✅ | Group buses (Drum bus, Guitar bus) with their own chain | Mixer → + Bus; a track's Output → Send to; bus = fader, pan, mute, EQ, drive, comp, chorus, sends |
| ✅ | More inserts | Per track / bus: drive, gate, transient shaper (attack / sustain). Master: multiband compressor (3 bands) |
| ✅ | Per-note articulations: palm mute, bend ½ / 1, vibrato, slide in / out | Lines selection bar (P = palm mute); guitar, bass and sampler; measured: bends land exactly on +1 / +2 semitones |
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
