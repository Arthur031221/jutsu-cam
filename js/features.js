// Landmarks -> translation/scale invariant feature vector.
// Hands are ordered by wrist x rather than handedness, which flips a lot when
// fingers interlock. If only one hand is detected the second slot is zero-filled.

const N = 21;
export const FEATURE_DIM = 2 * N * 3 + 1;
const Z_WEIGHT = 0.5; // z is noisy
const COUNT_WEIGHT = 4;

/**
 * @param {Array<Array<{x:number,y:number,z:number}>>} hands normalized landmarks, 21 per hand
 * @param {number} aspect video width / height
 * @returns {Float32Array|null}
 */
export function extractFeatures(hands, aspect = 16 / 9) {
  if (!hands || hands.length === 0) return null;
  const pts = hands.slice(0, 2).map((h) => h.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z * aspect })));
  pts.sort((a, b) => a[0].x - b[0].x);

  let ox = 0, oy = 0;
  for (const h of pts) { ox += h[0].x; oy += h[0].y; }
  ox /= pts.length; oy /= pts.length;

  let scale = 0;
  for (const h of pts) scale += Math.hypot(h[9].x - h[0].x, h[9].y - h[0].y);
  scale = scale / pts.length || 1e-6;

  const out = new Float32Array(FEATURE_DIM);
  pts.forEach((h, slot) => {
    const base = slot * N * 3;
    for (let i = 0; i < N; i++) {
      out[base + i * 3] = (h[i].x - ox) / scale;
      out[base + i * 3 + 1] = (h[i].y - oy) / scale;
      out[base + i * 3 + 2] = (h[i].z / scale) * Z_WEIGHT;
    }
  });
  out[FEATURE_DIM - 1] = pts.length === 2 ? COUNT_WEIGHT : 0;
  return out;
}
