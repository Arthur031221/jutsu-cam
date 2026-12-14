// Procedural hand model with the same 21-point layout as MediaPipe.
// Used for the seal demonstrations and to generate test input for the recognizer.
//
// Pose space: palm units (wrist -> middle MCP is ~1), x right, y down, z towards
// the viewer is negative. Poses are described as seen in the mirrored preview.

const D = Math.PI / 180;

const FINGERS = [
  { base: [-0.32, 0.95], phi: -1.1, len: [0.42, 0.26, 0.2] }, // index
  { base: [-0.1, 1.0], phi: 0, len: [0.47, 0.29, 0.22] }, // middle
  { base: [0.13, 0.95], phi: 0.8, len: [0.43, 0.27, 0.21] }, // ring
  { base: [0.34, 0.84], phi: 1.7, len: [0.34, 0.21, 0.19] }, // pinky
];
const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky'];
const THUMB_LEN = [0.32, 0.27, 0.23];
const WORLD_SCALE = 0.085; // metres per palm unit

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

export function hand(p) {
  return {
    side: 'R', x: 0, y: 0, roll: 0, twist: 0, back: false, spread: 6, thumbAngle: 40,
    ...p,
    curl: { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0, ...(p.curl ?? {}) },
  };
}

export function mirror(p) {
  return { ...p, side: p.side === 'R' ? 'L' : 'R', x: -p.x, roll: -p.roll, twist: -p.twist };
}

/** @returns {{pts: {x,y,z}[], world: {x,y,z}[]}} */
export function buildHand(params) {
  const p = hand(params);
  const L = new Array(21);
  L[0] = [0, 0, 0];

  // thumb
  const a = p.thumbAngle * D;
  const tBase = norm([-Math.sin(a), Math.cos(a), 0.2]);
  const tCurl = norm([0.55, 0.25, 0.8]);
  let cur = [-0.2, 0.2, 0.04];
  L[1] = cur;
  for (let i = 0; i < 3; i++) {
    const t = Math.min(1, p.curl.thumb * (0.5 + 0.25 * i));
    cur = add(cur, norm(mix(tBase, tCurl, t)), THUMB_LEN[i]);
    L[2 + i] = cur;
  }

  // fingers: flexion bends towards the palm normal (+z)
  FINGERS.forEach((f, k) => {
    const i0 = 5 + k * 4;
    const phi = f.phi * p.spread * D;
    const c = p.curl[FINGER_NAMES[k]];
    const theta = [70 * c, 170 * c, 235 * c].map((x) => x * D);
    let q = [f.base[0], f.base[1], 0];
    L[i0] = q;
    for (let j = 0; j < 3; j++) {
      const t = theta[j];
      q = add(q, [Math.sin(phi) * Math.cos(t), Math.cos(phi) * Math.cos(t), Math.sin(t)], f.len[j]);
      L[i0 + 1 + j] = q;
    }
  });

  const tw = p.twist * D, r = p.roll * D;
  const pts = [], world = [];
  for (let [x, y, z] of L) {
    if (p.side === 'L') x = -x;
    if (p.back) { x = -x; z = -z; }
    [x, z] = [x * Math.cos(tw) + z * Math.sin(tw), -x * Math.sin(tw) + z * Math.cos(tw)];
    [x, y] = [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
    pts.push({ x: p.x + x, y: p.y - y, z: -z });
    world.push({ x: x * WORLD_SCALE, y: -y * WORLD_SCALE, z: -z * WORLD_SCALE });
  }
  return { pts, world };
}

/** Shift a right-hand pose sideways so landmark `idx` sits `gap/2` right of the centre, then mirror it. */
function symmetric(right, idx, gap, y = 0) {
  right = hand(right);
  const probe = buildHand({ ...right, x: 0, y: 0 }).pts[idx];
  const r = { ...right, x: gap / 2 - probe.x, y: y - probe.y };
  return [mirror(r), r];
}

function horsePose() {
  const base = { side: 'R', thumbAngle: 95, spread: 2, curl: { thumb: 0, index: 0, middle: 1, ring: 1, pinky: 1 } };
  const h = buildHand(base).pts;
  // roll so the index tip sits straight above the thumb tip
  const dx = h[8].x - h[4].x, dyUp = -(h[8].y - h[4].y);
  return symmetric({ ...base, roll: Math.atan2(dx, dyUp) / D }, 8, 0.06, -0.6);
}

export const POSES = {
  tora: symmetric({ side: 'R', twist: -30, spread: 2, thumbAngle: 20, curl: { thumb: 0.8, index: 0, middle: 0, ring: 1, pinky: 1 } }, 8, 0.12, -1.6),
  mi: symmetric({ side: 'R', twist: -20, curl: { thumb: 0.8, index: 1, middle: 1, ring: 1, pinky: 1 } }, 5, 0.2, -0.6),
  uma: horsePose(),
  inu: [
    hand({ side: 'L', x: 0, y: 0.6, twist: 20, curl: { thumb: 0.8, index: 1, middle: 1, ring: 1, pinky: 1 } }),
    hand({ side: 'R', x: 1.1, y: -0.55, roll: 90, twist: -35, spread: 2, thumbAngle: 25, curl: { thumb: 0.2, index: 0.05, middle: 0.05, ring: 0.05, pinky: 0.05 } }),
  ],
  i: symmetric({ side: 'R', roll: 90, twist: -35, spread: 2, thumbAngle: 25, curl: { thumb: 0.15, index: 0.05, middle: 0.05, ring: 0.05, pinky: 0.05 } }, 12, 0.06),
};

/** Hands apart and relaxed; the start of every demo animation. */
export function relaxedFrom(pose) {
  return pose.map((p) => ({
    ...p,
    x: Math.sign(p.x || (p.side === 'R' ? 1 : -1)) * 1.9,
    y: 0.9,
    roll: p.roll * 0.25,
    twist: p.twist * 0.5,
    thumbAngle: 35,
    curl: { thumb: 0.1, index: 0.12, middle: 0.12, ring: 0.15, pinky: 0.18 },
  }));
}

export function lerpPose(a, b, t) {
  return a.map((pa, i) => {
    const pb = b[i], out = { ...pb, curl: {} };
    for (const k of ['x', 'y', 'roll', 'twist', 'spread', 'thumbAngle']) out[k] = pa[k] + (pb[k] - pa[k]) * t;
    for (const k of Object.keys(pb.curl)) out.curl[k] = pa.curl[k] + (pb.curl[k] - pa.curl[k]) * t;
    return out;
  });
}

/**
 * Convert a pose to a MediaPipe-like result as the camera would see it (not mirrored).
 * @param {object[]} pose hand params
 * @param {{cx?:number, cy?:number, size?:number, aspect?:number, rotate?:number, noise?:number}} o
 */
export function toResult(pose, { cx = 0.5, cy = 0.5, size = 0.2, aspect = 16 / 9, rotate = 0, noise = 0 } = {}) {
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * noise;
  const cr = Math.cos(rotate * D), sr = Math.sin(rotate * D);
  const landmarks = [], worldLandmarks = [];
  for (const p of pose) {
    const { pts, world } = buildHand(p);
    landmarks.push(pts.map(({ x, y, z }) => {
      const rx = x * cr - y * sr, ry = x * sr + y * cr;
      return { x: 1 - (cx + (rx * size) / aspect) + gauss(), y: cy + ry * size + gauss(), z: z * size };
    }));
    worldLandmarks.push(world.map(({ x, y, z }) => ({ x: -x + gauss() * 0.3, y: y + gauss() * 0.3, z: z + gauss() * 0.3 })));
  }
  return { landmarks, worldLandmarks };
}

// ---------------- drawing ----------------

// line-art on indigo, the second hand a shade lighter so overlaps stay readable
export const INK = [
  { fill: '#1b2944', line: '#e4dcc8' },
  { fill: '#2a3d61', line: '#e4dcc8' },
];
const PALM = [0, 1, 5, 9, 13, 17];
const CHAINS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

export function poseBounds(poses) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pose of poses) for (const p of pose) for (const q of buildHand(p).pts) {
    x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
  }
  return { x0, y0, x1, y1 };
}

