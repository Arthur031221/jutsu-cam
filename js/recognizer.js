// Rule-based seal recognition. Each seal is a list of geometric checks on the
// detected hands; every check scores 0..1 so the tutorial can show exactly which
// part of the pose is off. `tol` (per seal, default 1) widens or narrows every check.

const FINGER_J = { index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] };
const FOUR = ['index', 'middle', 'ring', 'pinky'];
export const PASS_SCORE = 0.72;
export const MIN_CHECK = 0.35;
/** Key in the tolerance map that scales every seal at once. */
export const ALL = '_all';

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
const dot = (a, b) => a.x * b.x + a.y * b.y;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const both = (A, B, f) => Math.min(f(A), f(B));
const allOf = (h, fingers, f) => Math.min(...fingers.map((n) => f(h.curl[n])));

// Each seal: check labels (shown in the tutorial) and a scorer returning one value per label after TWO_HANDS.
// A and B are the two hands ordered by x in the camera image; P is the mean palm length.
export const RULES = {
  mi: {
    checks: [TWO_HANDS, '十指交扣收起', '雙手緊貼', '手掌立起、指尖朝上'],
    score(A, B, P, k) {
      return [
        both(A, B, (h) => allOf(h, ['index', 'middle'], k.curled)),
        k.near(dist(A.pc, B.pc), 0.75 * P),
        both(A, B, (h) => k.up(h.dirOf(0, 9))),
      ];
    },
    // clasped hands are often detected as a single hand
    single: (h, P, k) => [allOf(h, ['index', 'middle'], k.curled), 1, k.up(h.dirOf(0, 9))],
  },
  hitsuji: {
    checks: [TWO_HANDS, '食指、中指伸直', '無名指、小指收起', '手指朝上', '兩手併攏', '一手比另一手低一截'],
    score(A, B, P, k) {
      const dy = Math.abs(A.p[8].y - B.p[8].y) / P;
      return [
        both(A, B, (h) => allOf(h, ['index', 'middle'], k.ext)),
        both(A, B, (h) => allOf(h, ['ring', 'pinky'], k.curled)),
        both(A, B, (h) => k.up(h.dirOf(5, 8))),
        k.near(Math.abs(A.p[8].x - B.p[8].x), 0.6 * P),
        highGood(dy, 0.12 / k.t, 0.25 / k.t),
      ];
    },
  },
  saru: {
    checks: [TWO_HANDS, '雙手攤平', '手指水平', '指尖朝向相反兩側', '手掌上下相貼'],
    score(A, B, P, k) {
      const da = A.dirOf(0, 12), db = B.dirOf(0, 12);
      const stacked = Math.min(
        lowGood(Math.abs(A.pc.x - B.pc.x) / P, 0.9 * k.t, 1.5 * k.t),
        lowGood(Math.abs(A.pc.y - B.pc.y) / P, 0.8 * k.t, 1.3 * k.t),
      );
      return [
        both(A, B, (h) => allOf(h, FOUR, k.ext)),
        Math.min(k.flat(da), k.flat(db)),
        highGood(-dot(da, db), 0.5 / k.t, 0.85 / k.t),
        stacked,
      ];
    },
  },
  i: {
    checks: [TWO_HANDS, '手指半握', '指節朝下', '兩手併攏'],
    score(A, B, P, k) {
      return [
        both(A, B, (h) => allOf(h, FOUR, (c) => highGood(c, 0.2 / k.t, 0.4 / k.t))),
        both(A, B, (h) => k.down(h.dirOf(0, 9))),
        k.near(dist(A.pc, B.pc), 1.2 * P),
      ];
    },
  },
  uma: {
    checks: [TWO_HANDS, '兩手食指伸直', '中指、無名指、小指收起', '食指指尖相抵', '食指朝上'],
    score(A, B, P, k) {
      return [
        both(A, B, (h) => k.ext(h.curl.index)),
        both(A, B, (h) => allOf(h, ['middle', 'ring', 'pinky'], k.curled)),
        k.near(dist(A.p[8], B.p[8]), 0.4 * P),
        both(A, B, (h) => highGood(-h.dirOf(5, 8).y, 0.1 / k.t, 0.4 / k.t)),
      ];
    },
  },
  tora: {
    checks: [TWO_HANDS, '食指、中指伸直', '無名指、小指收起', '手指朝上', '兩手併攏', '兩手高度對齊'],
    score(A, B, P, k) {
      const dy = Math.abs(A.p[8].y - B.p[8].y) / P;
      return [
        both(A, B, (h) => allOf(h, ['index', 'middle'], k.ext)),
        both(A, B, (h) => allOf(h, ['ring', 'pinky'], k.curled)),
        both(A, B, (h) => k.up(h.dirOf(5, 8))),
        k.near(dist(A.p[8], B.p[8]), 0.6 * P),
        lowGood(dy, 0.2 * k.t, 0.4 * k.t),
      ];
    },
    single: (h, P, k) => [allOf(h, ['index', 'middle'], k.ext), allOf(h, ['ring', 'pinky'], k.curled), k.up(h.dirOf(5, 8)), 1, 1],
  },
  ushi: {
    checks: [TWO_HANDS, '手指伸直', '兩手斜向交叉', '兩手疊在一起'],
    score(A, B, P, k) {
      return [
        both(A, B, (h) => allOf(h, ['index', 'pinky'], k.ext)),
        lowGood(Math.abs(dot(A.dirOf(0, 9), B.dirOf(0, 9))), 0.45 * k.t, 0.8 * k.t),
        k.near(dist(A.pc, B.pc), 0.9 * P),
      ];
    },
  },
  u: {
    checks: [TWO_HANDS, '一手食指伸直', '同一手其餘手指收起', '食指橫向', '另一手握住', '兩手相接'],
    score(A, B, P, k) {
      const gunness = (h) => k.ext(h.curl.index) + allOf(h, ['middle', 'ring', 'pinky'], k.curled);
      const [G, W] = gunness(A) >= gunness(B) ? [A, B] : [B, A];
      return [
        // the index must stand out from the folded fingers, not just be half open
        Math.min(k.ext(G.curl.index), highGood(G.curl.middle - G.curl.index, 0.15, 0.35)),
        allOf(G, ['middle', 'ring', 'pinky'], k.curled),
        k.flat(G.dirOf(5, 8)),
        allOf(W, ['index', 'middle', 'ring'], k.curled),
        k.near(dist(A.pc, B.pc), 1.2 * P),
      ];
    },
  },
  juji: {
    checks: [TWO_HANDS, '食指、中指伸直', '無名指、小指收起', '一直一橫', '在中段交叉'],
    score(A, B, P, k) {
      const ma = mid(A.p[6], A.p[7]), mb = mid(B.p[6], B.p[7]);
      return [
        both(A, B, (h) => allOf(h, ['index', 'middle'], k.ext)),
        both(A, B, (h) => allOf(h, ['ring', 'pinky'], k.curled)),
        lowGood(Math.abs(dot(A.dirOf(5, 8), B.dirOf(5, 8))), 0.4 * k.t, 0.75 * k.t),
        k.near(dist(ma, mb), 0.6 * P),
      ];
    },
  },
  ball: {
    checks: [TWO_HANDS, '手指微彎', '兩手上下相對', '中間留出空間'],
    score(A, B, P, k) {
      const claw = (c) => Math.min(highGood(c, 0.1 / k.t, 0.25 / k.t), lowGood(c, 0.7 * k.t, 0.9 * k.t));
      const gap = Math.abs(A.pc.y - B.pc.y) / P;
      return [
        both(A, B, (h) => allOf(h, FOUR, claw)),
        lowGood(Math.abs(A.pc.x - B.pc.x) / P, 0.8 * k.t, 1.4 * k.t),
        Math.min(highGood(gap, 0.8 / k.t, 1.1 / k.t), lowGood(gap, 3 * k.t, 3.8 * k.t)),
      ];
    },
  },
};

