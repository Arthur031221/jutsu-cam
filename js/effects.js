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

function makeSprites() {
  return {
    fire: makeSprite([[0, 'rgba(255,255,230,1)'], [0.2, 'rgba(255,220,90,0.95)'], [0.45, 'rgba(255,120,20,0.7)'], [0.75, 'rgba(200,30,0,0.25)'], [1, 'rgba(120,0,0,0)']]),
    ember: makeSprite([[0, 'rgba(255,240,180,1)'], [0.4, 'rgba(255,140,30,0.6)'], [1, 'rgba(255,60,0,0)']], 32),
    elec: makeSprite([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(180,210,255,0.8)'], [0.6, 'rgba(90,120,255,0.3)'], [1, 'rgba(60,40,255,0)']]),
    water: makeSprite([[0, 'rgba(240,255,255,0.95)'], [0.35, 'rgba(120,210,255,0.7)'], [1, 'rgba(0,110,255,0)']], 48),
    smoke: makeSprite([[0, 'rgba(235,235,235,0.85)'], [0.5, 'rgba(200,200,205,0.5)'], [1, 'rgba(180,180,190,0)']]),
  };
}

export function palmCenter(hand) {
  const ids = [0, 5, 9, 13, 17];
  let x = 0, y = 0;
  for (const i of ids) { x += hand[i].x; y += hand[i].y; }
  return { x: x / ids.length, y: y / ids.length };
}

function handsCenter(env) {
  if (!env.hands.length) return null;
  let x = 0, y = 0;
  for (const h of env.hands) { const p = palmCenter(h); x += p.x; y += p.y; }
  return { x: x / env.hands.length, y: y / env.hands.length };
}

// Jagged bolt via midpoint displacement.
function boltPath(x1, y1, x2, y2, rough, depth = 5) {
  let pts = [[x1, y1], [x2, y2]];
  let off = rough;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const nx = -(by - ay), ny = bx - ax;
      const len = Math.hypot(nx, ny) || 1;
      const o = rand(-off, off);
      next.push([mx + (nx / len) * o, my + (ny / len) * o], pts[i + 1]);
    }
    pts = next;
    off /= 2;
  }
  return pts;
}

export class EffectEngine {
  constructor() {
    this.sprites = makeSprites();
    this.particles = [];
    this.effects = [];
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '255,255,255';
    this.banner = null;
    this.clone = { alpha: 0, slots: [] };
  }

  get busy() { return this.effects.length > 0; }

  trigger(jutsu, env) {
    this.banner = { text: jutsu.name, color: jutsu.color, t: 0, dur: 2.4 };
    const fx = { id: jutsu.id, t: 0, anchor: handsCenter(env) ?? { x: env.W / 2, y: env.H / 2 } };
    fx.dur = { fire: 3.6, lightning: 6, water: 5.2, clone: 7 }[jutsu.id] ?? 3;
    if (jutsu.id === 'clone') {
      this.clone.slots = [
        { dx: -0.3, s: 0.92 }, { dx: 0.3, s: 0.92 },
        { dx: -0.56, s: 0.8 }, { dx: 0.56, s: 0.8 },
      ];
      for (const s of this.clone.slots) this._poof(env.W / 2 + s.dx * env.W, env.H * 0.55, env);
      fx.poofOut = false;
    }
    this.effects = this.effects.filter((e) => e.id !== jutsu.id);
    this.effects.push(fx);
  }

  _spawn(p) {
    if (this.particles.length > 2500) return;
    this.particles.push({ vx: 0, vy: 0, drag: 0.98, g: 0, grow: 0, blend: 'lighter', alpha: 1, ...p, age: 0 });
  }

  _poof(x, y, env) {
    const s = Math.min(env.W, env.H);
    for (let i = 0; i < 45; i++) {
      const a = rand(0, Math.PI * 2), v = rand(40, 320);
      this._spawn({ x: x + rand(-30, 30), y: y + rand(-80, 80), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: rand(0.6, 1.3),
        size: rand(0.12, 0.25) * s, grow: s * 0.25, sprite: 'smoke', blend: 'source-over', drag: 0.92, alpha: 0.9 });
    }
  }