/** Draw a pose fitted into the given box. */
export function drawPose(ctx, pose, box, bounds = poseBounds([pose]), opts = {}) {
  const pad = 0.35;
  const bw = bounds.x1 - bounds.x0 + pad * 2, bh = bounds.y1 - bounds.y0 + pad * 2;
  const s = Math.min(box.w / bw, box.h / bh);
  const ox = box.x + (box.w - bw * s) / 2 - (bounds.x0 - pad) * s;
  const oy = box.y + (box.h - bh * s) / 2 - (bounds.y0 - pad) * s;
  const w = 0.2 * s, ol = Math.max(1.2, s * 0.025);

  const items = [];
  pose.forEach((p, hi) => {
    const pts = buildHand(p).pts.map((q) => ({ x: ox + q.x * s, y: oy + q.y * s, z: q.z }));
    const palette = opts.palette ?? INK;
    const color = palette[hi % palette.length];
    const zAvg = (ids) => ids.reduce((a, i) => a + pts[i].z, 0) / ids.length;
    // widen the wrist so the palm reads as a hand rather than a wedge
    const w0 = pts[0], m = pts[9];
    const len = Math.hypot(m.x - w0.x, m.y - w0.y) || 1;
    let nx = -(m.y - w0.y) / len, ny = (m.x - w0.x) / len;
    if (nx * (pts[1].x - w0.x) + ny * (pts[1].y - w0.y) < 0) { nx = -nx; ny = -ny; }
    const half = len * 0.22;
    const wristT = { x: w0.x + nx * half, y: w0.y + ny * half }, wristP = { x: w0.x - nx * half, y: w0.y - ny * half };
    const palm = [wristT, pts[1], pts[5], pts[9], pts[13], pts[17], wristP];
    items.push({ z: zAvg(PALM) + 0.08, pts: palm, closed: true, w: w * 1.1, color });
    CHAINS.forEach((c, ci) => items.push({ z: zAvg(c.slice(1)), pts: c.map((i) => pts[i]), w: ci === 0 ? w * 1.1 : w, color }));
  });
  items.sort((a, b) => b.z - a.z);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const it of items) {
    ctx.beginPath();
    it.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    if (it.closed) ctx.closePath();
    ctx.strokeStyle = it.color.line;
    ctx.lineWidth = it.w + ol * 2;
    ctx.stroke();
    if (it.closed) { ctx.fillStyle = it.color.fill; ctx.fill(); }
    ctx.strokeStyle = it.color.fill;
    ctx.lineWidth = it.w;
    ctx.stroke();
  }
  ctx.restore();
}
