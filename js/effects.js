const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

function makeSprite(stops, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

/** Soft cloud: a few overlapping blobs so smoke reads as billows rather than discs. */
function makeCloud(size = 160) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const blobs = [[0.5, 0.55, 0.3], [0.33, 0.5, 0.2], [0.67, 0.48, 0.21], [0.45, 0.35, 0.2], [0.6, 0.66, 0.2]];
  for (const [x, y, r] of blobs) {
    const grd = g.createRadialGradient(x * size, y * size, 0, x * size, y * size, r * size);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.6, 'rgba(240,240,240,0.7)');
    grd.addColorStop(1, 'rgba(225,225,230,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  }
  return c;
}

function makeSprites() {
  return {
    fire: makeSprite([[0, 'rgba(255,255,225,1)'], [0.18, 'rgba(255,225,110,0.95)'], [0.42, 'rgba(255,130,25,0.75)'], [0.72, 'rgba(210,40,0,0.3)'], [1, 'rgba(120,0,0,0)']]),
    flame: makeSprite([[0, 'rgba(255,200,90,0.9)'], [0.4, 'rgba(255,100,10,0.6)'], [0.8, 'rgba(180,20,0,0.15)'], [1, 'rgba(100,0,0,0)']], 64),
    ember: makeSprite([[0, 'rgba(255,240,180,1)'], [0.4, 'rgba(255,140,30,0.6)'], [1, 'rgba(255,60,0,0)']], 32),
    elec: makeSprite([[0, 'rgba(255,255,255,1)'], [0.22, 'rgba(190,220,255,0.85)'], [0.55, 'rgba(90,140,255,0.3)'], [1, 'rgba(60,80,255,0)']]),
    chakra: makeSprite([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(170,225,255,0.9)'], [0.65, 'rgba(60,150,255,0.35)'], [1, 'rgba(20,90,255,0)']]),
    smoke: makeCloud(),
    soot: makeSprite([[0, 'rgba(70,62,58,0.55)'], [0.6, 'rgba(60,55,52,0.3)'], [1, 'rgba(50,50,50,0)']], 64),
  };
}

export function palmCenter(hand) {
  const ids = [0, 5, 9, 13, 17];
  let x = 0, y = 0;
  for (const i of ids) { x += hand[i].x; y += hand[i].y; }
  return { x: x / ids.length, y: y / ids.length };
}

function handsCenter(hands) {
  if (!hands.length) return null;
  let x = 0, y = 0;
  for (const h of hands) { const p = palmCenter(h); x += p.x; y += p.y; }
  return { x: x / hands.length, y: y / hands.length };
}

// Jagged bolt via midpoint displacement.
function boltPath(x1, y1, x2, y2, rough, depth = 5) {
  let pts = [[x1, y1], [x2, y2]];
  let off = rough;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const nx = -(by - ay), ny = bx - ax, len = Math.hypot(nx, ny) || 1, o = rand(-off, off);
      next.push([(ax + bx) / 2 + (nx / len) * o, (ay + by) / 2 + (ny / len) * o], pts[i + 1]);
    }
    pts = next;
    off /= 2;
  }
  return pts;
}

function strokeBolt(ctx, pts, scale = 1) {
  for (const [w, col] of [[9 * scale, 'rgba(70,120,255,0.3)'], [3.5 * scale, 'rgba(175,215,255,0.9)'], [1.4 * scale, '#fff']]) {
    ctx.lineWidth = w;
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
}

export const DURATION = { fire: 4.4, chidori: 8, clone: 8, rasengan: 5 };

export class EffectEngine {
  constructor() {
    this.sprites = makeSprites();
    this.particles = [];
    this.effects = [];
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '255,255,255';
    this.clone = { alpha: 0, slots: [] };
  }

  get busy() { return this.effects.length > 0; }
  has(id) { return this.effects.some((e) => e.id === id); }

  trigger(jutsu, env) {
    const anchor = handsCenter(env.hands) ?? { x: env.W / 2, y: env.H / 2 };
    const fx = { id: jutsu.id, t: 0, dur: DURATION[jutsu.id] ?? 3, anchor };
    if (jutsu.id === 'fire') fx.mouth = env.mouth ?? { x: anchor.x, y: anchor.y - env.H * 0.15 };
    if (jutsu.id === 'clone') {
      this.clone.slots = [{ dx: -0.3, s: 0.92 }, { dx: 0.3, s: 0.92 }, { dx: -0.56, s: 0.8 }, { dx: 0.56, s: 0.8 }];
      for (const s of this.clone.slots) this._poof(env.W / 2 + s.dx * env.W, env.H * 0.55, env);
      this._poof(anchor.x, anchor.y, env, 0.6);
      this.flash = 0.25;
      this.flashColor = '255,255,255';
    }
    this.effects = this.effects.filter((e) => e.id !== jutsu.id);
    this.effects.push(fx);
  }

  _spawn(p) {
    if (this.particles.length > 3000) return;
    this.particles.push({ vx: 0, vy: 0, drag: 0.98, g: 0, grow: 0, blend: 'lighter', alpha: 1, rot: 0, ...p, age: 0 });
  }

  _poof(x, y, env, scale = 1) {
    const s = Math.min(env.W, env.H) * scale;
    for (let i = 0; i < 26; i++) {
      const a = rand(0, Math.PI * 2), v = rand(60, 380) * scale;
      this._spawn({ x: x + rand(-20, 20), y: y + rand(-60, 60), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 30,
        life: rand(0.55, 1.0), size: rand(0.2, 0.34) * s, grow: s * 0.35, sprite: 'smoke', blend: 'source-over', drag: 0.88, alpha: 0.95 });
    }
  }

  update(dt, env) {
    this.shake *= Math.pow(0.02, dt);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    for (const fx of this.effects) {
      fx.t += dt;
      const c = handsCenter(env.hands);
      if (c) fx.anchor = { x: lerp(fx.anchor.x, c.x, 0.35), y: lerp(fx.anchor.y, c.y, 0.35) };
      this[`_update_${fx.id}`]?.(fx, dt, env);
    }
    this.effects = this.effects.filter((fx) => fx.t < fx.dur);
    if (!this.has('clone')) this.clone.alpha = 0;

    for (const p of this.particles) {
      p.age += dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  // --- 火遁・豪火球之術: a stream of fire from the mouth that swells into a huge ball ---
  _update_fire(fx, dt, env) {
    const S = Math.min(env.W, env.H);
    if (env.mouth) fx.mouth = { x: lerp(fx.mouth.x, env.mouth.x, 0.3), y: lerp(fx.mouth.y, env.mouth.y, 0.3) };
    const m = fx.mouth;
    const INHALE = 0.35;
    if (fx.t < INHALE) {
      for (let i = 0; i < 4; i++) {
        const a = rand(0, Math.PI * 2), r = rand(0.06, 0.14) * S;
        const x = m.x + Math.cos(a) * r, y = m.y + Math.sin(a) * r;
        this._spawn({ x, y, vx: (m.x - x) * 3, vy: (m.y - y) * 3, life: 0.3, size: rand(8, 18), sprite: 'ember', drag: 1 });
      }
      return;
    }
    if (!fx.blown) { fx.blown = true; this.shake = 22; this.flash = 0.7; this.flashColor = '255,190,110'; }
    const grow = easeOut((fx.t - INHALE) / 1.3);
    const target = { x: lerp(m.x, env.W / 2, 0.35), y: lerp(m.y, env.H * 0.52, 0.5) };
    fx.cx = lerp(m.x, target.x, grow);
    fx.cy = lerp(m.y, target.y, grow);
    fx.r = lerp(0.03, 0.46, grow) * S;
    const live = fx.t < fx.dur - 1.0;
    if (live) {
      // stream from the mouth into the ball
      for (let i = 0; i < 10; i++) {
        const k = Math.random();
        this._spawn({ x: lerp(m.x, fx.cx, k) + rand(-8, 8), y: lerp(m.y, fx.cy, k) + rand(-8, 8), vx: rand(-60, 60), vy: rand(-90, 10),
          life: rand(0.2, 0.45), size: lerp(0.04, 0.14, k) * S, grow: S * 0.1, sprite: 'flame', blend: 'source-over', alpha: 0.85, drag: 0.92, g: -150 });
      }
      // rolling edge of the ball
      for (let i = 0; i < 30; i++) {
        const a = rand(0, Math.PI * 2), rr = fx.r * rand(0.55, 1.0), v = rand(60, 260);
        this._spawn({ x: fx.cx + Math.cos(a) * rr, y: fx.cy + Math.sin(a) * rr, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70,
          life: rand(0.35, 0.8), size: rand(0.06, 0.15) * S, grow: S * 0.12, drag: 0.94, g: -160,
          ...(i % 7 ? { sprite: 'flame', blend: 'source-over', alpha: 0.8 } : { sprite: 'fire' }) });
      }
      if (Math.random() < 0.35) this.shake = Math.max(this.shake, 9);
    } else {
      for (let i = 0; i < 5; i++) {
        const a = rand(0, Math.PI * 2), rr = fx.r * rand(0, 0.9);
        this._spawn({ x: fx.cx + Math.cos(a) * rr, y: fx.cy + Math.sin(a) * rr, vx: rand(-40, 40), vy: rand(-140, -60),
          life: rand(0.8, 1.4), size: rand(0.08, 0.16) * S, grow: S * 0.15, sprite: 'soot', blend: 'source-over', drag: 0.97, alpha: 0.8 });
      }
    }
  }

  _draw_fire(ctx, fx, env, copy = false) {
    const S = Math.min(env.W, env.H);
    if (fx.t < 0.35) {
      const r = lerp(6, 0.05 * S, fx.t / 0.35);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.sprites.fire, fx.mouth.x - r * 2, fx.mouth.y - r * 2, r * 4, r * 4);
      return;
    }
    const fade = clamp((fx.dur - fx.t) / 1.0, 0, 1);
    ctx.globalCompositeOperation = 'source-over';
    if (!copy) {
      ctx.fillStyle = `rgba(200,40,0,${0.3 * fade})`;
      ctx.fillRect(0, 0, env.W, env.H);
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    const r = fx.r * (1 + 0.05 * Math.sin(fx.t * 27));
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.sprites.flame, fx.cx - r * 1.7, fx.cy - r * 1.7, r * 3.4, r * 3.4);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * 0.6;
    ctx.drawImage(this.sprites.fire, fx.cx - r, fx.cy - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // --- 千鳥: dense lightning gathered in one hand ---
  _update_chidori(fx, dt, env) {
    if (!fx.started) { fx.started = true; this.flash = 0.8; this.flashColor = '200,220,255'; }
    fx.fade = clamp(fx.t / 0.25, 0, 1) * clamp((fx.dur - fx.t) / 0.5, 0, 1);
    // the anime holds Chidori in the lower hand
    let hand = null;
    for (const h of env.hands) { const p = palmCenter(h); if (!hand || p.y > hand.y) hand = p; }
    if (hand) fx.hand = fx.hand ? { x: lerp(fx.hand.x, hand.x, 0.55), y: lerp(fx.hand.y, hand.y, 0.55) } : hand;
    fx.hand ??= { ...fx.anchor };
    for (let i = 0; i < 8 * fx.fade; i++) {
      const a = rand(0, Math.PI * 2), v = rand(200, 700);
      this._spawn({ x: fx.hand.x, y: fx.hand.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.1, 0.3), size: rand(5, 13), sprite: 'elec', drag: 0.88, g: 500 });
    }
    if (Math.random() < 0.08 * fx.fade) { this.flash = 0.3; this.flashColor = '180,205,255'; this.shake = Math.max(this.shake, 5); }
  }

  _draw_chidori(ctx, fx, env, copy = false) {
    const S = Math.min(env.W, env.H), f = fx.fade ?? 1, { x, y } = fx.hand;
    if (!copy) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(4,10,36,${0.4 * f})`;
      ctx.fillRect(0, 0, env.W, env.H);
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = f;
    const g = (0.2 + 0.05 * Math.sin(fx.t * 60) + rand(0, 0.04)) * S;
    ctx.drawImage(this.sprites.elec, x - g * 1.8, y - g * 1.8, g * 3.6, g * 3.6);
    ctx.drawImage(this.sprites.elec, x - g * 0.6, y - g * 0.6, g * 1.2, g * 1.2);
    ctx.lineJoin = 'round';
    // a tight knot of short arcs around the palm
    for (let i = 0; i < 14; i++) {
      const a = rand(0, Math.PI * 2), len = rand(0.04, 0.16) * S, r0 = rand(0, 0.03) * S;
      const pts = boltPath(x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * len, y + Math.sin(a) * len, len * 0.5, 4);
      strokeBolt(ctx, pts, 0.7);
    }
    // a few long arcs, some reaching the floor
    for (let i = 0; i < 3; i++) {
      const down = Math.random() < 0.4;
      const a = down ? rand(Math.PI * 0.3, Math.PI * 0.7) : rand(0, Math.PI * 2);
      const len = down ? env.H - y : rand(0.2, 0.45) * S;
      const pts = boltPath(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, len * 0.3, 6);
      strokeBolt(ctx, pts, 1);
    }
    ctx.globalAlpha = 1;
  }

  // --- 影分身之術 ---
  _update_clone(fx, dt, env) {
    // stay out as long as another jutsu is running, so the clones can join in
    if (this.effects.some((e) => e.id !== 'clone')) fx.dur = Math.max(fx.dur, fx.t + 1.5);
    const appear = clamp((fx.t - 0.2) / 0.25, 0, 1);
    const vanish = clamp((fx.dur - 0.3 - fx.t) / 0.3, 0, 1);
    this.clone.alpha = Math.min(appear, vanish);
    if (!fx.poofOut && fx.t > fx.dur - 0.6) {
      fx.poofOut = true;
      for (const s of this.clone.slots) this._poof(env.W / 2 + s.dx * env.W, env.H * 0.55, env);
      env.onPoof?.();
    }
  }

  // --- 螺旋丸: a spinning sphere of chakra held between the hands ---
  // States: hold (sits on the lower palm, rubbing with the upper hand grows it),
  // thrown (flies off along the throwing hand's velocity), boom (shockwave).
  _update_rasengan(fx, dt, env) {
    const S = Math.min(env.W, env.H);
    fx.spin = (fx.spin ?? 0) + dt * (18 + (fx.r ?? 0) / S * 60);
    fx.state ??= 'hold';
    fx.dur = Infinity;

    if (fx.state === 'hold') {
      fx.growth ??= 0;
      fx.lost ??= 0;
      const hands = env.hands.map((h) => ({ pc: palmCenter(h), size: Math.hypot(h[9].x - h[0].x, h[9].y - h[0].y) || 1 }))
        .sort((a, b) => a.pc.y - b.pc.y);
      const lower = hands[hands.length - 1], upper = hands.length > 1 ? hands[0] : null;

      if (lower) fx.sawHand = true;
      if (!lower && !fx.sawHand) {
        // no hands at all (keyboard or preview button): play the whole thing as a demo
        fx.growth = Math.min(1, fx.t / 2.2);
        fx.pos = { ...fx.anchor };
        if (fx.t > 2.8) {
          fx.vel = { x: env.W * 2, y: -env.H * 0.4 };
          fx.palm = 1;
          fx.lost = 0.05;
        }
      } else if (lower) {
        fx.lost = 0;
        if (fx.prevLower && dt > 0) {
          const vx = (lower.pc.x - fx.prevLower.x) / dt, vy = (lower.pc.y - fx.prevLower.y) / dt;
          fx.vel = fx.vel ? { x: lerp(fx.vel.x, vx, 0.6), y: lerp(fx.vel.y, vy, 0.6) } : { x: vx, y: vy };
          fx.palm = lower.size;
        }
        fx.prevLower = lower.pc;
        // rubbing: speed of the upper hand in palm lengths per second
        if (upper && fx.prevUpper && dt > 0) {
          const sp = Math.hypot(upper.pc.x - fx.prevUpper.x, upper.pc.y - fx.prevUpper.y) / dt / upper.size;
          if (sp > 0.8) fx.growth = Math.min(1, fx.growth + Math.min(sp, 12) * dt * 0.035);
        }
        fx.prevUpper = upper?.pc ?? null;
        fx.growth = Math.max(0, fx.growth - dt * 0.02);
        const r = fx.r ?? 0;
        const target = { x: lower.pc.x, y: lower.pc.y - r * 0.85 - lower.size * 0.2 };
        fx.pos = fx.pos ? { x: lerp(fx.pos.x, target.x, 0.5), y: lerp(fx.pos.y, target.y, 0.5) } : target;
      } else {
        fx.lost += dt;
      }
      fx.pos ??= { ...fx.anchor };

      const form = easeOut(fx.t / 0.8);
      fx.r = form * lerp(0.06, 0.22, fx.growth) * S * (1 + 0.04 * Math.sin(fx.t * 40));
      fx.level = fx.growth;

      // throw: the holding hand moves fast, or vanishes right after moving fast (motion blur)
      const speed = fx.vel && fx.palm ? Math.hypot(fx.vel.x, fx.vel.y) / fx.palm : 0;
      if (fx.t > 1 && (speed > 7 || (fx.lost > 0 && fx.lost < 0.2 && speed > 3.5))) {
        const m = Math.hypot(fx.vel.x, fx.vel.y) || 1, v = Math.max(m * 1.3, env.W * 1.2);
        fx.state = 'thrown';
        fx.tState = 0;
        fx.fly = { x: (fx.vel.x / m) * v, y: (fx.vel.y / m) * v };
        env.onRasengan?.('throw');
      } else if (fx.lost > 1.5 || fx.t > 30) {
        fx.state = 'fade';
        fx.tState = 0;
      }
      for (let i = 0; i < 3 + fx.growth * 6; i++) {
        const a = rand(0, Math.PI * 2), rr = fx.r * rand(1.1, 1.6), v = rand(300, 700);
        this._spawn({ x: fx.pos.x + Math.cos(a) * rr, y: fx.pos.y + Math.sin(a) * rr, vx: -Math.sin(a) * v, vy: Math.cos(a) * v,
          life: rand(0.15, 0.3), size: rand(4, 10), sprite: 'chakra', drag: 0.9 });
      }
      if (fx.t < 0.8 || fx.growth > 0.6) this.shake = Math.max(this.shake, 2 + fx.growth * 4);
      fx.fade = 1;
    } else if (fx.state === 'thrown') {
      fx.tState += dt;
      fx.pos = { x: fx.pos.x + fx.fly.x * dt, y: fx.pos.y + fx.fly.y * dt };
      fx.r *= 1 + dt * 1.2;
      for (let i = 0; i < 6; i++) {
        this._spawn({ x: fx.pos.x + rand(-1, 1) * fx.r * 0.5, y: fx.pos.y + rand(-1, 1) * fx.r * 0.5, vx: -fx.fly.x * 0.1 + rand(-60, 60), vy: -fx.fly.y * 0.1 + rand(-60, 60),
          life: rand(0.2, 0.4), size: rand(0.3, 0.7) * fx.r, sprite: 'chakra', drag: 0.9 });
      }
      const out = fx.pos.x < -fx.r || fx.pos.x > env.W + fx.r || fx.pos.y < -fx.r || fx.pos.y > env.H + fx.r;
      if (fx.tState > 0.55 || out) {
        fx.state = 'boom';
        fx.tState = 0;
        fx.pos = { x: clamp(fx.pos.x, 0, env.W), y: clamp(fx.pos.y, 0, env.H) };
        this.shake = 30;
        this.flash = 0.9;
        this.flashColor = '170,215,255';
        for (let i = 0; i < 90; i++) {
          const a = rand(0, Math.PI * 2), v = rand(300, 1400);
          this._spawn({ x: fx.pos.x, y: fx.pos.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 0.9), size: rand(10, 0.06 * S), grow: S * 0.05, sprite: 'chakra', drag: 0.9 });
        }
        env.onRasengan?.('boom');
      }
    } else if (fx.state === 'boom') {
      fx.tState += dt;
      if (fx.tState > 1.1) fx.dur = 0;
    } else {
      fx.tState += dt;
      fx.fade = clamp(1 - fx.tState / 0.5, 0, 1);
      if (fx.tState > 0.5) fx.dur = 0;
    }
  }

  /** For the audio loop: is a Rasengan out, and how big. */
  rasengan() {
    const fx = this.effects.find((e) => e.id === 'rasengan');
    return fx ? { state: fx.state ?? 'hold', level: fx.level ?? 0 } : null;
  }

  _draw_rasengan(ctx, fx, env, copy = false) {
    if (fx.state === 'boom') {
      if (copy) return;
      const k = fx.tState / 1.1, S = Math.min(env.W, env.H);
      ctx.globalCompositeOperation = 'lighter';
      for (const [d, w] of [[0, 18], [0.12, 8]]) {
        const rr = easeOut(clamp(k - d, 0, 1)) * S * 0.9;
        ctx.strokeStyle = `rgba(150,210,255,${(1 - k) * 0.8})`;
        ctx.lineWidth = w * (1 - k) + 1;
        ctx.beginPath();
        ctx.arc(fx.pos.x, fx.pos.y, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      const g = (1 - k) * S * 0.5;
      ctx.globalAlpha = 1 - k;
      ctx.drawImage(this.sprites.chakra, fx.pos.x - g, fx.pos.y - g, g * 2, g * 2);
      ctx.globalAlpha = 1;
      return;
    }
    const { x, y } = fx.pos ?? fx.anchor, r = fx.r ?? 0, f = fx.fade ?? 1;
    if (r < 1) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = f;
    ctx.drawImage(this.sprites.chakra, x - r * 3, y - r * 3, r * 6, r * 6);
    // translucent shell
    const shell = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    shell.addColorStop(0, 'rgba(230,248,255,0.9)');
    shell.addColorStop(0.55, 'rgba(110,190,255,0.45)');
    shell.addColorStop(1, 'rgba(60,140,255,0.15)');
    ctx.fillStyle = shell;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // spiral streaks: ellipses at different tilts, rotating fast
    ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const tilt = (i / 12) * Math.PI + fx.spin * 0.15;
      const start = fx.spin + i * 1.7;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.scale(1, 0.35 + 0.25 * Math.sin(i * 2.3));
      ctx.strokeStyle = `rgba(${i % 2 ? '200,235,255' : '120,190,255'},0.8)`;
      ctx.lineWidth = Math.max(1.2, r * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.75 + 0.2 * Math.sin(i)), start, start + 1.8);
      ctx.stroke();
      ctx.restore();
    }
    ctx.drawImage(this.sprites.chakra, x - r * 0.5, y - r * 0.5, r, r);
    ctx.globalAlpha = 1;
  }

  // --- render ---
  shakeOffset() {
    return { x: rand(-1, 1) * this.shake, y: rand(-1, 1) * this.shake };
  }

  /**
   * Draws the jutsu bodies (no particles, tints or flashes) again in a clone's
   * coordinate frame, so each clone appears to cast along with you.
   */
  drawCopies(ctx, env) {
    ctx.save();
    for (const fx of this.effects) if (fx.id !== 'clone') this[`_draw_${fx.id}`]?.(ctx, fx, env, true);
    ctx.restore();
  }

  get mirrored() { return this.has('clone') && this.effects.some((e) => e.id !== 'clone'); }

  draw(ctx, env) {
    ctx.save();
    for (const fx of this.effects) this[`_draw_${fx.id}`]?.(ctx, fx, env);
    for (const p of this.particles) {
      ctx.globalCompositeOperation = p.blend;
      ctx.globalAlpha = clamp((1 - p.age / p.life) * p.alpha, 0, 1);
      ctx.drawImage(this.sprites[p.sprite], p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${this.flashColor},${this.flash * 0.6})`;
      ctx.fillRect(0, 0, env.W, env.H);
    }
    ctx.restore();
  }
}
