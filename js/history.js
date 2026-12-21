/* ------------------------------------------------------------------
 * Sound Pad — Undo / redo
 * Whole-project snapshots. Instead of every view reporting its edits, the
 * app calls check() after each user gesture (pointer up, key up, a changed
 * control…): if the project's JSON differs from the last snapshot, the old
 * one goes on the undo stack. A drag or a slider move therefore becomes ONE
 * undo step, and nothing that edits the project can be forgotten.
 *
 *   const h = new SoundPad.History({ snapshot: () => string, restore: (string) => void })
 *   h.reset()            // a project was loaded / created: forget the past
 *   h.check()            // after a gesture: record a step if something changed
 *   h.undo() / h.redo()  // → true if it did something
 *
 * snapshot() must be cheap enough to run on every gesture (JSON.stringify
 * of a song with thousands of notes takes ~1 ms) and must leave out pure
 * view state (which part is open…), so looking around never adds steps.
 * ------------------------------------------------------------------ */
window.SoundPad = window.SoundPad || {};

SoundPad.History = class History {
  constructor({ snapshot, restore, limit = 200, onChange = null }) {
    this.snapshot = snapshot;
    this.restore = restore;
    this.limit = limit;
    this.onChange = onChange;    // () => void — e.g. enable / disable the ↶ ↷ buttons
    this.undos = [];
    this.redos = [];
    this.current = null;
  }

  reset() {
    this.undos = [];
    this.redos = [];
    this.current = this.snapshot();
    this._changed();
  }

  /** Record an undo step if the project changed since the last snapshot. */
  check() {
    const now = this.snapshot();
    if (this.current === null) { this.current = now; return false; }
    if (now === this.current) return false;
    this.undos.push(this.current);
    if (this.undos.length > this.limit) this.undos.shift();
    this.redos = [];
    this.current = now;
    this._changed();
    return true;
  }

  get canUndo() { return this.undos.length > 0; }
  get canRedo() { return this.redos.length > 0; }

  undo() {
    this.check();                       // an edit nobody checked yet is undoable too
    if (!this.undos.length) return false;
    this.redos.push(this.current);
    this.current = this.undos.pop();
    this.restore(this.current);
    this._changed();
    return true;
  }

  redo() {
    if (this.check() || !this.redos.length) return false;   // a fresh edit ends the redo chain
    this.undos.push(this.current);
    this.current = this.redos.pop();
    this.restore(this.current);
    this._changed();
    return true;
  }

  /** Hand the stacks over (switching Patterns ⇄ Lines keeps each mode's history). */
  park() {
    return { undos: this.undos, redos: this.redos, current: this.current };
  }

  unpark(state) {
    if (!state) return this.reset();
    this.undos = state.undos;
    this.redos = state.redos;
    this.current = state.current;
    this._changed();
  }

  _changed() {
    if (this.onChange) this.onChange();
  }
};
