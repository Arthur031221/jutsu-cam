// Writes a jutsu name down an empty part of the screen, one brush character at a time.

export const BRUSH_FONT = '"Yuji Boku", "Kaiti TC", serif';
const INK = '#0f0c0a';
const STAGGER = 0.2;
const WRITE = 0.26;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

function glyph(ch, size) {
  const pad = Math.ceil(size * 0.2);
  const c = document.createElement('canvas');
  c.width = c.height = size + pad * 2;
  const g = c.getContext('2d');
  g.font = `${size}px ${BRUSH_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = INK;
  g.fillText(ch, c.width / 2, c.height / 2 + size * 0.04);
  return c;
}

function stamp(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#b3261e';
  g.fillRect(size * 0.06, size * 0.06, size * 0.88, size * 0.88);
  g.strokeStyle = '#f7efe2';
  g.lineWidth = size * 0.05;
  g.strokeRect(size * 0.15, size * 0.15, size * 0.7, size * 0.7);
  g.font = `${size * 0.55}px ${BRUSH_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f7efe2';
  g.fillText('忍', size / 2, size / 2 + size * 0.03);
  return c;
}

export class Calligraphy {
  constructor() {
    this.items = [];
    this.mask = document.createElement('canvas');
    this.mctx = this.mask.getContext('2d');
    this.onStroke = null;
  }

  /**
   * @param {string} text
   * @param {{x:number, top:number, bottom:number, maxSize:number, hold:number}} o column centre x, vertical span in px
   */
  show(text, { x, top, bottom, maxSize, hold = 3 }) {
    const chars = [...text];
    const dots = chars.filter((c) => c === '・').length;
    const units = chars.length - dots * 0.55;
    const size = Math.min(maxSize, (bottom - top) / (units + 0.9));
    let y = top;
    const cells = chars.map((ch, i) => {
      const h = ch === '・' ? size * 0.45 : size;
      const cell = { ch, y: y + h / 2, size, img: ch === '・' ? null : glyph(ch, size), start: 0.1 + i * STAGGER, dots: [], done: false };
      y += h;
      return cell;
    });
    const end = cells[cells.length - 1].start + WRITE;
    this.items = [{
      t: 0, x, cells, size,
      stamp: { img: stamp(Math.round(size * 0.55)), y: y + size * 0.4, start: end + 0.15 },
      life: end + hold,
    }];
  }

  update(dt) {
    for (const it of this.items) {
      it.t += dt;
      for (const c of it.cells) {
        if (!c.done && it.t >= c.start) {
          c.done = true;
          if (c.img) {
            this.onStroke?.();
            const n = 4 + Math.floor(Math.random() * 5);
            for (let i = 0; i < n; i++) {
              const a = rand(0, Math.PI * 2), d = rand(0.45, 0.75) * c.size;
              c.dots.push({ dx: Math.cos(a) * d, dy: Math.sin(a) * d, r: rand(0.012, 0.035) * c.size });
            }
          }
        }
      }
    }
    this.items = this.items.filter((it) => it.t < it.life + 0.6);
  }

  draw(ctx) {
    for (const it of this.items) {
      const fade = clamp01((it.life + 0.6 - it.t) / 0.6);
      ctx.save();
      ctx.globalAlpha = fade;
      for (const c of it.cells) {
        const p = clamp01((it.t - c.start) / WRITE);
        if (p <= 0) continue;
        if (!c.img) {
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.arc(it.x, c.y, c.size * 0.07 * p, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        const pop = 1 + 0.12 * (1 - clamp01((it.t - c.start - WRITE) / 0.12)) * (p >= 1 ? 1 : 0);
        const img = p < 1 ? this._reveal(c.img, p, c) : c.img;
        const s = c.img.width * pop;
        ctx.shadowColor = 'rgba(255,248,232,0.9)';
        ctx.shadowBlur = c.size * 0.16;
        ctx.drawImage(img, it.x - s / 2, c.y - s / 2, s, s);
        ctx.shadowBlur = 0;
        ctx.fillStyle = INK;
        for (const d of c.dots) {
          ctx.beginPath();
          ctx.arc(it.x + d.dx, c.y + d.dy, d.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const st = it.stamp;
      const sp = clamp01((it.t - st.start) / 0.15);
      if (sp > 0) {
        const s = st.img.width * (1.6 - 0.6 * sp);
        ctx.globalAlpha = fade * sp;
        ctx.translate(it.x, st.y);
        ctx.rotate(-0.06);
        ctx.drawImage(st.img, -s / 2, -s / 2, s, s);
      }
      ctx.restore();
    }
  }

  // Brush sweep: the wet edge runs top to bottom with a ragged, slanted front.
  _reveal(img, p, cell) {
    const m = this.mask, g = this.mctx;
    if (m.width !== img.width) { m.width = img.width; m.height = img.height; }
    cell.seed ??= Math.random() * 10;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, m.width, m.height);
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.beginPath();
    g.moveTo(0, 0);
    const w = m.width, h = m.height, front = p * h * 1.35;
    for (let x = 0; x <= w; x += 4) {
      const y = front - (x / w) * h * 0.35 + Math.sin(x * 0.09 + cell.seed) * h * 0.04;
      g.lineTo(x, y);
    }
    g.lineTo(w, 0);
    g.closePath();
    g.fill();
    return m;
  }
}
