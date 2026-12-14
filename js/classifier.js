import { FEATURE_DIM } from './features.js';

function dist2(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
  return s;
}

export class SealClassifier {
  constructor() {
    /** @type {Map<string, Float32Array[]>} */
    this.samples = new Map();
    this.k = 7;
    this.thresholdScale = 1.0; // set by the strictness slider
    this._autoThreshold = Infinity;
  }

  add(label, vec) {
    if (!this.samples.has(label)) this.samples.set(label, []);
    this.samples.get(label).push(vec);
    this._dirty = true;
  }

  clear(label) {
    if (label === undefined) this.samples.clear();
    else this.samples.delete(label);
    this._dirty = true;
  }

  count(label) { return this.samples.get(label)?.length ?? 0; }
  get total() { let n = 0; for (const v of this.samples.values()) n += v.length; return n; }

  // Rejection radius: 2x the 95th percentile of leave-one-out nearest-neighbour
  // distances within each class, so tighter data gives a tighter threshold.
  get threshold() {
    if (this._dirty) { this._autoThreshold = this._computeThreshold(); this._dirty = false; }
    return this._autoThreshold * this.thresholdScale;
  }

  _computeThreshold() {
    const nn = [];
    for (const vecs of this.samples.values()) {
      if (vecs.length < 2) continue;
      // subsample large classes
      const step = Math.max(1, Math.floor(vecs.length / 40));
      for (let i = 0; i < vecs.length; i += step) {
        let best = Infinity;
        for (let j = 0; j < vecs.length; j++) if (j !== i) best = Math.min(best, dist2(vecs[i], vecs[j]));
        nn.push(Math.sqrt(best));
      }
    }
    if (nn.length === 0) return Infinity;
    nn.sort((a, b) => a - b);
    return nn[Math.floor(nn.length * 0.95)] * 2 + 0.5;
  }

  /**
   * @returns {{label: string|null, confidence: number, distance: number}}
   */
  predict(vec) {
    if (!vec || this.total === 0) return { label: null, confidence: 0, distance: Infinity };
    const k = Math.min(this.k, this.total);
    const best = []; // sorted [d2, label], top k
    for (const [label, vecs] of this.samples) {
      for (const v of vecs) {
        const d = dist2(vec, v);
        if (best.length < k || d < best[best.length - 1][0]) {
          best.push([d, label]);
          best.sort((a, b) => a[0] - b[0]);
          if (best.length > k) best.pop();
        }
      }
    }
    const votes = new Map();
    for (const [d, label] of best) votes.set(label, (votes.get(label) ?? 0) + 1 / (Math.sqrt(d) + 1e-3));
    let label = null, top = -1, sum = 0;
    for (const [l, w] of votes) { sum += w; if (w > top) { top = w; label = l; } }
    const distance = Math.sqrt(best[0][0]);
    if (distance > this.threshold) return { label: null, confidence: 0, distance };
    return { label, confidence: top / sum, distance };
  }

  toJSON() {
    const data = {};
    for (const [label, vecs] of this.samples) data[label] = vecs.map((v) => Array.from(v, (x) => Math.round(x * 1000) / 1000));
    return { version: 1, dim: FEATURE_DIM, data };
  }

  load(json) {
    if (!json || json.dim !== FEATURE_DIM) throw new Error('樣本格式不符');
    this.samples.clear();
    for (const [label, vecs] of Object.entries(json.data)) this.samples.set(label, vecs.map((v) => Float32Array.from(v)));
    this._dirty = true;
  }
}