function kit(t) {
  return {
    t,
    ext: (c) => lowGood(c, 0.35 * t, 0.35 * t + 0.35),
    curled: (c) => highGood(c, 0.25 / t, 0.45 / t),
    near: (d, lim) => lowGood(d, lim * t * 1.25, lim * t * 2.2),
    up: (v) => highGood(-v.y, 0.2 / t, 0.55 / t),
    down: (v) => highGood(v.y, 0.2 / t, 0.55 / t),
    flat: (v) => highGood(Math.abs(v.x), 0.3 / t, 0.65 / t),
  };
}

/**
 * @param {{landmarks: object[][], worldLandmarks?: object[][]}} result MediaPipe HandLandmarker result
 * @param {number} aspect video width / height
 * @param {Record<string, number>} tol per-seal tolerance; `tol[ALL]` scales all of them
 * @returns {{hands: number, seals: Record<string, {score:number, pass:boolean, values:number[]}>, best: string|null, closest: string|null}}
 */
export function analyze(result, aspect = 16 / 9, tol = {}) {
  const all = tol[ALL] ?? 1;
  const lms = result?.landmarks ?? [];
  const hands = lms.slice(0, 2).map((h, i) => prepHand(h, result.worldLandmarks?.[i], aspect));
  hands.sort((a, b) => a.pc.x - b.pc.x);
  const seals = {};
  let best = null, closest = null;
  for (const [id, rule] of Object.entries(RULES)) {
    let values;
    const k = kit((tol[id] ?? 1) * all);
    if (hands.length === 2) {
      const [A, B] = hands;
      values = [1, ...rule.score(A, B, (A.size + B.size) / 2 || 1e-6, k)];
    } else if (hands.length === 1 && rule.single) {
      values = [1, ...rule.single(hands[0], hands[0].size || 1e-6, k)];
    } else {
      values = rule.checks.map(() => 0);
    }
    const score = values.reduce((a, b) => a + b, 0) / values.length;
    const pass = score >= PASS_SCORE && values.every((v) => v >= MIN_CHECK);
    seals[id] = { score, pass, values };
    if (pass && (!best || score > seals[best].score)) best = id;
    if (hands.length && (!closest || score > seals[closest].score)) closest = id;
  }
  return { hands: hands.length, seals, best, closest };
}
