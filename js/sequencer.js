import { REST } from './config.js';

export class SealSequencer {
  /**
   * @param {{jutsu: Array<{id:string, seals:string[]}>, stableFrames?: number, timeoutMs?: number, cooldownMs?: number}} opts
   */
  constructor({ jutsu, stableFrames = 6, timeoutMs = 3500, cooldownMs = 1200 }) {
    this.jutsu = [...jutsu].sort((a, b) => b.seals.length - a.seals.length); // longest first
    this.stableFrames = stableFrames;
    this.timeoutMs = timeoutMs;
    this.cooldownMs = cooldownMs;
    this.reset();
    this.cooldownUntil = 0;
  }

  reset() {
    this.buffer = [];
    this.candidate = null;
    this.candidateCount = 0;
    this.lastCommitted = null;
    this.lastCommitTime = 0;
  }

  /**
   * Call once per frame.
   * @param {string|null} label prediction for this frame; null or REST means no seal
   * @param {number} now ms
   * @returns {{committed: string|null, jutsu: object|null, timedOut: boolean}}
   */
  update(label, now) {
    const out = { committed: null, jutsu: null, timedOut: false };
    if (now < this.cooldownUntil) return out;

    if (this.buffer.length && now - this.lastCommitTime > this.timeoutMs) {
      this.reset();
      out.timedOut = true;
    }

    const seal = label === REST ? null : label;
    if (seal === this.candidate) this.candidateCount++;
    else { this.candidate = seal; this.candidateCount = 1; }

    // the same seal can only be repeated after the hands are released
    if (seal === null && this.candidateCount >= this.stableFrames) this.lastCommitted = null;

    if (seal !== null && this.candidateCount === this.stableFrames && seal !== this.lastCommitted) {
      this.buffer.push(seal);
      this.lastCommitted = seal;
      this.lastCommitTime = now;
      out.committed = seal;
      const maxLen = this.jutsu[0]?.seals.length ?? 1;
      if (this.buffer.length > maxLen) this.buffer.shift();

      for (const j of this.jutsu) {
        const n = j.seals.length;
        if (this.buffer.length >= n && j.seals.every((s, i) => this.buffer[this.buffer.length - n + i] === s)) {
          out.jutsu = j;
          this.reset();
          this.cooldownUntil = now + this.cooldownMs;
          break;
        }
      }
    }
    return out;
  }

  /** Number of seals already matched for each jutsu. */
  progress() {
    const res = {};
    for (const j of this.jutsu) {
      let best = 0;
      for (let n = Math.min(j.seals.length - 1, this.buffer.length); n > 0; n--) {
        const tail = this.buffer.slice(-n);
        if (tail.every((s, i) => s === j.seals[i])) { best = n; break; }
      }
      res[j.id] = best;
    }
    return res;
  }

  /** Commit a seal directly (keyboard simulation, tests). */
  inject(seal, now) {
    let r = { committed: null, jutsu: null, timedOut: false };
    this.lastCommitted = null;
    this.candidate = null;
    this.candidateCount = 0;
    for (let i = 0; i < this.stableFrames; i++) {
      const x = this.update(seal, now);
      if (x.committed) r = x;
      if (x.timedOut) r.timedOut = true;
    }
    return r;
  }
}
