// Rule-based seal recognition. Each seal is a list of geometric checks on the
// detected hands; every check scores 0..1 so the tutorial can show exactly which
// part of the pose is off. `tol` (per seal, default 1) widens or narrows every check.

const FINGER_J = { index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };
const FOUR = ['index', 'middle', 'ring', 'pinky'];
export const PASS_SCORE = 0.8;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
/** 1 when v <= good, 0 when v >= bad */
const lowGood = (v, good, bad) => clamp01((bad - v) / (bad - good));
/** 1 when v >= good, 0 when v <= bad */
const highGood = (v, bad, good) => clamp01((v - bad) / (good - bad));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const sub3 = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];

function bend(a, b, c) {
  const u = sub3(a, b), v = sub3(c, b);
  const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
  return Math.PI - Math.acos(Math.max(-1, Math.min(1, cos)));
}

function prepHand(img, world, aspect) {
  const p = img.map((q) => ({ x: q.x * aspect, y: q.y }));
  const w = world ?? img;
  const curl = {};
  for (const f of FOUR) {
    const [a, b, c, d] = FINGER_J[f].map((i) => w[i]);
    curl[f] = clamp01((bend(a, b, c) + bend(b, c, d)) / 2.6);
  }
  const pc = [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + p[i].x / 5, y: s.y + p[i].y / 5 }), { x: 0, y: 0 });
  const dirOf = (from, to) => {
    const dx = p[to].x - p[from].x, dy = p[to].y - p[from].y, l = Math.hypot(dx, dy) || 1;
    return { x: dx / l, y: dy / l };
  };
  return { p, curl, pc, size: dist(p[0], p[9]), dirOf };
}

const TWO_HANDS = '兩隻手都在畫面中';

// Each seal: check labels (shown in the tutorial) and a scorer returning one value per label.
export const RULES = {
  tora: {
    checks: [TWO_HANDS, '兩手食指伸直', '兩手中指伸直', '無名指、小指收起', '手指朝上', '兩手併攏'],
    score(A, B, P, k) {
      return [
        Math.min(k.ext(A.curl.index), k.ext(B.curl.index)),
        Math.min(k.ext(A.curl.middle), k.ext(B.curl.middle)),
        Math.min(k.curled(A.curl.ring), k.curled(A.curl.pinky), k.curled(B.curl.ring), k.curled(B.curl.pinky)),
        Math.min(k.up(A.dirOf(5, 8)), k.up(B.dirOf(5, 8))),
        k.near(dist(A.p[8], B.p[8]), 0.6 * P),
      ];
    },
  },
  mi: {
    checks: [TWO_HANDS, '兩手握拳', '兩個拳頭靠在一起'],
    score(A, B, P, k) {
      return [
        Math.min(...FOUR.flatMap((f) => [k.curled(A.curl[f]), k.curled(B.curl[f])])),
        k.near(dist(A.pc, B.pc), 1.2 * P),
      ];
    },
  },
  uma: {
    checks: [TWO_HANDS, '兩手食指伸直', '中指、無名指、小指收起', '食指指尖相碰', '拇指指尖相碰'],
    score(A, B, P, k) {
      return [
        Math.min(k.ext(A.curl.index), k.ext(B.curl.index)),
        Math.min(...['middle', 'ring', 'pinky'].flatMap((f) => [k.curled(A.curl[f]), k.curled(B.curl[f])])),
        k.near(dist(A.p[8], B.p[8]), 0.4 * P),
        k.near(dist(A.p[4], B.p[4]), 0.4 * P),
      ];
    },
  },
  inu: {
    checks: [TWO_HANDS, '一手握拳', '另一手四指伸直', '張開的手在拳頭上方', '張開的手平放'],
    score(A, B, P, k) {
      const fist = (h) => Math.min(...FOUR.map((f) => k.curled(h.curl[f])));
      const open = (h) => Math.min(...FOUR.map((f) => k.ext(h.curl[f])));
      const [F, O] = fist(A) + open(B) >= fist(B) + open(A) ? [A, B] : [B, A];
      const above = Math.min(
        highGood((F.pc.y - O.pc.y) / P, 0.1, 0.4 / k.t),
        lowGood(Math.abs(F.pc.x - O.pc.x) / P, 1.2 * k.t, 2.2 * k.t),
      );
      return [fist(F), open(O), above, k.flat(O.dirOf(0, 12))];
    },
  },
  i: {
    checks: [TWO_HANDS, '兩手四指伸直', '指尖水平朝向對方', '中指指尖相碰'],
    score(A, B, P, k) {
      // A is the hand with the smaller image x, so its fingers should point towards +x
      return [
        Math.min(...FOUR.flatMap((f) => [k.ext(A.curl[f]), k.ext(B.curl[f])])),
        Math.min(k.toward(A.dirOf(0, 12), 1), k.toward(B.dirOf(0, 12), -1)),
        k.near(dist(A.p[12], B.p[12]), 0.5 * P),
      ];
    },
  },
};

function kit(t) {
  return {
    t,
    ext: (c) => lowGood(c, 0.3 * t, 0.3 * t + 0.3),
    curled: (c) => highGood(c, 0.35 / t, 0.6 / t),
    near: (d, lim) => lowGood(d, lim * t, lim * t * 1.8),
    up: (v) => highGood(-v.y, 0.3 / t, 0.7 / t),
    flat: (v) => highGood(Math.abs(v.x), 0.4 / t, 0.8 / t),
    toward: (v, sign) => highGood(v.x * sign, 0.4 / t, 0.8 / t),
  };
}

/**
 * @param {{landmarks: object[][], worldLandmarks?: object[][]}} result MediaPipe HandLandmarker result
 * @param {number} aspect video width / height
 * @param {Record<string, number>} tol per-seal tolerance
 * @returns {{hands: number, seals: Record<string, {score:number, pass:boolean, values:number[]}>, best: string|null, closest: string|null}}
 */
export function analyze(result, aspect = 16 / 9, tol = {}) {
  const lms = result?.landmarks ?? [];
  const hands = lms.slice(0, 2).map((h, i) => prepHand(h, result.worldLandmarks?.[i], aspect));
  hands.sort((a, b) => a.pc.x - b.pc.x);
  const seals = {};
  let best = null, closest = null;
  for (const [id, rule] of Object.entries(RULES)) {
    let values;
    if (hands.length < 2) {
      values = rule.checks.map(() => 0);
    } else {
      const [A, B] = hands;
      const P = (A.size + B.size) / 2 || 1e-6;
      values = [1, ...rule.score(A, B, P, kit(tol[id] ?? 1))];
    }
    const score = values.reduce((a, b) => a + b, 0) / values.length;
    const pass = score >= PASS_SCORE && values.every((v) => v >= 0.5);
    seals[id] = { score, pass, values };
    if (pass && (!best || score > seals[best].score)) best = id;
    if (hands.length && (!closest || score > seals[closest].score)) closest = id;
  }
  return { hands: hands.length, seals, best, closest };
}
