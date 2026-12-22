/* ------------------------------------------------------------------
 * Sound Pad — Song templates (File ▾ → New song)
 * A starting point instead of an empty page: the instruments a style needs,
 * a tempo, sections (markers) and a first drum groove + bass line to build
 * on. Every template is a plain Lines (or Patterns) project — change anything.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

(function () {
  const L = () => SoundPad.Lines, P = () => SoundPad.Project;

  /** A drum groove repeated over `bars`: pattern = { pad: "x...x..." } with 16 steps per bar. */
  function groove(line, bars, pattern, from = 0) {
    for (let b = 0; b < bars; b++) {
      Object.entries(pattern).forEach(([pad, s]) => {
        [...s].forEach((c, i) => {
          if (c === "x" || c === "X" || c === "o") line.notes.push({ step: from + b * 16 + i, len: 1, key: pad, vel: c === "X" ? 0.95 : c === "o" ? 0.55 : 0.8 });
        });
      });
    }
  }

  /** A bass / riff line: [[step, key, len], …] per bar, repeated; roots = one MIDI key per bar (transposes the figure). */
  function figure(line, bars, notes, roots, from = 0) {
    for (let b = 0; b < bars; b++) {
      const r = roots[b % roots.length];
      notes.forEach(([s, k, len]) => line.notes.push({ step: from + b * 16 + s, len, key: r + k, vel: 0.8 }));
    }
  }

  function chords(line, bars, voicings, len = 16, from = 0) {
    for (let b = 0; b < bars; b++) voicings[b % voicings.length].forEach((k) => line.notes.push({ step: from + b * 16, len, key: k, vel: 0.75 }));
  }

  function base(name, bpm) {
    const p = L().create(name);
    p.tracks = [];
    p.bpm = bpm;
    return p;
  }

  SoundPad.Templates = {
    list: [
      {
        id: "empty-lines", name: "Empty — Lines", kind: "lines", songName: "",
        desc: "Drums, bass and guitar lines, nothing written yet",
        build: () => L().create(""),
        hint: "New Lines song — click in a line to write notes, + Add line for more instruments",
      },
      {
        id: "empty-patterns", name: "Empty — Patterns", kind: "patterns", songName: "",
        desc: "Drums and bass tracks with one empty part each",
        build: () => P().create(""),
        hint: "New Patterns song — write a part, then arrange it on ♫ Song",
      },
      {
        id: "metal", name: "Metal", kind: "lines", songName: "Metal idea",
        desc: "160 BPM · drums, metal bass, two double-tracked rhythm guitars · intro / verse / chorus",
        hint: "Metal template: a verse groove + chug riff to start from — the guitars are double-tracked (Mixer → Performance)",
        build: () => {
          const p = base("Metal idea", 160);
          const dr = L().addLine(p, "drums", "Drums", "hard");
          const bs = L().addLine(p, "bass-guitar", "Bass", "metal-bass");
          const g1 = L().addLine(p, "guitar", "Rhythm", "metal");
          g1.fx = { ...g1.fx, double: 0.9 };
          groove(dr, 8, { kick: "x.x.x.x.x.x.x.x.", snare: "....X.......X...", crash: "x...............", hat: "x.x.x.x.x.x.x.x." });
          const riff = [[0, 0, 1], [1, 0, 1], [2, 0, 1], [4, 0, 1], [5, 0, 1], [6, 3, 2], [8, 0, 1], [9, 0, 1], [10, 0, 1], [12, 5, 2], [14, 6, 2]];
          figure(g1, 8, riff.map(([s, k, l]) => [s, k, l]), [40, 40, 43, 38]);
          figure(bs, 8, riff, [28, 28, 31, 26]);
          [[0, "Intro"], [32, "Verse"], [96, "Chorus"]].forEach(([s, n]) => P().addMarker(p, s, n));
          p.mix = { ...p.mix, loudness: 4, glue: 0.3 };
          return p;
        },
      },
      {
        id: "grunge", name: "Grunge", kind: "lines", songName: "Grunge idea",
        desc: "110 BPM · loose drums, grunge bass, crunch guitar · verse / chorus",
        hint: "Grunge template: a laid-back groove — try swing 54 % and humanize on the drums",
        build: () => {
          const p = base("Grunge idea", 110);
          p.swing = 54;
          const dr = L().addLine(p, "drums", "Drums", "hard");
          dr.fx = { ...dr.fx, humTime: 8, humVel: 0.12 };
          const bs = L().addLine(p, "bass-guitar", "Bass", "grunge-bass");
          const g = L().addLine(p, "guitar", "Guitar", "crunch");
          groove(dr, 8, { kick: "x.....x.x.......", snare: "....X.......X...", hat: "x.x.x.x.x.x.x.x.", crash: "x..............." });
          chords(g, 8, [[40, 47, 52], [43, 50, 55], [45, 52, 57], [43, 50, 55]], 7);
          chords(g, 8, [[40, 47, 52], [43, 50, 55], [45, 52, 57], [43, 50, 55]], 7, 8);
          figure(bs, 8, [[0, 0, 3], [4, 0, 2], [8, 0, 3], [12, 2, 2]], [28, 31, 33, 31]);
          [[0, "Verse"], [64, "Chorus"]].forEach(([s, n]) => P().addMarker(p, s, n));
          p.mix = { ...p.mix, loudness: 3 };
          return p;
        },
      },
      {
        id: "synth-pop", name: "Synth-pop", kind: "lines", songName: "Synth-pop idea",
        desc: "118 BPM · 909 drums, pluck bass, supersaw chords, lead · bass ducked by the kick",
        hint: "Synth-pop template: the chords duck under the kick (Mixer → Sidechain) — write a melody on the Lead line",
        build: () => {
          const p = base("Synth-pop idea", 118);
          const dr = L().addLine(p, "drums", "Drums", "909");
          const bs = L().addLine(p, "synth", "Bass", "pluck-bass");
          const ch = L().addLine(p, "synth", "Chords", "supersaw");
          L().addLine(p, "synth", "Lead", "glide-lead");
          groove(dr, 8, { kick: "x...x...x...x...", clap: "....x.......x...", hat: "..x...x...x...x.", open: "..............x." });
          figure(bs, 8, [[0, 0, 2], [2, 12, 1], [4, 0, 2], [6, 12, 1], [8, 0, 2], [10, 12, 1], [12, 0, 2], [14, 12, 1]], [33, 29, 36, 31]);
          chords(ch, 8, [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]]);
          ch.fx = { ...ch.fx, duckSource: dr.id, duck: 0.5, reverb: 0.25 };
          [[0, "Verse"], [64, "Chorus"]].forEach(([s, n]) => P().addMarker(p, s, n));
          p.mix = { ...p.mix, loudness: 4 };
          return p;
        },
      },
      {
        id: "trap", name: "Trap", kind: "lines", songName: "Trap idea",
        desc: "140 BPM (half-time feel) · trap kit with rolling hats, 808 glide, bell melody",
        hint: "Trap template: the 808 glides between notes (Sound → Glide) — move its notes to make the bass line",
        build: () => {
          const p = base("Trap idea", 140);
          const dr = L().addLine(p, "drums", "Drums", "trap");
          const b8 = L().addLine(p, "synth", "808", "808-glide");
          const bell = L().addLine(p, "synth", "Bell", "bell");
          groove(dr, 8, { kick: "x.........x.....", snare: "........X.......", hat: "x.x.x.xxx.x.x.xx" });
          figure(b8, 8, [[0, 0, 8], [10, 0, 3], [14, 3, 2]], [33, 33, 29, 31]);
          figure(bell, 8, [[0, 12, 2], [3, 15, 2], [6, 19, 2], [10, 15, 2]], [57, 57, 53, 55]);
          bell.fx = { ...bell.fx, reverb: 0.3, delay: 0.2 };
          [[0, "Hook"], [64, "Verse"]].forEach(([s, n]) => P().addMarker(p, s, n));
          return p;
        },
      },
    ],
  };
})();
