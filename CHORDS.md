# Notes and chords for every instrument

Which notes to place for guitar, bass, synths and drums in Sound Pad. Note names are the ones on the
left edge of the editor.

- **One note = one string.** A chord = several notes that start in the same column.
- **Bold** names in the tables, like **E7**, are chord names. Place the notes listed next to them.
- Each row up = one fret higher. `#` = the black keys.
- A bar of 4/4 has **16 columns**: beats start in columns 1, 5, 9 and 13.

**New here, or stuck? Start with [Work it out yourself](#work-it-out-yourself).**

Contents: [Work it out yourself](#work-it-out-yourself) · [Guitar](#guitar--standard-tuning-e-a-d-g-b-e) · [Bass](#bass--standard-tuning-e-a-d-g) ·
[Tunings](#tunings-metal--grunge) · [Any chord](#build-any-chord) · [Chord orders](#chord-orders-that-work) · [Reading tabs](#reading-tabs-songsterr-ultimate-guitar) ·
[Example in E A D G for every sound](#example-the-chords-e--a--d--g-in-every-sound) ·
[Solos](#solos-and-melodies) · [Synths](#synths) · [Drums](#drums)

---

## Work it out yourself
Two separate skills. To copy a song you only need the first one: the tab already tells you which strings to play.

**Quickest way:** in Sound Pad, open **Tab** in the browser on the left, type the frets next to their strings and read the notes.

### Where to look

| My question | Answer |
| --- | --- |
| Which note is this number in a tab? | [Step 1](#step-1-from-a-tab-number-to-a-note) below, or the [neck table](#every-note-on-the-neck) |
| It looks like a power chord, which notes? | [Power chords by fret](#power-chords-by-fret) |
| Which chord do these notes make? | [Step 2](#step-2-which-chord-is-it) below |
| I know the chord's name, which notes? | [Chord table](#power-major-and-minor-chords), [Open chords](#open-chords), [Any chord](#build-any-chord) |
| How long is each note? | [Rhythm](#rhythm) |
| What does this sign mean? | [Signs](#signs) |
| The tab's letters aren't E A D G B E | [Tunings](#tunings-metal--grunge) |
| What should the bass play? | [What to play under a chord](#what-to-play-under-a-chord) |
| Which chords sound good together? | [Chord orders](#chord-orders-that-work) |
| Which notes for a solo? | [Solos](#solos-and-melodies) |

### Step 1: from a tab number to a note
1. **Find the string.** Look at the letter on the left of the tab. The bottom line is the thick low E.
2. **Start at its open note.** Thick to thin: **E2 · A2 · D3 · G3 · B3 · E4**. Worth memorizing. (Bass: **E1 · A1 · D2 · G2**.)
3. **Count up one note per fret**, in this order:

   **C → C# → D → D# → E → F → F# → G → G# → A → A# → B →** back to C

   There is no E# or B# here: E goes straight to F, B straight to C. The octave number goes up at **C**: after B2 comes C3.
4. **Place it in Sound Pad.** Or skip the counting: find the open string's row and go up one row per fret.

| Tab | Start at | Count | Result |
| --- | --- | --- | --- |
| low E 2 | E2 | F2, F#2 | **F#2** |
| A 4 | A2 | A#2, B2, C3, C#3 | **C#3** |
| A 3 | A2 | A#2, B2, C3 | **C3** |
| D 0 | D3 | nothing to count | **D3** |
| B 5 | B3 | C4, C#4, D4, D#4, E4 | **E4** |

### Step 2: which chord is it?
1. Take the **lowest note**. It usually names the chord.
2. **Count the rows** from it up to each other note.
3. Over 12? **Subtract 12.** Exactly 12 or 24 is the same note again, so ignore it.
4. Compare what's left:

| Rows above the lowest note | Chord |
| --- | --- |
| 7 | power chord |
| 4 and 7 | major |
| 3 and 7 | minor |
| 2 and 7 | sus2 |
| 5 and 7 | sus4 |
| 4, 7 and 10 | 7 |
| 3, 7 and 10 | m7 |
| only 5 | a power chord upside down: the **upper** note names it |

Example, `x35xxx` then `xxx55x` (A 3, D 5, G 5, B 5): the notes are C3 · G3 · C4 · E4. Rows above C3: 7, 12, 16.
12 is ignored, 16 − 12 = 4. That leaves 4 and 7: **C major**.

If the numbers match nothing, the lowest note may not be the chord's name, or it's a rarer chord. Just copy the notes; it will sound right.

### Step 3: put it on the timeline
1. The first note of the bar starts in column 1.
2. Its length comes from [Rhythm](#rhythm). The next note starts where that length ends, even if "let ring" makes the note itself longer.
3. At the end of a 4/4 bar you must have used 16 columns.

### Practice
Work out the notes, then the chord. Tabs are written from the thick string to the thin one.

| No. | Tab |
| --- | --- |
| 1 | low E 3 |
| 2 | D 2 |
| 3 | B 1 |
| 4 | low E 3 + A 5 |
| 5 | A 7 + D 9 |
| 6 | A 3 + D 5 + G 5 |
| 7 | A 3 + D 2 + G 0 + B 1 + high E 0 |
| 8 | low E 0 + A 2 + D 2 + G 0 + B 0 + high E 0 |
| 9 | low E 5 + A 7 + D 7 + G 6 + B 5 + high E 5 |
| 10 | A 0 + D 2 + G 2 + B 1 + high E 0 |

<details>
<summary>Answers</summary>

| No. | Notes | Rows above the lowest | It is |
| --- | --- | --- | --- |
| 1 | G2 | — | a single note |
| 2 | E3 | — | a single note |
| 3 | C4 | — | a single note |
| 4 | G2 · D3 | 7 → 7 | G power chord |
| 5 | E3 · B3 | 7 → 7 | E power chord |
| 6 | C3 · G3 · C4 | 7, 12 → 7 | C power chord |
| 7 | C3 · E3 · G3 · C4 · E4 | 4, 7, 12, 16 → 4 and 7 | C major |
| 8 | E2 · B2 · E3 · G3 · B3 · E4 | 7, 12, 15, 19, 24 → 3 and 7 | E minor |
| 9 | A2 · E3 · A3 · C#4 · E4 · A4 | 7, 12, 16, 19, 24 → 4 and 7 | A major |
| 10 | A2 · E3 · A3 · C4 · E4 | 7, 12, 15, 19 → 3 and 7 | A minor |

</details>

**A good order to learn in:** frets 0–7 on the two thickest strings, then power chords from both of them, then the open chords.

---

## Guitar — standard tuning E A D G B E

### Every note on the neck
The top row is the thinnest string.

| String | open | fret 1 | fret 2 | fret 3 | fret 4 | fret 5 | fret 6 | fret 7 | fret 8 | fret 9 | fret 10 | fret 11 | fret 12 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **E (high)** | E4 | F4 | F#4 | G4 | G#4 | A4 | A#4 | B4 | C5 | C#5 | D5 | D#5 | E5 |
| **B** | B3 | C4 | C#4 | D4 | D#4 | E4 | F4 | F#4 | G4 | G#4 | A4 | A#4 | B4 |
| **G** | G3 | G#3 | A3 | A#3 | B3 | C4 | C#4 | D4 | D#4 | E4 | F4 | F#4 | G4 |
| **D** | D3 | D#3 | E3 | F3 | F#3 | G3 | G#3 | A3 | A#3 | B3 | C4 | C#4 | D4 |
| **A** | A2 | A#2 | B2 | C3 | C#3 | D3 | D#3 | E3 | F3 | F#3 | G3 | G#3 | A3 |
| **E (low)** | E2 | F2 | F#2 | G2 | G#2 | A2 | A#2 | B2 | C3 | C#3 | D3 | D#3 | E3 |

### Power, major and minor chords
Power chords for distortion, major / minor for clean sounds.

| Root | Power chord (5) | Major | Minor |
| --- | --- | --- | --- |
| **E** | E2 · B2 · E3 | E2 · B2 · E3 · G#3 · B3 · E4 | E2 · B2 · E3 · G3 · B3 · E4 |
| **F** | F2 · C3 · F3 | F2 · C3 · F3 · A3 · C4 · F4 | F2 · C3 · F3 · G#3 · C4 · F4 |
| **F#** | F#2 · C#3 · F#3 | F#2 · C#3 · F#3 · A#3 · C#4 · F#4 | F#2 · C#3 · F#3 · A3 · C#4 · F#4 |
| **G** | G2 · D3 · G3 | G2 · D3 · G3 · B3 · D4 · G4 | G2 · D3 · G3 · A#3 · D4 · G4 |
| **G#** | G#2 · D#3 · G#3 | G#2 · D#3 · G#3 · C4 · D#4 · G#4 | G#2 · D#3 · G#3 · B3 · D#4 · G#4 |
| **A** | A2 · E3 · A3 | A2 · E3 · A3 · C#4 · E4 | A2 · E3 · A3 · C4 · E4 |
| **A#** | A#2 · F3 · A#3 | A#2 · F3 · A#3 · D4 · F4 | A#2 · F3 · A#3 · C#4 · F4 |
| **B** | B2 · F#3 · B3 | B2 · F#3 · B3 · D#4 · F#4 | B2 · F#3 · B3 · D4 · F#4 |
| **C** | C3 · G3 · C4 | C3 · G3 · C4 · E4 · G4 | C3 · G3 · C4 · D#4 · G4 |
| **C#** | C#3 · G#3 · C#4 | C#3 · G#3 · C#4 · F4 · G#4 | C#3 · G#3 · C#4 · E4 · G#4 |
| **D** | D3 · A3 · D4 | D3 · A3 · D4 · F#4 · A4 | D3 · A3 · D4 · F4 · A4 |
| **D#** | D#3 · A#3 · D#4 | D#3 · A#3 · D#4 · G4 · A#4 | D#3 · A#3 · D#4 · F#4 · A#4 |

Any other power chord: root, **+7 rows**, **+12 rows**. For less weight leave out the third note.

### Open chords
The ringing chords most acoustic and clean parts use.

| Chord | Notes | Chord | Notes |
| --- | --- | --- | --- |
| **E** | E2 · B2 · E3 · G#3 · B3 · E4 | **Em** | E2 · B2 · E3 · G3 · B3 · E4 |
| **A** | A2 · E3 · A3 · C#4 · E4 | **Am** | A2 · E3 · A3 · C4 · E4 |
| **D** | D3 · A3 · D4 · F#4 | **Dm** | D3 · A3 · D4 · F4 |
| **G** | G2 · B2 · D3 · G3 · B3 · G4 | **C** | C3 · E3 · G3 · C4 · E4 |

Often used in grunge and blues:

| Chord | Notes | Feel |
| --- | --- | --- |
| **E7** | E2 · B2 · D3 · G#3 · B3 · E4 | blues |
| **A7** | A2 · E3 · G3 · C#4 · E4 | blues |
| **Dsus2** | D3 · A3 · D4 · E4 | open, floating |
| **Asus2** | A2 · E3 · A3 · B3 · E4 | open, floating |
| **Cadd9** | C3 · E3 · G3 · D4 · E4 | ballad |
| **Em7** | E2 · B2 · E3 · G3 · D4 · E4 | soft, dark |

---

## Bass — standard tuning E A D G

### Every note on the neck

| String | open | fret 1 | fret 2 | fret 3 | fret 4 | fret 5 | fret 6 | fret 7 | fret 8 | fret 9 | fret 10 | fret 11 | fret 12 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **G** | G2 | G#2 | A2 | A#2 | B2 | C3 | C#3 | D3 | D#3 | E3 | F3 | F#3 | G3 |
| **D** | D2 | D#2 | E2 | F2 | F#2 | G2 | G#2 | A2 | A#2 | B2 | C3 | C#3 | D3 |
| **A** | A1 | A#1 | B1 | C2 | C#2 | D2 | D#2 | E2 | F2 | F#2 | G2 | G#2 | A2 |
| **E** | E1 | F1 | F#1 | G1 | G#1 | A1 | A#1 | B1 | C2 | C#2 | D2 | D#2 | E2 |

### What to play under a chord
The same for power, major and minor chords.

| Guitar chord | Root (always fits) | Fifth | Octave |
| --- | --- | --- | --- |
| **E** | E1 | B1 | E2 |
| **F** | F1 | C2 | F2 |
| **F#** | F#1 | C#2 | F#2 |
| **G** | G1 | D2 | G2 |
| **G#** | G#1 | D#2 | G#2 |
| **A** | A1 | E2 | A2 |
| **A#** | A#1 | F2 | A#2 |
| **B** | B1 | F#2 | B2 |
| **C** | C2 | G2 | C3 |
| **C#** | C#2 | G#2 | C#3 |
| **D** | D2 | A2 | D3 |
| **D#** | D#2 | A#2 | D#3 |

---

## Tunings (metal / grunge)
There is no tuning setting: just use the lower notes.

| Tuning | Guitar strings, low to high | Lowest power chord | Bass strings |
| --- | --- | --- | --- |
| Standard | E2 · A2 · D3 · G3 · B3 · E4 | E2 · B2 · E3 | E1 · A1 · D2 · G2 |
| Half step down (Eb) | D#2 · G#2 · C#3 · F#3 · A#3 · D#4 | D#2 · A#2 · D#3 | D#1 · G#1 · C#2 · F#2 |
| Whole step down (D) | D2 · G2 · C3 · F3 · A3 · D4 | D2 · A2 · D3 | D1 · G1 · C2 · F2 |
| Drop D | D2 · A2 · D3 · G3 · B3 · E4 | D2 · A2 · D3 | D1 · A1 · D2 · G2 |
| Drop C# | C#2 · G#2 · C#3 · F#3 · A#3 · D#4 | C#2 · G#2 · C#3 | C#1 · G#1 · C#2 · F#2 |
| Drop C | C2 · G2 · C3 · F3 · A3 · D4 | C2 · G2 · C3 | C1 · G1 · C2 · F2 |
| Drop B | B1 · F#2 · B2 · E3 · G#3 · C#4 | B1 · F#2 · B2 | B0 · F#1 · B1 · E2 |

The guitar goes down to A1, the bass guitar down to B0.

---

## Build any chord
Pick a root note, then count rows up from it. This works from every note and on every instrument.

| Chord | Rows above the root | Example from E | Feel |
| --- | --- | --- | --- |
| **5 (power)** | 0, 7, 12 | E3 · B3 · E4 | distortion, any rock |
| **major** | 0, 4, 7 | E3 · G#3 · B3 | bright |
| **minor** | 0, 3, 7 | E3 · G3 · B3 | dark |
| **sus2** | 0, 2, 7 | E3 · F#3 · B3 | open |
| **sus4** | 0, 5, 7 | E3 · A3 · B3 | tense, wants to resolve |
| **7** | 0, 4, 7, 10 | E3 · G#3 · B3 · D4 | blues |
| **m7** | 0, 3, 7, 10 | E3 · G3 · B3 · D4 | soft, dark |
| **maj7** | 0, 4, 7, 11 | E3 · G#3 · B3 · D#4 | dreamy, clean only |
| **add9** | 0, 4, 7, 14 | E3 · G#3 · B3 · F#4 | ballad |
| **dim** | 0, 3, 6 | E3 · G3 · A#3 | horror, metal |
| **aug** | 0, 4, 8 | E3 · G#3 · C4 | strange, unsettled |

Two notes at once, for riffs and leads:

| Pair | Rows above | Example from E | Good for |
| --- | --- | --- | --- |
| **octave** | 12 | E2 · E3 | melodies over a wall of guitars |
| **fifth** | 7 | E2 · B2 | power chord, light |
| **fourth** | 5 | E2 · A2 | heavy riffs, same two notes as a power chord upside down |
| **tritone** | 6 | E2 · A#2 | evil, metal and doom |
| **major third** | 4 | E2 · G#2 | harmonised leads |
| **minor third** | 3 | E2 · G2 | harmonised leads, darker |
| **half step** | 1 | E2 · F2 | very harsh, for effects |

With heavy distortion use power chords and pairs; fuller chords get muddy.

---

## Chord orders that work
One bar per chord unless noted. "Lowest notes" is where each guitar chord starts; add **+7** and **+12** rows
for power chords. The bass plays the same notes one octave lower (12 rows down).

| Style | Chords | Lowest notes | How |
| --- | --- | --- | --- |
| **Grunge** | **E** – **G** – **A** – **C** | E2 – G2 – A2 – C3 | power chords, let them ring |
| **Grunge, darker** | **E** – **G** – **F#** – **F** | E2 – G2 – F#2 – F2 | power chords, slow |
| **Punk** | **E** – **A** – **B** – **A** | E2 – A2 – B2 – A2 | power chords, every second column |
| **Pop-punk** | **C** – **G** – **A** – **F** | C3 – G2 – A2 – F2 | power chords; clean: A is minor |
| **Metal** | **E** – **F** – **E** – **G** | E2 – F2 – E2 – G2 | palm-muted E between the chords |
| **Metal, epic** | **E** – **C** – **D** – **E** | E2 – C3 – D3 – E2 | power chords, 8 columns each also works |
| **Doom** | **E** – **A#** – **A** – **E** | E2 – A#2 – A2 – E2 | one chord per bar, very slow |
| **Ballad** | **E** – **C** – **G** – **D** | E2 – C3 – G2 – D3 | clean: E is minor, the rest major |
| **Sad, clean** | **A** – **F** – **C** – **G** | A2 – F2 – C3 – G2 | clean: A is minor, the rest major |

**12-bar blues** (one bar each): **E E E E · A A E E · B A E B**

---

## Reading tabs (Songsterr, Ultimate Guitar…)
**The line is the string, the number is the fret.** The bottom line is the thick low string. Look the note up in
the neck table above: the string's row, the fret's column. Numbers above each other start in the same column.

- Fret **0** = open string. Frets above 12: take the fret minus 12, one octave higher (fret 15 = fret 3, octave number +1).
- Check the letters on the left of the tab. If they aren't E A D G B E, use the strings from [Tunings](#tunings-metal--grunge) and count one row per fret.
- Set the BPM and the time signature first.

### Power chords by fret
In tabs they look like `5 / 7 / 7`: the root, then two frets higher on the next strings. Look for the **lowest** number.

| Lowest fret | Root on the low E string | Root on the A string |
| --- | --- | --- |
| 0 | E2 · B2 · E3 | A2 · E3 · A3 |
| 1 | F2 · C3 · F3 | A#2 · F3 · A#3 |
| 2 | F#2 · C#3 · F#3 | B2 · F#3 · B3 |
| 3 | G2 · D3 · G3 | C3 · G3 · C4 |
| 4 | G#2 · D#3 · G#3 | C#3 · G#3 · C#4 |
| 5 | A2 · E3 · A3 | D3 · A3 · D4 |
| 6 | A#2 · F3 · A#3 | D#3 · A#3 · D#4 |
| 7 | B2 · F#3 · B3 | E3 · B3 · E4 |
| 8 | C3 · G3 · C4 | F3 · C4 · F4 |
| 9 | C#3 · G#3 · C#4 | F#3 · C#4 · F#4 |
| 10 | D3 · A3 · D4 | G3 · D4 · G4 |
| 11 | D#3 · A#3 · D#4 | G#3 · D#4 · G#4 |
| 12 | E3 · B3 · E4 | A3 · E4 · A4 |

If the tab shows only two numbers, leave out the third note.

**Drop D**: the same fret on the three lowest strings (`0 / 0 / 0`, `5 / 5 / 5`) is a power chord:

| Fret | Notes | Fret | Notes |
| --- | --- | --- | --- |
| 0 | D2 · A2 · D3 | 7 | A2 · E3 · A3 |
| 1 | D#2 · A#2 · D#3 | 8 | A#2 · F3 · A#3 |
| 2 | E2 · B2 · E3 | 9 | B2 · F#3 · B3 |
| 3 | F2 · C3 · F3 | 10 | C3 · G3 · C4 |
| 4 | F#2 · C#3 · F#3 | 11 | C#3 · G#3 · C#4 |
| 5 | G2 · D3 · G3 | 12 | D3 · A3 · D4 |
| 6 | G#2 · D#3 · G#3 | 13 | D#3 · A#3 · D#4 |

### Rhythm
| Mark in the tab | Name | Columns |
| --- | --- | --- |
| no stem | whole note | 16 |
| short stem | half note | 8 |
| single stem, no beam | quarter | 4 |
| joined by one beam (or one flag) | eighth | 2 |
| joined by two beams | sixteenth | 1 |
| a dot after any of them | half as long again | quarter 6, eighth 3 |
| a small 3 over the beam | triplet: 3 notes in one beat | Lines mode → Grid → 1/8 triplet |
| a rest sign | silence | leave the columns empty |

Every 4/4 bar adds up to 16 columns (3/4: 12, 6/8: 12). If yours doesn't, a length is wrong.

### Signs
The techniques are in the **Technique** selector (piano roll) or the selection bar (Lines).

| In the tab | Meaning | In Sound Pad |
| --- | --- | --- |
| P.M. - - - | palm mute | **PM** on those notes |
| let ring | strings keep sounding | make each note longer, up to where that string is played again |
| b, curved arrow (½ / full) | bend | **Bend ½** or **Bend 1** |
| ~~~ | vibrato | **Vibrato** |
| / or \\ between two numbers, with a curve | hit once, slide to the second | place both, the first ending where the second starts; **Slide to next** on the **first** |
| / or \\ between two numbers, no curve | slide, then hit the second too | place both; **Slide in** on the second (sliding up only) |
| / before a single note | slide into it | **Slide in** |
| \\ after a note | slide off it | **Slide out** |
| h, p (or a curve between two notes) | hammer-on, pull-off | place both notes, the second one softer (Velocity) |
| (5), held (tie) | the note keeps sounding, not hit again; often a curve joins it to the note before | make the first note longer, place nothing here |
| (5), ghost note | hit again, but very softly | place it, then drag its Velocity down to about a third |
| x | muted hit | a 1-column note with **PM** |
| <12> | natural harmonic at fret 12 | the open string's note, 12 rows up |
| three strokes on the stem | tremolo picking | the same note in every column, 1 long |

**Which kind of (5) is it?** Listen to that spot slowed down: no new hit = held, a quiet hit = ghost note. Its columns count either way.

### Worked example
One bar in standard tuning, written from the low E string up:

| Tab | Notes | Start column | Length |
| --- | --- | --- | --- |
| low E 2 + A 4 | F#2 · C#3 | 1 | 4 |
| low E 2 + A 4 | F#2 · C#3 | 5 | 2 |
| low E 0 | E2 | 7 | 2 |
| A 3 (let ring) | C3 | 9 | 6 |
| D 5 (let ring) | G3 | 11 | 4 |
| G 5 + B 5 (let ring) | C4 · E4 | 13 | 2 |
| A 0 + D 0 | A2 · D3 | 15 | 2 |

Have a **MIDI file** of the song? File ▾ → Import MIDI file… brings in all the notes at once.

---

## Example: the chords E – A – D – G in every sound
One bar per chord, four bars in a loop. All of these fit together, so you can pick one guitar and one bass.

### Guitar: tight metal
*Metal Rhythm · Modern Metal · Thrash Rhythm.* These have **Palm mute on for the whole track**.
Place the chord in columns 1, 3, 5, 7, 9, 11, 13, 15, each 1–2 columns long.

| Bar 1: E5 | Bar 2: A5 | Bar 3: D5 | Bar 4: G5 |
| --- | --- | --- | --- |
| E2 · B2 · E3 | A2 · E3 · A3 | D3 · A3 · D4 | G2 · D3 · G3 |

For the classic "chug, then ring": turn Palm mute off in the Sound panel, put only the lowest note
(E2) in columns 1, 3, 5, 7 with the technique **PM**, then the full chord in column 9, 8 columns long.

### Guitar: big and distorted
*Grunge Rhythm · Punk Rhythm · Doom / Stoner · Crunch Guitar.* The same power chords:

- **Grunge**: columns 1 (6 long), 7 (2 long), 9 (8 long).
- **Punk**: every second column, 2 long.
- **Doom**: column 1, all 16 columns long, at a slow tempo.
- **Crunch**: columns 1, 5, 9, 13, each 4 long.

### Guitar: blues
*Blues Drive.* Two notes at a time, columns 1, 3, 5, 7…, switching between the two shapes:

|  | E | A | D | G |
| --- | --- | --- | --- | --- |
| Shape 1 | E2 · B2 | A2 · E3 | D3 · A3 | G2 · D3 |
| Shape 2 | E2 · C#3 | A2 · F#3 | D3 · B3 | G2 · E3 |

### Guitar: clean chords
*Clean Guitar · Indie Clean · Bright Strum · Country Twang · Jazz Guitar.* Full chords, 8 or 16 columns long:

| E | A | D | G |
| --- | --- | --- | --- |
| E2 · B2 · E3 · G#3 · B3 · E4 | A2 · E3 · A3 · C#4 · E4 | D3 · A3 · D4 · F#4 | G2 · B2 · D3 · G3 · B3 · G4 |

For a picked pattern, place the same notes one after another (every second column) and make them long.

*Funk Guitar*: only the thin strings, 1 column long, in columns 1, 4, 7, 11, 14:

| E | A | D | G |
| --- | --- | --- | --- |
| B3 · E4 · G#4 | A3 · C#4 · E4 | A3 · D4 · F#4 | B3 · D4 · G4 |

### Guitar: solo
*Rock Lead · Solo Lead.* One note at a time, see [Solos](#solos-and-melodies).

### Bass guitar
| Sounds | Pattern | E | A | D | G |
| --- | --- | --- | --- | --- | --- |
| Metal · Modern Metal · Punk · Rock Pick | root in columns 1, 3, 5 … 15, 2 long | E1 | A1 | D2 | G1 |
| Grunge · Sludge · Doom | root in column 1, 8 or 16 long | E1 | A1 | D2 | G1 |
| Finger · Jazz · Vintage | columns 1, 5, 9, 13: root, fifth, octave, fifth | E1 · B1 · E2 · B1 | A1 · E2 · A2 · E2 | D2 · A2 · D3 · A2 | G1 · D2 · G2 · D2 |
| Funk | root in 1 and 4, octave in 7 and 11, 1–2 long | E1 · E2 | A1 · A2 | D2 · D3 | G1 · G2 |

---

## Solos and melodies
The five-note scales below sound right over power chords in the same key. Play them in any order, one at a
time; add **bend** or **vibrato** with the Technique selector to the long notes.

| Key | Guitar solo | Bass fills |
| --- | --- | --- |
| **E minor** | E4 · G4 · A4 · B4 · D5 · E5 | E1 · G1 · A1 · B1 · D2 · E2 |
| **A minor** | A3 · C4 · D4 · E4 · G4 · A4 | A1 · C2 · D2 · E2 · G2 · A2 |
| **D minor** | D4 · F4 · G4 · A4 · C5 · D5 | D2 · F2 · G2 · A2 · C3 · D3 |
| **G minor** | G3 · A#3 · C4 · D4 · F4 · G4 | G1 · A#1 · C2 · D2 · F2 · G2 |

---

## Synths

| Kind | How many notes | Where | Example: E – A – D – G |
| --- | --- | --- | --- |
| Bass | one at a time | E1 – G2 | E1 · A1 · D2 · G1 |
| Lead | one at a time | C4 – C6 | a melody from the solo scales |
| Pad, strings | 3–4, held for the bar | C3 – C5 | E3 · G#3 · B3 / E3 · A3 · C#4 / D3 · F#3 · A3 / D3 · G3 · B3 |
| Keys, organ | 3–4 | C3 – E5 | the same chords as pads |
| Pluck, arp | the chord's notes one after another | C4 – C6 | E4 · G#4 · B4 · E5 |

A sound with **Mono** on (Sound panel) plays only one note at a time, so chords don't work there.

---

## Drums
Drums have pads instead of notes. The numbers are columns.

| Beat | Kick | Snare | Closed Hat | Other |
| --- | --- | --- | --- | --- |
| **Rock** | 1, 9, 11 | 5, 13 | 1, 3, 5, 7, 9, 11, 13, 15 | Crash 1 in the first bar |
| **Grunge** | 1, 4, 9, 11 | 5, 13 | — | Open Hat 1, 5, 9, 13 |
| **Punk** | 1, 5, 9, 13 | 3, 7, 11, 15 | 1, 3, 5, 7, 9, 11, 13, 15 |  |
| **Metal double kick** | every column | 5, 13 | — | Ride 1, 5, 9, 13 |
| **Half-time breakdown** | 1, 4, 7 | 9 | — | Crash 1, 5, 9, 13 |

Tip for metal and grunge: put the kick in the same columns as the palm-muted guitar notes.