  update(dt, env) {
    this.shake *= Math.pow(0.02, dt);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.dur) this.banner = null; }

    for (const fx of this.effects) {
      fx.t += dt;
      const c = handsCenter(env);
      if (c) fx.anchor = { x: lerp(fx.anchor.x, c.x, 0.35), y: lerp(fx.anchor.y, c.y, 0.35) };
      this[`_update_${fx.id}`]?.(fx, dt, env);
    }
    this.effects = this.effects.filter((fx) => fx.t < fx.dur);
    if (!this.effects.some((e) => e.id === 'clone')) this.clone.alpha = 0;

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

  // --- fire ---
  _update_fire(fx, dt, env) {
    const s = Math.min(env.W, env.H);
    const charge = 0.8;
    if (fx.t < charge) {
      for (let i = 0; i < 6; i++) {
        const a = rand(0, Math.PI * 2), r = rand(0.15, 0.3) * s;
        const x = fx.anchor.x + Math.cos(a) * r, y = fx.anchor.y + Math.sin(a) * r;
        this._spawn({ x, y, vx: (fx.anchor.x - x) * 2.2, vy: (fx.anchor.y - y) * 2.2, life: 0.45, size: rand(10, 26), sprite: 'ember', drag: 1 });
      }
    } else {
      if (!fx.blasted) { fx.blasted = true; this.shake = 28; this.flash = 0.9; this.flashColor = '255,200,120'; fx.origin = { ...fx.anchor }; }
      const p = easeOut((fx.t - charge) / 1.2);
      fx.cx = lerp(fx.origin.x, env.W / 2, p * 0.6);
      fx.cy = lerp(fx.origin.y, env.H / 2, p * 0.6);
      fx.r = lerp(0.08, 0.42, p) * s;
      if (fx.t < fx.dur - 0.7) {
        for (let i = 0; i < 26; i++) {
          const a = rand(0, Math.PI * 2), v = rand(80, 520);
          this._spawn({ x: fx.cx + Math.cos(a) * fx.r * 0.6, y: fx.cy + Math.sin(a) * fx.r * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
            life: rand(0.5, 1.1), size: rand(0.05, 0.13) * s, grow: s * 0.12, sprite: 'fire', drag: 0.95, g: -120 });
        }
        if (Math.random() < 0.3) this.shake = Math.max(this.shake, 10);
      }
    }
  }

  _draw_fire(ctx, fx, env) {
    const s = Math.min(env.W, env.H);
    if (fx.t < 0.8) {
      const r = lerp(10, 0.1 * s, fx.t / 0.8) * (1 + 0.1 * Math.sin(fx.t * 40));
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.sprites.fire, fx.anchor.x - r * 2, fx.anchor.y - r * 2, r * 4, r * 4);
      return;
    }
    const fade = clamp((fx.dur - fx.t) / 0.7, 0, 1);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(255,90,0,${0.22 * fade})`;
    ctx.fillRect(0, 0, env.W, env.H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    const r = fx.r * (1 + 0.06 * Math.sin(fx.t * 30));
    ctx.drawImage(this.sprites.fire, fx.cx - r * 1.6, fx.cy - r * 1.6, r * 3.2, r * 3.2);
    ctx.drawImage(this.sprites.fire, fx.cx - r, fx.cy - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // --- lightning ---
  _update_lightning(fx, dt, env) {
    if (!fx.started) { fx.started = true; this.flash = 0.7; this.flashColor = '200,220,255'; }
    const fade = clamp(fx.t / 0.2, 0, 1) * clamp((fx.dur - fx.t) / 0.5, 0, 1);
    fx.fade = fade;
    const hand = env.hands[0] ? palmCenter(env.hands[0]) : null;
    if (hand) fx.hand = fx.hand ? { x: lerp(fx.hand.x, hand.x, 0.5), y: lerp(fx.hand.y, hand.y, 0.5) } : hand;
    fx.hand ??= { ...fx.anchor };
    for (let i = 0; i < 5 * fade; i++) {
      const a = rand(0, Math.PI * 2), v = rand(150, 600);
      this._spawn({ x: fx.hand.x, y: fx.hand.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.15, 0.4), size: rand(6, 16), sprite: 'elec', drag: 0.9, g: 400 });
    }
    if (Math.random() < 0.06 * fade) { this.flash = 0.35; this.flashColor = '180,200,255'; this.shake = Math.max(this.shake, 6); }
  }

  _draw_lightning(ctx, fx, env) {
    const s = Math.min(env.W, env.H), fade = fx.fade ?? 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(5,10,40,${0.35 * fade})`;
    ctx.fillRect(0, 0, env.W, env.H);
    ctx.globalCompositeOperation = 'lighter';
    const g = (0.35 + 0.08 * Math.sin(fx.t * 50) + rand(0, 0.05)) * s;
    ctx.globalAlpha = fade;
    ctx.drawImage(this.sprites.elec, fx.hand.x - g, fx.hand.y - g, g * 2, g * 2);
    const n = 3 + Math.floor(Math.random() * 4);
    ctx.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), len = rand(0.12, 0.45) * s;
      const pts = boltPath(fx.hand.x, fx.hand.y, fx.hand.x + Math.cos(a) * len, fx.hand.y + Math.sin(a) * len, len * 0.35);
      for (const [w, col] of [[10, 'rgba(80,110,255,0.35)'], [4, 'rgba(160,200,255,0.9)'], [1.6, 'rgba(255,255,255,1)']]) {
        ctx.lineWidth = w;
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // --- water ---
  _waterLevel(t, dur) {
    if (t < 1.4) return easeOut(t / 1.4);
    if (t < dur - 1.6) return 1;
    return 1 - easeOut((t - (dur - 1.6)) / 1.6);
  }

  _update_water(fx, dt, env) {
    const s = Math.min(env.W, env.H);
    const level = this._waterLevel(fx.t, fx.dur) * env.H * 0.5;
    fx.level = level;
    if (fx.t < fx.dur - 1.6) {
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + rand(-0.5, 0.5), v = rand(400, 900);
        this._spawn({ x: fx.anchor.x, y: fx.anchor.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.6, 1.2), size: rand(8, 22), sprite: 'water', drag: 0.99, g: 1200 });
      }
    }
    for (let i = 0; i < 6 * (level / (env.H * 0.5)); i++) {
      const x = rand(0, env.W);
      this._spawn({ x, y: env.H - level + rand(-10, 10), vx: rand(-60, 60), vy: rand(-380, -120), life: rand(0.4, 0.9), size: rand(6, 0.03 * s), sprite: 'water', g: 900 });
    }
  }

  _draw_water(ctx, fx, env) {
    const level = fx.level ?? 0;
    if (level <= 1) return;
    const k = level / (env.H * 0.5);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(0,60,160,${0.18 * k})`;
    ctx.fillRect(0, 0, env.W, env.H);
    const layers = [
      { off: 0.0, amp: 28, f: 0.008, sp: 2.2, a: 0.45 },
      { off: 0.12, amp: 22, f: 0.012, sp: -3.1, a: 0.5 },
      { off: 0.26, amp: 16, f: 0.017, sp: 4.0, a: 0.6 },
    ];
    for (const L of layers) {
      const top = env.H - level * (1 - L.off);
      const grd = ctx.createLinearGradient(0, top - L.amp, 0, env.H);
      grd.addColorStop(0, `rgba(90,200,255,${L.a})`);
      grd.addColorStop(1, `rgba(0,40,130,${L.a + 0.2})`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(0, env.H);
      for (let x = 0; x <= env.W; x += 12) {
        const y = top + Math.sin(x * L.f + fx.t * L.sp) * L.amp + Math.sin(x * L.f * 2.3 - fx.t * L.sp * 0.7) * L.amp * 0.4;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(env.W, env.H);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(235,250,255,${0.55 * k})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  // --- clone ---
  _update_clone(fx, dt, env) {
    const appear = clamp((fx.t - 0.25) / 0.35, 0, 1);
    const vanish = clamp((fx.dur - 0.3 - fx.t) / 0.35, 0, 1);
    this.clone.alpha = Math.min(appear, vanish);
    if (!fx.poofOut && fx.t > fx.dur - 0.7) {
      fx.poofOut = true;
      for (const s of this.clone.slots) this._poof(env.W / 2 + s.dx * env.W, env.H * 0.55, env);
      env.onPoof?.();
    }
  }

  // --- render ---
  shakeOffset() {
    return { x: rand(-1, 1) * this.shake, y: rand(-1, 1) * this.shake };
  }

  draw(ctx, env) {
    ctx.save();
    for (const fx of this.effects) this[`_draw_${fx.id}`]?.(ctx, fx, env);

    for (const p of this.particles) {
      const k = 1 - p.age / p.life;
      ctx.globalCompositeOperation = p.blend;
      ctx.globalAlpha = clamp(k * p.alpha, 0, 1);
      const sz = p.size;
      ctx.drawImage(this.sprites[p.sprite], p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;

    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${this.flashColor},${this.flash * 0.6})`;
      ctx.fillRect(0, 0, env.W, env.H);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (this.banner) this._drawBanner(ctx, env);
    ctx.restore();
  }

  _drawBanner(ctx, env) {
    const b = this.banner;
    const inT = clamp(b.t / 0.25, 0, 1), outT = clamp((b.dur - b.t) / 0.4, 0, 1);
    const scale = lerp(1.6, 1, easeOut(inT));
    const size = Math.round(env.H * 0.085);
    ctx.save();
    ctx.globalAlpha = Math.min(inT, outT);
    ctx.translate(env.W / 2, env.H * 0.14);
    ctx.scale(scale, scale);
    ctx.font = `900 ${size}px "Noto Serif TC", "Songti TC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = 'rgba(10,8,6,0.9)';
    ctx.strokeText(b.text, 0, 0);
    ctx.shadowColor = b.color;
    ctx.shadowBlur = size * 0.5;
    ctx.fillStyle = '#fff8ea';
    ctx.fillText(b.text, 0, 0);
    ctx.restore();
  }
}
