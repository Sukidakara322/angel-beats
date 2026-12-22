/* ------------------------------------------------------------------
 * Sound Pad — Automation (values that change over the song)
 *
 * Saved with the song (both kinds of projects) as lanes of points:
 *   project.automation = [{ id, target, points: [{ s, v }] }]
 *     target = "<trackId>:<param>" or "master:volume"
 *     s = song position in steps (fractions allowed), v = 0…1 (normalized)
 * Between points the value moves in a straight line; before the first /
 * after the last point it stays at that point's value.
 *
 * Track params (each has its own node in the Channel, so automation never
 * fights the mixer's knobs):
 *   volume   — a gain after the fader, 0 dB at the top (fades, dips, swells)
 *   pan      — the channel's pan
 *   lowpass  — a sweep filter, fully open at the top (filter build-ups)
 *   highpass — a sweep filter, fully open at the bottom (thin-out / risers)
 *   reverb / delay — the send amounts (replace the mixer's send knob while automated)
 * Master: volume (song fade-in / fade-out).
 *
 * Playback: the Player calls apply() for every step of the song (live and
 * in the WAV export); each automated param gets a ramp from this step's
 * value to the next one's, scheduled at the exact audio time.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Automation = {
  /** Every automatable param: label, default (normalized), v → audio value, v → text. */
  PARAMS: {
    volume: {
      label: "Volume", def: 1,
      map: (v) => v * v,
      fmt: (v) => (v <= 0.001 ? "−∞ dB" : `${(40 * Math.log10(v)).toFixed(1)} dB`),
    },
    pan: {
      label: "Pan", def: 0.5,
      map: (v) => v * 2 - 1,
      fmt: (v) => { const p = Math.round((v * 2 - 1) * 100); return p === 0 ? "C" : p < 0 ? `L${-p}` : `R${p}`; },
    },
    lowpass: {
      label: "Low-pass filter", def: 1,
      map: (v) => 20 * Math.pow(1000, v),
      fmt: (v) => SoundPad.Automation._hz(20 * Math.pow(1000, v)),
    },
    highpass: {
      label: "High-pass filter", def: 0,
      map: (v) => 20 * Math.pow(1000, v),
      fmt: (v) => SoundPad.Automation._hz(20 * Math.pow(1000, v)),
    },
    reverb: { label: "Reverb send", def: 0, map: (v) => v, fmt: (v) => `${Math.round(v * 100)}%` },
    delay: { label: "Delay send", def: 0, map: (v) => v, fmt: (v) => `${Math.round(v * 100)}%` },
    bpm: {   // the song's tempo (target "tempo:bpm", see js/timing.js)
      label: "Tempo", def: 0.4,
      map: (v) => SoundPad.Tempo.bpmOf(v),
      fmt: (v) => `${SoundPad.Tempo.bpmOf(v)} BPM`,
    },
  },
  TRACK_PARAMS: ["volume", "pan", "lowpass", "highpass", "reverb", "delay"],
  MASTER: "master:volume",
  TEMPO: "tempo:bpm",

  /**
   * An instrument sound control as a lane: param "p.<id>" (e.g. "p.drive"), any
   * numeric ("range") control of the track's Sound controls. → spec or null.
   */
  instrumentSpec(track, param) {
    if (!track || !param.startsWith("p.")) return null;
    const def = SoundPad.Instruments.types[track.type];
    const item = def && SoundPad.Instruments.paramsOf(track).find((s) => s.id === param.slice(2) && s.type === "range");
    if (!item) return null;
    const log = item.scale === "log";
    const val = (v) => (log ? SoundPad.ParamPanel.fromLog(item, v * 1000) : item.min + v * (item.max - item.min));
    const round = (x) => (log ? x : Math.round(x / item.step) * item.step);
    const cur = def.effectiveParams ? def.effectiveParams(track)[item.id] : item.min;
    return {
      label: this.instrumentLabel(item), instrument: true, id: item.id,
      def: log ? SoundPad.ParamPanel.toLog(item, cur) / 1000 : (cur - item.min) / (item.max - item.min || 1),
      map: (v) => round(val(v)),
      fmt: (v) => SoundPad.ParamPanel.prototype._fmt(item, +round(val(v)).toFixed(4)),
    };
  },

  /** The automatable sound controls of a track: [["p.drive", "Drive"], …]. */
  instrumentParams(track) {
    return SoundPad.Instruments.paramsOf(track).filter((s) => s.type === "range").map((s) => [`p.${s.id}`, this.instrumentLabel(s)]);
  },

  /** A control's lane name: with its group ("Kick · Tune", "Filter · Cutoff") where labels repeat. */
  instrumentLabel(item) {
    return item.group && !/^(Amp|Sample|Shape|Guitar|Bass|Playing|Kit)$/.test(item.group) ? `${item.group} · ${item.label}` : item.label;
  },

  _hz(f) {
    return f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`;
  },

  // --- Model -----------------------------------------------------------

  target(trackId, param) { return `${trackId}:${param}`; },

  /** "trk_x:pan" → { owner: "trk_x", param: "pan" } ("master" for the master lane). */
  parse(target) {
    const i = target.lastIndexOf(":");
    return { owner: target.slice(0, i), param: target.slice(i + 1) };
  },

  /** A lane's spec (label, default, value → audio value, text). `p` is needed for instrument controls. */
  spec(target, p) {
    const { owner, param } = this.parse(target);
    if (param.startsWith("p.") && p) {
      const s = this.instrumentSpec(p.tracks.find((t) => t.id === owner), param);
      if (s) return s;
    }
    if (owner === "tempo" && p) return { ...this.PARAMS.bpm, def: SoundPad.Tempo.vOf(p.bpm || 120) };
    return this.PARAMS[param] || this.PARAMS.volume;
  },

  lanes(p) {
    if (!Array.isArray(p.automation)) p.automation = [];
    return p.automation;
  },

  lane(p, target) {
    return this.lanes(p).find((l) => l.target === target) || null;
  },

  /** The lane for `target`, created (empty) if needed. */
  ensure(p, target) {
    let l = this.lane(p, target);
    if (!l) {
      l = { id: SoundPad.Project.uid("aut"), target, points: [] };
      this.lanes(p).push(l);
    }
    return l;
  },

  removeLane(p, target) {
    p.automation = this.lanes(p).filter((l) => l.target !== target);
  },

  /** Lanes with points only (an emptied lane is dropped). */
  prune(p) {
    p.automation = this.lanes(p).filter((l) => l.points.length);
  },

  /** Drop lanes whose track is gone (after deleting a track / line). */
  dropTrack(p, trackId) {
    p.automation = this.lanes(p).filter((l) => this.parse(l.target).owner !== trackId);
  },

  /** Value (normalized) of a lane at a song position. */
  valueAt(lane, s) {
    const pts = lane.points;
    if (!pts.length) return this.PARAMS.volume.def;
    if (s <= pts[0].s) return pts[0].v;
    const last = pts[pts.length - 1];
    if (s >= last.s) return last.v;
    let i = 1;
    while (pts[i].s < s) i++;
    const a = pts[i - 1], b = pts[i];
    return b.s === a.s ? b.v : a.v + ((b.v - a.v) * (s - a.s)) / (b.s - a.s);
  },

  /** Clean up a saved list (both project kinds). */
  normalize(list, trackIds) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((l) => l && typeof l.target === "string" && Array.isArray(l.points))
      .filter((l) => {
        const { owner, param } = this.parse(l.target);
        if (l.target === this.MASTER || l.target === this.TEMPO) return true;
        return trackIds.has(owner) && (this.TRACK_PARAMS.includes(param) || param.startsWith("p."));
      })
      .map((l) => ({
        id: l.id || SoundPad.Project.uid("aut"),
        target: l.target,
        points: l.points
          .filter((pt) => Number.isFinite(pt.s) && Number.isFinite(pt.v) && pt.s >= 0)
          .map((pt) => ({ s: pt.s, v: Math.min(1, Math.max(0, pt.v)) }))
          .sort((a, b) => a.s - b.s),
      }))
      .filter((l) => l.points.length);
  },

  // --- Audio -------------------------------------------------------------

  /** The AudioParam a target drives, or null. `rt` = { track, channel } (null for master). */
  _param(engine, rt, param) {
    if (!rt) return engine.autoMaster ? engine.autoMaster.gain : null;
    const n = rt.channel.nodes();
    return { volume: n.autoGain.gain, pan: n.pan.pan, lowpass: n.autoLp.frequency, highpass: n.autoHp.frequency,
             reverb: n.sendRev.gain, delay: n.sendDly.gain }[param] || null;
  },

  /**
   * Schedule every lane for song step `s` played at `time` (one step = `sps` s).
   * `rts` = the runtime tracks [{ track, channel }].
   */
  apply(p, rts, engine, s, time, sps) {
    const lanes = this.lanes(p);
    const automated = new Map(rts.map((rt) => [rt.track.id, new Set()]));
    for (const lane of lanes) {
      if (!lane.points.length) continue;
      const { owner, param } = this.parse(lane.target);
      if (owner === "tempo") continue;                       // the clock reads it (js/timing.js)
      const rt = owner === "master" ? null : rts.find((r) => r.track.id === owner);
      if (owner !== "master" && !rt) continue;
      if (param.startsWith("p.")) { this._applyInstrument(p, rt, param, lane, s, time, engine); continue; }
      const ap = this._param(engine, rt, param);
      if (!ap) continue;
      if (rt) automated.get(owner).add(param);
      const spec = this.PARAMS[param];
      const v0 = spec.map(this.valueAt(lane, s)), v1 = spec.map(this.valueAt(lane, s + 1));
      // No cancel: the previous step's ramp ends exactly here (at the same value, or the loop's jump).
      ap.setValueAtTime(v0, time);
      ap.linearRampToValueAtTime(v1, time + sps);
    }
    // The Channel leaves automated params alone in update() (and restores them in reset()).
    rts.forEach((rt) => { if (rt.channel) rt.channel.automated = automated.get(rt.track.id); });
  },

  /**
   * An instrument sound control: those aren't AudioParams (the instrument
   * rebuilds curves, filters…), so the new value is handed to the instrument
   * at the right moment — a timer live, a render suspend in the export
   * (engine.atTime). Only when the value really changes.
   */
  _applyInstrument(p, rt, param, lane, s, time, engine) {
    if (!rt.instrument || !rt.instrument.setParams) return;
    const spec = this.instrumentSpec(rt.track, param);
    if (!spec) return;
    const value = spec.map(this.valueAt(lane, s));
    rt.autoParams = rt.autoParams || {};
    if (rt.autoParams[spec.id] === value) return;
    rt.autoParams[spec.id] = value;
    const overrides = { ...rt.track.params, ...rt.autoParams };
    engine.atTime(time, () => rt.instrument.setParams(overrides));
  },

  /** Back to the mixer's values (playback stopped, or a single part playing). */
  reset(rts, engine) {
    rts.forEach((rt) => {
      if (rt.autoParams && rt.instrument && rt.instrument.setParams) {
        rt.autoParams = null;
        rt.instrument.setParams(rt.track.params);
      }
      if (!rt.channel || !rt.channel.n) return;
      const n = rt.channel.n, now = engine.ctx.currentTime;
      [n.autoGain.gain, n.pan.pan, n.autoLp.frequency, n.autoHp.frequency, n.sendRev.gain, n.sendDly.gain]
        .forEach((ap) => ap.cancelScheduledValues(0));
      n.autoGain.gain.setValueAtTime(1, now);
      n.autoLp.frequency.setValueAtTime(20000, now);
      n.autoHp.frequency.setValueAtTime(20, now);
      rt.channel.automated = null;
      rt.channel.update(true);
    });
    if (engine.autoMaster) {
      engine.autoMaster.gain.cancelScheduledValues(0);
      engine.autoMaster.gain.setValueAtTime(1, engine.ctx.currentTime);
    }
  },
};
