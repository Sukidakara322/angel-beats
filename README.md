# 🥁 Sound Pad

A song-making studio that runs in your browser: write drums, guitars, bass, synths and
vocals, arrange and mix them, and export a finished, release-loud track (WAV, MP3, stems or
MIDI). Everything is generated with Web Audio — no plug-ins, no install besides Node.js.

The goal is production quality next to a song made in FL Studio, with metal / grunge as the
first target and any genre after that. What has been built, stage by stage, and what decides
"production quality" is listed in [ROADMAP.md](ROADMAP.md).

---

## Contents

1. [Starting Sound Pad](#1-starting-sound-pad)
2. [The screen](#2-the-screen)
3. [Two kinds of songs: Lines and Patterns](#3-two-kinds-of-songs-lines-and-patterns)
4. [Writing notes — the Lines view](#4-writing-notes--the-lines-view)
5. [Patterns: track editors and the Song timeline](#5-patterns-track-editors-and-the-song-timeline)
6. [Instruments and their sounds](#6-instruments-and-their-sounds)
7. [The Mixer and effects](#7-the-mixer-and-effects)
8. [Master, loudness and true peak](#8-master-loudness-and-true-peak)
9. [Arranging: markers, bars, loops, automation, tempo](#9-arranging-markers-bars-loops-automation-tempo)
10. [Performance: swing, humanize, double-tracking, techniques](#10-performance-swing-humanize-double-tracking-techniques)
11. [Recording: keyboard, MIDI keyboard, microphone](#11-recording-keyboard-midi-keyboard-microphone)
12. [Samples: real drums, cabinets, rooms, any recording](#12-samples-real-drums-cabinets-rooms-any-recording)
13. [Saving, the storage folder, autosave, parts library](#13-saving-the-storage-folder-autosave-parts-library)
14. [Export: WAV, MP3, stems, MIDI](#14-export-wav-mp3-stems-midi)
15. [Keyboard shortcuts](#15-keyboard-shortcuts)
16. [Sound list](#16-sound-list)
17. [Troubleshooting](#17-troubleshooting)
18. [For developers: how it's built](#18-for-developers-how-its-built)

---

## 1. Starting Sound Pad

1. Install **Node.js** (any recent version) once.
2. Double-click **`start.bat`**. It starts the local server and opens
   <http://localhost:5188> in your browser (Chrome or Edge recommended).
3. Leave the black server window open while you work.

Running through `start.bat` matters: songs, samples and your own sounds are then saved as real
files on disk (see [§13](#13-saving-the-storage-folder-autosave-parts-library)). The app also works as
a plain web page without the server: in Chrome or Edge it saves into a folder you pick. Opening
`index.html` directly works too, but then everything is kept only in the browser's storage and
samples, the algorithmic reverb and true-peak limiting are not available.

After changing app files (or `server.js`), reload the page (and restart `start.bat` for
server changes).

---

## 2. The screen

The window always fills the screen; nothing important scrolls away.

```
┌ Top bar ────────────────────────────────────────────────────────────────────────────┐
│ Patterns|Lines  ▶ ●  Song|Part  position  ↶ ↷  BPM Time Swing  🎹 🔊   name Save File A− A+ ? │
├ Song bar: length · sections · playhead · loudness ──────────────────────────────────┤
│ Browser       │ View tabs (tracks / ✎ Lines / ♫ Song / 🎚 Mixer)  + Add track        │
│ Sounds        │ Part bar (Patterns: the open track's sound and parts)                │
│ Parts         │                                                                      │
│ Songs         │                 the editor                                           │
│               ├──────────────────────────────────────────────────────────────────────┤
│               │ Panel: Sound | Effects of the selected track                         │
├ Status bar: what just happened / what to do next ────────────────────────────────────┤
```

| Part | What it does |
|---|---|
| **Top bar** | ▶ play / stop (Space) · ● record (R) · **Song / Part** — what ▶ plays (see below) · position (bar · beat) · undo / redo · **BPM**, **Time** signature, **Swing** · 🎹 MIDI keyboard · 🔊 monitor volume (only what you hear, not part of the mix) · song name · **Save** · **File ▾** · **A− / A+** UI size · **?** help |
| **Song bar** | The whole song at a glance: its length (m:ss with tempo changes, and bars), the sections (markers) as coloured blocks, the loop, the playhead and the position. **Click a section to loop it**, click outside the sections to stop looping. On the right: loudness while playing, and **⚠ Limiter** in red when the mix is too hot ([§8](#8-master-loudness-and-true-peak)). |
| **Browser** (left) | **Sounds** — every sound, searchable ([§6](#6-instruments-and-their-sounds)) · **Parts** — your library of riffs and beats ([§13](#13-saving-the-storage-folder-autosave-parts-library)) · **Songs** — saved songs and the storage folder · **Tab** — type the frets of a guitar / bass tab (Songsterr…), read the notes to place. Drag its edge to resize; **Ctrl+B** hides / shows it. |
| **View tabs** | Patterns: one tab per track, **♫ Song**, **🎚 Mixer**. Lines: **✎ Lines**, **🎚 Mixer**. **+ Add track / + Add line** opens the sound browser. Right-click a track tab for its options. |
| **Panel** (bottom) | **Sound** — the selected track's instrument controls · **Effects** — its mixer effects. It follows what you select: a track tab, a line, a Song lane, a Mixer strip (a bus, Reverb, Delay or the Master shows its effects). Drag its top edge to resize; double-click the edge or **Ctrl+P** folds it. |
| **Status bar** | The latest message: what was done, or a hint for the next step. |

**What ▶ plays — Song | Part.** On a track tab (Patterns) you choose: **Part** loops only the
open part, **Song** plays the whole song (the editor lights up where its part plays). The
Song, Mixer and Lines views always play the whole song — or its loop.

**UI size.** **A− / A+** (or **Ctrl + =** / **Ctrl + −**) scales everything from 80 % to 175 %;
**Ctrl + 0** returns to automatic: 110 % on screens from 1900 px wide, 120 % from 2400 px (a 27"
1440p monitor), 135 % from 3200 px. Bigger screens get more room for the editors, not wider
margins. Your choice is remembered.

**Menus everywhere.** Right-click track tabs, part chips, line names, notes, empty space,
markers. **More ▾** buttons hold the less frequent actions. **File ▾** has new songs,
templates, open / save, export, imports and settings. **?** (or F1) shows help and shortcuts.
File ▾ → *Show hints in the editors* turns on the instruction lines inside each editor.

**Mistakes are cheap.** Everything is undoable (**Ctrl+Z / Ctrl+Y**, 200 steps). Deleting a
track, line or part, or clearing notes, happens at once and offers **Undo** in a message.

---

## 3. Two kinds of songs: Lines and Patterns

Switch with **Patterns | Lines** at the top left. Each mode keeps its own open song while you
switch, so nothing is lost.

| | **Lines** | **Patterns** |
|---|---|---|
| Idea | Every instrument is **one line** on one shared timeline. You write each melody right where it plays. | Every track has **parts** (riffs, beats, phrases). You arrange copies of parts on the **Song timeline** (like FL Studio's playlist). |
| Good for | Writing a whole song top to bottom, seeing every instrument together. | Loop-based work: build a few parts, then arrange and repeat them. |
| Views | ✎ Lines · 🎚 Mixer | a tab per track · ♫ Song · 🎚 Mixer |

**Convert** between them any time: File ▾ → *Convert to Patterns / Lines song*. Lines →
Patterns turns each section (between markers, or every 4 bars) of each line into a part;
identical sections share one part. Patterns → Lines writes every clip out as notes. The result
opens as a new, unsaved song; the original stays as it was.

**Start from a template:** File ▾ → New song → *Metal* (160 BPM, double-tracked rhythm
guitars), *Grunge* (110 BPM, loose humanized drums, swing), *Synth-pop* (118 BPM, chords
ducking under the kick), *Trap* (140 BPM, rolling hats, 808 glide), or empty Lines /
Patterns. Each comes with instruments, sections and a first groove to build on.

---

## 4. Writing notes — the Lines view

Each line has a **header** on the left (name, M mute, S solo, its sound, ↑ ↓ move, − + height,
× delete) and its notes on the right. Above: the **ruler** (bars, markers, loop). Below: the
**velocity** strip of the selected line, the **automation** lane and the horizontal scrollbar.
Only the list of lines scrolls up and down.

**Notes**

| Do | How |
|---|---|
| Add a note | click in a line (it plays); drag right while adding to set its length |
| Move a note | drag it (time and pitch) |
| Resize | drag its right end |
| Delete | right-click it (keep the button down and drag to delete several), or select + **Delete** |
| Select | **Ctrl + drag** a box · **Shift + click** adds / removes one · **Ctrl + A** the whole line |
| Move the selection | drag a selected note · **Shift + ← / →** one 16th (Ctrl: a beat) |
| Transpose | **Shift + ↑ / ↓** a semitone · **Ctrl + Shift + ↑ / ↓** an octave |
| Copy / cut / paste / duplicate | **Ctrl + C / X / V / D** (paste goes right after the selection — press again to keep going; select another line of the same kind to paste there) |
| Velocity (how hard) | drag the bars in the velocity strip (for drums: click a drum's name in the line first) |
| Options | right-click a selection (copy, transpose, technique, save to the library, delete) or empty space (paste here, insert from the library, add a marker, line options) |

While notes are selected, a selection bar appears over the top with the same actions (and the
playing techniques for guitar / bass / sampler lines).

**Toolbar:** + Add line · ↔ − + horizontal zoom (Ctrl + wheel) · ↕ − + row height
(Alt + wheel) · **Grid**: 1/16, 1/32, 1/16 triplet, 1/8 triplet (where clicks put notes and how
long new notes are) · **Fit song** · **+ Marker** · **More ▾** (insert / delete bars, MIDI
import / export, convert) · **⟲ Loop** with *from / to* (bar, bar.beat or bar.beat.step).

**Line header:** double-click the name to rename it, right-click for all line options (size,
move, select all, save the line to the library, clear, delete). The smallest size is a
one-row overview — click it to open it again.

**Playing a line from the keyboard:** click a line to select it, then play. Pitched lines:
**Z S X D C V G B H N J M ,** = one octave (white and black keys), **[ / ]** octave down / up.
Drum lines: the letter shown for each drum (Z kick, X snare, C clap, V closed hat, B open hat,
A S D toms, F rim, G cowbell, N ride, M crash).

**Audio lines** (recordings, imported files): import a file onto the line, drag clips to move
them, right-click to delete, double-click to set a clip's volume.

---

## 5. Patterns: track editors and the Song timeline

### Track tab
The **part bar** shows the track's name, its **sound**, and chips for its **parts**: click a
chip to edit it, double-click to rename, right-click for options. **+ New** (empty part),
**Duplicate**, **More ▾** (rename / clear / delete the part, save it to the library, add one
from the library, MIDI import / export, rename / delete the track, change its sound).

**Drum editor:** compact pads to hear each drum (or press its key), and a step grid — click
cells to place hits (drag to paint), velocity strip below. The part's length follows its
content; drag the ▼ marker on the ruler to make it longer, double-click the ruler for auto
length. Hits placed in the shaded bar extend the part.

Which notes make which chord, with examples for every sound: [CHORDS.md](CHORDS.md).

**Piano roll** (synth, guitar, bass, sampler): a playable keyboard row (or the computer
keys, **Oct − / Oct +**) and the roll: click to add, drag to set length, drag to move, drag the
end to resize, right-click to delete. **Technique** (guitar / bass / sampler): pick one, then
click notes to switch it on / off ([§10](#10-performance-swing-humanize-double-tracking-techniques)).
Velocity strip below.

### ♫ Song timeline
One lane per track. Pick a part in a lane's header menu, then:

| Do | How |
|---|---|
| Place the selected part | click the lane (Shift + click places it on top of another clip) |
| Move a clip | drag it · **Ctrl + drag** copies it |
| Repeat / shorten | drag the clip's right edge |
| Ignore snap | hold **Alt** |
| Delete a clip | right-click it |
| Edit its part | double-click it (opens the track tab) |
| Loop | drag on the ruler; click the ruler to clear |
| Zoom | Ctrl + wheel, − / +, **Fit song** |

**Snap**: Auto (follows the zoom), Bar, Beat, Off. **Lanes**: Auto · fit (every lane fits the
window) or a fixed height. **More ▾**: markers, insert / delete bars, clear the timeline,
convert to Lines. Click a lane's name to show that track in the panel.

---

## 6. Instruments and their sounds

**Adding a sound:** Browser → **Sounds**. Search (e.g. "bass", "pad", "metal"), browse the
categories, **click a sound to hear it**, **+** (or double-click) adds a new track / line with it,
**⇄** gives that sound to the selected track (same kind of instrument), **★** marks a
favourite. Favourites and recently used sounds are listed at the top. Press **Enter** in the
search box to add the first match.

Changing a track's sound keeps its notes; its sound tweaks are reset. Every sound has a
measured level, so a new track starts out balanced with the others at 0 dB.

**Sound panel** (bottom panel → **Sound**): every instrument's controls. Double-click any
slider to put it back to the preset's value; **Reset to preset** undoes all tweaks. Tweaks are
saved with the track. Every numeric control can also be automated ([§9](#9-arranging-markers-bars-loops-automation-tempo)).

### Synth (78 sounds)
A full synthesizer, in four tabs:

- **Sound** — **Engine**: *Analog* (subtractive), *FM* (electric pianos, bells, mallets), *Organ*
  (additive) · Level · **Mono** (one note at a time) · **Glide** (portamento) · three
  **oscillators** (wave saw / square / triangle / sine / off, level, pitch in semitones, fine
  tune, **unison** voices 1–8, **detune** spread, stereo **width**) · Sub oscillator · Noise ·
  Drive. FM: ratio, brightness (index), how fast it fades, detune, tine.
- **Filter** — low-pass / high-pass / band-pass, cutoff, resonance, key tracking, envelope
  amount, with its own **ADSR**. The curve and the envelope are drawn — drag them.
- **Envelopes** — the volume **ADSR** (drag the picture: attack peak, decay corner + sustain
  level, release end) and a pitch drop.
- **Modulation** — vibrato (depth, rate, delay) and an **LFO** to filter cutoff (wobble),
  volume (tremolo), pan (auto-pan) or pitch (siren), free in Hz or synced to the tempo
  (1 bar … 1/16, triplet).

**Save as preset…** keeps your sound in **My sounds** (for any synth track in any song; a saved
song carries copies of the ones it uses, so it plays right on another computer).

### Drum kit (11 kits)
Synthesized kits (Hard, 909, Trap, Lo-Fi, Rock, Metal, Grunge, Jazz, 808, House, Industrial)
and any **sampled kit** you add ([§12](#12-samples-real-drums-cabinets-rooms-any-recording)).
Sound panel: per drum **Tune** (±12 semitones), **Decay** (25–200 %), **Level** — in three tabs
(Kit & snare · Cymbals · Toms & more) — and **Layer kit**: another kit (synth or sampled)
playing together with it at its own level, e.g. a sampled kit's crack on top of a synth kit's
body.

### Electric guitar (16 sounds)
A physical string model through an amp. **Amp**: distortion on / off, drive, bass / mid /
treble, volume, **Cabinet** (built-in or any cabinet impulse response you add).
**Guitar**: pickup (neck / middle / bridge), pick attack, sustain. **Playing**: palm mute,
strum speed and direction (chords are strummed; same pitch again cuts the previous note).

### Bass guitar (11 sounds)
The same idea with a bass string model. **Amp**: distortion, dirt type (grind / fuzz),
drive, blend (clean + dirty), compressor, tone, volume, cabinet. **Bass**: pickup
(neck / both / bridge), play with pick or fingers, attack, sustain. Palm mute.

### Sampler
Plays any audio file chromatically. Root note (the pitch the recording is), fine tune, start
point, **mode** (*Gate* while held · *One-shot* always the whole file · *Loop*), attack,
release, low-pass, gain. Import a file: Browser → Sounds → *Import your own* → Sample → Sampler.

### Audio track
For vocals, recorded guitar or any file: clips placed on the timeline that play as recorded,
through the whole mixer chain.

---

## 7. The Mixer and effects

**🎚 Mixer** shows a strip per track, the group buses, the shared **Reverb** and **Delay**
returns and the **Master**. Per strip: level meter, fader (dB; double-click = 0 dB), pan
(double-click = centre), M / S, and badges for the effects in use. **Click a strip** to edit its
effects in the panel (Effects tab). **+ Bus** adds a group bus.

**Track / bus effects** (panel → **Effects**), in three tabs:

- **EQ** — a drawn curve you can drag: low cut, low shelf (gain + frequency), two bell bands
  (gain, frequency, Q — mouse wheel over a dot changes its width), high shelf, high cut.
- **Dynamics** — **compressor** with threshold (0 = off), ratio, attack, release, make-up and
  a live gain-reduction meter (the numbers are honest: the browser's hidden auto make-up is
  removed) · gate · transient shaper (attack / sustain) · drive (saturation) · **de-esser**
  (amount + frequency) · **stereo width** 0–200 % · chorus.
- **Sends & routing** — reverb and delay sends · **sidechain** (duck by another track — a
  drum track ducks on its kicks only; amount, release) · **double-track**, humanize
  ([§10](#10-performance-swing-humanize-double-tracking-techniques)) · **Send to** a group bus.

**Group buses** — send several tracks (all guitars, all drums) to one bus: one fader and one
effect chain for the group. Rename / delete a bus from its panel.

**Reverb** (shared) — Room: *synthetic room*, *algorithmic room / hall / plate* (live decay
and damping) or any reverb impulse response you add · decay / room size · pre-delay · low cut
and high cut for the reverb's sound. **Delay** (shared) — time synced to the tempo (1/16 …
1/2, dotted), feedback (each repeat a little darker).

---

## 8. Master, loudness and true peak

Signal flow of the master: every track and both returns → −9 dB headroom → Master fader →
**Glue** (gentle bus compressor) → **Multiband** (3-band compressor) → **Loudness** (how hard
the mix is pushed) → **true-peak limiter** (ceiling −1.2 dBTP) → output.

- At 0 dB faders and 0 dB Loudness a typical mix lands near **−14 LUFS** (the streaming
  level) with the limiter barely working. Push **Loudness** to go louder on purpose:
  about −14 LUFS for streaming, −10…−8 for a loud rock / metal master.
- The limiter catches peaks **between samples** too (4× oversampled), so the export stays
  under −1 dBTP — what Spotify / Apple Music ask for, so encoding to Ogg / AAC can't clip.
- **Mixer → Master** (panel → Effects) shows LUFS short-term and integrated, the limiter's
  average gain reduction, the true peak since ▶, a spectrum, and **Reference A/B**: load a
  finished song, switch A (your mix) / B (the reference) in sync while playing, with
  *match loudness* to compare tone and balance rather than volume.
- **⚠ Limiter −x dB** in the song bar (red) = the limiter is squashing the mix by more than
  3 dB on average. Pull the loudest faders (or Loudness) down until it disappears.

---

## 9. Arranging: markers, bars, loops, automation, tempo

- **Markers / sections** (Intro, Verse, Chorus…): Lines — double-click the ruler or
  **+ Marker**; click a marker to loop its section; right-click it to loop / rename / delete.
  Song — More ▾ → markers. Sections also show in the song bar (click = loop).
- **Insert / delete bars** across every track (notes, clips, automation, markers and the loop
  move together): More ▾ in Lines or Song. In Lines, deleting bars can take the loop region.
- **Loop**: drag on the ruler (Lines: drag its edges / middle, type *from / to*, **L** on/off).
- **Time signature**: the *Time* field (4/4, 3/4, 6/8, 7/8, 5/4… one per song).
- **Automation** — values that change over the song. Open the **Automation** strip (under the
  Lines, or under the Song timeline), pick what it changes (● = has points): a track's / bus'
  volume, pan, low-pass, high-pass, reverb / delay send, **any instrument sound control**
  (amp drive, synth cutoff, drum tune…), the master volume (fades) or **Song · Tempo** (tempo
  changes and ramps). Click = add a point, drag = move, right-click = delete,
  Shift + drag = draw. ✕ clears the lane. The export follows it exactly.

---

## 10. Performance: swing, humanize, double-tracking, techniques

- **Swing** (top bar, 50–75 %): pushes every off-beat 16th late. 58 = light groove, 66 =
  triplet shuffle.
- **Humanize** (Effects → Sends & routing): timing spread (ms) and velocity spread per track.
  Deterministic — the export sounds like what you heard.
- **Double-track** (guitar, bass, synth): a second, independent take panned against the
  first — the classic metal / grunge rhythm wall.
- **Playing techniques** (guitar, bass, sampler) per note: **palm mute** (P in Lines), bend
  ½ / 1, vibrato, slide in, slide out, **slide to next** (hit once, the ringing note or chord
  slides to the one that starts where it ends, which isn't hit again). Lines: select notes → selection bar or right-click →
  Technique. Piano roll: the Technique selector, then click notes.

---

## 11. Recording: keyboard, MIDI keyboard, microphone

- **Notes from the computer keyboard**: arm **●** (or R), press ▶, play the keys of the open
  track / selected line — notes land on the grid where you play them.
- **MIDI keyboard / pads**: click **🎹** once (the browser asks for permission). It plays the
  open track / selected line, records with velocity and real note lengths while ● is armed;
  drums use the General MIDI map (36 kick, 38 snare, 42 hat…).
- **Microphone / audio interface** onto an audio track: ● Arm on the track, then ● and ▶.
  Takes are saved as 24-bit WAV in `samples/user`. Input monitoring with 🎧 (use headphones);
  if takes land early or late, set File ▾ → *Recording latency*. Ctrl+Z removes a take.

---

## 12. Samples: real drums, cabinets, rooms, any recording

Sound Pad ships without recordings (licensing). Adding a few is the biggest upgrade for rock
and metal: a multi-velocity drum kit and a couple of cabinet impulse responses.

**Getting them** (check each licence — royalty-free / CC0 is safe for releases, CC-BY needs a
credit): drum one-shots from freesound.org (filter CC0), MusicRadar *SampleRadar*, 99Sounds ·
guitar / bass cabinet IRs from free IR packs (e.g. God's Cab, OwnHammer and York Audio
freebies) · reverb IRs from the OpenAIR library, Voxengo IMreverbs, Samplicity's free
Bricasti set.

**Adding them** — easiest: Browser → Sounds → *Import your own* (or File ▾ → Import audio):
*Sample → Sampler*, *Drum kit folder*, *Cabinet IR*, *Reverb IR*. Or copy files into the
samples folder and reload the page:

```
samples/
  drums/<Kit name>/   kick.wav, snare_v1.wav, snare_v2.wav, hat.wav, open.wav, ride.wav …
  instruments/        single notes → Sampler sounds
  ir/cab/             cabinet IRs (short mono WAV)
  ir/reverb/          reverb IRs
  user/               your imports and recordings
```

- **Drum kits**: a file's name says its pad — `kick`, `snare`, `clap`, `hat`, `open`, `ltom`,
  `mtom`, `htom`, `rim`, `cow`, `ride`, `crash`, or common names (BD, SD, HH, OH, Floor Tom…);
  folders named "Kick", "Snare"… work too. `_v1`, `_v2`… = velocity layers (1 = softest).
  Several files for one pad take turns (round robin). The kit appears as "<name> (sampled)";
  missing pads use the synth kit; a closed hat chokes a ringing open hat.
- **Cabinet IRs**: pick in a guitar / bass track's Sound → **Cabinet**; each IR is level-matched
  to the built-in cabinet, so switching changes tone, not volume.
- **Reverb IRs**: Mixer → Reverb strip → Effects → **Room**.
- WAV at 44.1 / 48 kHz is best; MP3, OGG, FLAC, AIFF, M4A also load.

---

## 13. Saving, the storage folder, autosave, parts library

- **Save**: the **Save** button or **Ctrl+S** (under the name in the top bar; the same name
  overwrites, a new name — File ▾ → *Save as…* — keeps the old song). **Open**: Browser →
  **Songs** (double-click or *Open*). Lines and Patterns songs are listed together.
- **Storage folder**: Browser → Songs → **📁 Storage folder…** (or File ▾): any folder on your
  computer, e.g. `D:\Music\Sound Pad` — optionally copying what you already have. It holds
  `songs/`, `samples/`, `parts/` (the library), `presets.json` (My sounds) and `autosave/`.
  By default everything stays next to the app (`storage/`, `samples/`, …).
- **Without `start.bat` (as a web page, Chrome / Edge)**: the first Save asks you to pick a folder.
  Everything stays inside it, in the same layout as above, so `start.bat` can use the same folder. If
  it already has other files in it, a `Sound Pad` folder is created there. Each browser on each
  computer remembers its own folder; when the browser wants your OK again, press **Reconnect**.
  For several computers, pick a folder that OneDrive / Google Drive / Dropbox syncs. If a song
  was changed elsewhere since you opened it, Save asks: *Replace it* or *Keep both*.
- **Song files**: File ▾ → *Download song file* / *Open song file…* moves one song by hand
  (recordings and samples aren't inside). In browsers without folder support, Save does this.
- **Autosave**: the open song is saved every 8 seconds (and when the page closes) into the
  storage folder. Next time, a bar offers **Restore / Discard**. As a web page, the browser also
  keeps a copy of unsaved work about a second behind you.
- **Parts library** — riffs, beats and melodies to reuse in any song. *Save*: right-click a part
  chip / a selection / a line → Save to the library, or Browser → **Parts** → *⤓ Save*.
  *Use*: Browser → Parts → **▶** hear it with the open track's sound → **Insert** (Patterns: a
  new part on the open track; Lines: pasted into the selected line). Drum parts fit drum tracks,
  note parts the others.

---

## 14. Export: WAV, MP3, stems, MIDI

File ▾ → **Export**:

| Format | For | Notes |
|---|---|---|
| **WAV 16-bit** | release | dithered; reports length, integrated LUFS and true peak |
| **WAV 24-bit** | mastering elsewhere | |
| **MP3 320 kbps** | sharing | |
| **Stems** | mixing in another DAW | one 24-bit WAV per track, all the same length (drop them in at 0:00); master glue / loudness left out, sidechain ducking kept |
| **MIDI file** | other apps, chord / melody packs | one track per track / line, drums on channel 10, tempo changes and time signature, triplets exact |

The export renders faster than real time through exactly the same chain you hear (mute / solo
respected); the monitor volume is not part of it. **Import MIDI**: File ▾ → Import MIDI file
(Lines: every MIDI track becomes a line; Patterns: one track → a new part on the open track,
several → new tracks placed at bar 1).

---

## 15. Keyboard shortcuts

| Keys | Action |
|---|---|
| **Space** | play / stop |
| **R** | arm recording |
| **Ctrl+Z / Ctrl+Y** (Ctrl+Shift+Z) | undo / redo |
| **Ctrl+S** | save |
| **Ctrl+B** | show / hide the browser |
| **Ctrl+P** | fold / unfold the bottom panel |
| **Ctrl + = / − / 0** | UI size bigger / smaller / automatic |
| **? / F1** | help |
| Lines **Ctrl+C / X / V / D / A** | copy / cut / paste / duplicate / select all in the line |
| Lines **Shift+↑ / ↓**, **Ctrl+Shift+↑ / ↓** | transpose a semitone / an octave |
| Lines **Shift+← / →** | move the selection |
| Lines **Delete**, **Esc** | delete / deselect the selection |
| Lines **L**, **P** | loop on / off, palm mute on the selection |
| **Z S X D C V G B H N J M ,** | play notes (pitched track / line); **[ ]** octave (Lines) |
| **Z X C V B N M A S D F G** | play drums (drum track / line) |
| **Ctrl + wheel / Alt + wheel / Shift + wheel** | zoom / row height / scroll sideways |

---

## 16. Sound list

All levels are measured: on a standard phrase each sound hits its category's loudness, so new
tracks start balanced.

- **Drum kits (11)**: Hard, 909, Trap, Lo-Fi, Rock, Metal, Grunge, Jazz, 808, House, Industrial
  (+ your sampled kits).
- **Guitar (16)**: Clean, Funk, Jazz, Crunch, Rock Lead, Metal Rhythm, Grunge Rhythm, Modern
  Metal, Thrash Rhythm, Doom / Stoner, Punk Rhythm, Blues Drive, Solo Lead, Country Twang,
  Indie Clean, Bright Strum.
- **Bass guitar (11)**: Metal, Grunge, Sludge, Rock Pick, Finger, Punk, Doom, Modern Metal, Jazz,
  Funk, Vintage.
- **Synth bass (16)**: Growl, Sub, 808, Reese, Acid, Pluck, Wobble, 808 Glide, Fat Mono, Rubber,
  Organ, FM, Distorted Saw, Talking, Synthwave, Detuned Sub.
- **Lead (13)**: Saw, Square, Supersaw, Whistle, Glide, Chip, Fifth, Screamer, Soft Sine, FM,
  Pulse, Portamento Saw, Retro Square.
- **Pad (13)**: Warm, Dark, String Ensemble, Glass, Sweep, Choir, Evolving, Bright, Ambient,
  Pulse, Glass Bells, Dark Drone, Space.
- **Keys (17)**: Electric Piano, Soft Keys, Organ, Bell, Mallet, Pluck, Brass Stab, Vibe Keys,
  Arp Pluck, Funky Clav, Toy Piano, Celesta, Marimba, Harpsichord, Soft EP, Church Organ,
  Rock Organ.
- **Pluck (5)**: Kalimba, Harp Pluck, Synth Guitar, Bright Pluck, Steel Drum.
- **Orchestral (6)**: Brass Section, Legato Strings, Pizzicato, Cello, Flute, French Horn.
- **FX (8)**: Noise Riser, Downlifter, Laser Zap, Wind, Sweep Up, Impact Boom, Siren, Robot Blips.
- **My sounds**: your saved synth presets · **Sampler**: your instrument samples · **Audio track**.

---

## 17. Troubleshooting

| Problem | Fix |
|---|---|
| No sound at all | Click anywhere first (browsers start audio only after a click). If a red bar says the device stalled / the signal is invalid, press **Restart audio** (the song is untouched). |
| "Saving to browser storage" | You opened `index.html` directly — start with `start.bat` to save files in a folder. |
| "Your folder isn't connected" | Press **Reconnect** and allow access. If the folder was moved or renamed: **Choose another…** and pick it again. |
| New samples don't show | Reload the page (folders are read when it loads); check the file names (§12). |
| A change to the app doesn't show | Reload; for `server.js` changes, close and restart `start.bat`. |
| The mix sounds squashed, ⚠ Limiter is red | Pull the loudest faders or Master → Loudness down. |
| Everything too small / big | A− / A+ in the top bar (Ctrl+0 = automatic for the screen). |
| Recorded takes are late / early | File ▾ → Recording latency. |

---

## 18. For developers: how it's built

Vanilla JavaScript + Web Audio, no build step, no dependencies (the MP3 encoder
`js/vendor/lame.min.js` is vendored LGPL code, loaded only when exporting MP3). `server.js` is a
zero-dependency Node server: static files, songs, samples (list + upload), parts, presets,
autosave and the storage-folder setting (`soundpad.config.json`; `SOUNDPAD_CONFIG=<file>` runs a
second, separate instance — used for testing on another `PORT`).

| Area | Files |
|---|---|
| App shell, focus, dock, file menu | `app.js`, `ui.js` (UI size, menus, dialogs, toasts, splitters, help), `browser.js`, `tab-helper.js` (tab → notes), `templates.js`, `song-overview.js` |
| Audio core | `engine.js` (context, scheduler, master chain), `limiter-worklet.js` (true-peak limiter), `dynamics-worklet.js` (gate / transients), `reverb-worklet.js`, `mix.js` (channel strip, buses, FX returns), `loudness.js` |
| Instruments | `instruments.js` (registry), `synth.js`, `drums.js`, `guitar.js`, `bass-guitar.js`, `sampler.js`, `audio-track.js`, `perform.js` (humanize, swing, double-tracking, techniques), `slides.js` (slide to next) |
| Songs | `project.js` (Patterns model), `lines.js` (Lines model), `arrange.js`, `automation.js`, `timing.js` (meter + tempo map), `player.js`, `history.js` |
| Views | `lines-view.js`, `song-view.js`, `piano-roll.js`, `drum-view.js`, `audio-view.js`, `mixer-view.js`, `param-panel.js`, `graphs.js`, `velocity-lane.js`, `automation-lane.js`, `length-ruler.js` |
| I/O | `store.js` (server / local folder / browser), `local-folder.js` (File System Access), `samples.js`, `export.js`, `midi.js` (Web MIDI), `midi-file.js`, `recorder.js` + `recorder-worklet.js`, `reference.js`, `parts-library.js` |

Conventions worth knowing:
- Every canvas view uses `SoundPad.UI.pt(e, el)` for mouse positions and `SoundPad.UI.dpr()` for
  its pixel ratio (the UI size is CSS zoom on `<body>`).
- Live playback and the offline export share the same graph code, so what you hear is what
  you export. Changes are verified by rendering offline and measuring (LUFS, true peak,
  pitch), not by ear only.
- Web Audio's low-pass / high-pass Q is in dB (Butterworth = −3.01), and the
  DynamicsCompressor adds a hidden make-up gain — both are accounted for in `mix.js`.
