/* ------------------------------------------------------------------
 * Sound Pad — MIDI keyboard input (Web MIDI)
 * Every connected MIDI input plays the open editor: the selected line
 * (Lines), or the open track (Patterns) — and records like the computer
 * keyboard does while REC is armed. Drum tracks use the General MIDI drum
 * map (36 = kick, 38 = snare, 42 = closed hat…), so pads on a controller
 * or an e-drum kit hit the right drums.
 *
 *   await SoundPad.Midi.connect((key, vel) => …)   → device names (asks the browser once)
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.Midi = {
  /** General MIDI percussion note → Sound Pad pad id. */
  GM_DRUMS: {
    35: "kick", 36: "kick", 37: "rim", 38: "snare", 40: "snare", 39: "clap",
    42: "hat", 44: "hat", 46: "open", 41: "ltom", 43: "ltom", 45: "mtom", 47: "mtom",
    48: "htom", 50: "htom", 49: "crash", 52: "crash", 55: "crash", 57: "crash",
    51: "ride", 53: "ride", 59: "ride", 56: "cow",
  },
  access: null,
  onNote: null,
  onNoteOff: null,      // (key) => …  — recorded notes get their real length
  onDevices: null,

  get supported() {
    return typeof navigator !== "undefined" && !!navigator.requestMIDIAccess;
  },

  devices() {
    return this.access ? [...this.access.inputs.values()].map((i) => i.name) : [];
  },

  /** Ask for MIDI access and listen to every input (also ones plugged in later). */
  async connect(onNote) {
    if (!this.supported) throw new Error("this browser has no Web MIDI (use Chrome or Edge)");
    this.onNote = onNote;
    if (!this.access) {
      this.access = await navigator.requestMIDIAccess();
      this.access.onstatechange = () => { this._bind(); if (this.onDevices) this.onDevices(this.devices()); };
    }
    this._bind();
    return this.devices();
  },

  _bind() {
    for (const input of this.access.inputs.values()) input.onmidimessage = (e) => this._message(e.data);
  },

  _message(data) {
    const [status, key, vel] = data;
    const type = status & 0xf0;
    // Note on with velocity > 0 (note on with 0 = note off on many keyboards).
    if (type === 0x90 && vel > 0) { if (this.onNote) this.onNote(key, vel / 127); }
    else if ((type === 0x80 || type === 0x90) && this.onNoteOff) this.onNoteOff(key);
  },
};
