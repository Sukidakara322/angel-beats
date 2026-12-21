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
| ⬜ | Quantize / nudge selection | |
| ⬜ | Triplet / 1/32 grids (fractional steps) | Needs fractional note positions in both editors |

## Stage 2 — Real sounds (samples)
| | Item | Notes |
|---|---|---|
| ✅ | Sample library on the server (`samples/` folder, `/api/samples`, upload) | Drop files into folders, or import from the app |
| ✅ | Sampled drum kits | `samples/drums/<Kit name>/<pad>*.wav`; several files per pad = round robin; `_v1`, `_v2`… = velocity layers; missing pads fall back to the synth kit |
| ✅ | Sampler instrument | Any WAV / MP3 / OGG played chromatically (root note, tune, ADSR, gain); "Import sample…" in Add track |
| ✅ | Cabinet impulse responses for guitar & bass amps | `samples/ir/cab/*.wav` show up in the amp's "Cabinet" control; each IR is level-matched to the built-in cabinet automatically (100 Hz–5 kHz) |
| ✅ | Reverb impulse responses | `samples/ir/reverb/*.wav` in the Reverb bus "Room" control (synthetic room stays the default) |
| ⬜ | Audio clips on the timeline (vocals, recorded guitar) | Needs an audio lane type + waveform drawing |
| ⬜ | Recording from microphone / audio interface | After audio clips |

## Stage 3 — Performance & mix quality
| | Item | Notes |
|---|---|---|
| ✅ | Double-tracking (guitar, bass, synths) | Two independent takes panned L/R with timing + pitch differences — the standard metal / grunge rhythm sound |
| ✅ | Look-ahead brickwall limiter (AudioWorklet, ceiling −1 dBFS) | Replaces the compressor + clipper; peaks measured at −1.01 dBFS even at +12 dB Loudness |
| ✅ | Master section: Glue compressor + Loudness (drive into limiter) | Mixer → Master |
| ✅ | Loudness meter (LUFS short-term / integrated) + limiting amount | Mixer master strip; exports report integrated LUFS (BS.1770 gating). True peak: not yet |
| ✅ | Drive (saturation) per track | Mixer → track effects |
| ✅ | Export 16-bit (dithered) / 24-bit WAV, and stems (one WAV per track, same length) | Stems skip the master glue / loudness |
| ⬜ | Automation lanes (volume, pan, filter, sends, any sound control) | Biggest remaining mix feature — recommended next |
| ⬜ | Stems keep the sidechain ducking of muted sources | Today a stem of a ducked track has no ducking (its source is muted in that render) |
| ⬜ | Group buses (Drum bus, Guitar bus) with their own chain | |
| ⬜ | More inserts: saturation, gate, transient shaper, multiband | |
| ⬜ | Per-note guitar articulations: palm mute, bend, slide, vibrato | |

## Stage 4 — Arrangement
| | Item | Notes |
|---|---|---|
| ⬜ | Markers / sections (Intro, Verse, Chorus…) | |
| ⬜ | Insert / delete bars across all tracks | |
| ⬜ | Lines → Patterns conversion (or sections inside Lines) | So repeated sections aren't pasted by hand |
| ⬜ | Time signatures and tempo changes | |

## Stage 5 — Input & polish
| | Item | Notes |
|---|---|---|
| ⬜ | MIDI keyboard input (Web MIDI) | |
| ⬜ | MP3 export | |
| ⬜ | Spectrum analyser / reference track A/B | |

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
