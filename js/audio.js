// Procedural WebAudio sounds; no audio assets.

export class Sfx {
  constructor() { this.ctx = null; this.enabled = true; }

  unlock() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  _noise(seconds) {
    const c = this.ctx;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    return src;
  }

  _env(gainNode, t0, attack, hold, release, peak = 1) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(peak, t0 + attack);
    g.setValueAtTime(peak, t0 + attack + hold);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
  }

  _ok() { return this.enabled && this.ctx; }

  seal() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(1320, t + 0.06);
    this._env(g, t, 0.005, 0.03, 0.12, 0.25);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + 0.2);
  }

  fire() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    // charge
    const n1 = this._noise(0.8), f1 = c.createBiquadFilter(), g1 = c.createGain();
    f1.type = 'bandpass'; f1.Q.value = 1.2;
    f1.frequency.setValueAtTime(200, t); f1.frequency.exponentialRampToValueAtTime(1500, t + 0.7);
    this._env(g1, t, 0.4, 0.2, 0.2, 0.5);
    n1.connect(f1).connect(g1).connect(c.destination); n1.start(t);
    // blast
    const t2 = t + 0.7;
    const n2 = this._noise(2.6), f2 = c.createBiquadFilter(), g2 = c.createGain();
    f2.type = 'lowpass';
    f2.frequency.setValueAtTime(3000, t2); f2.frequency.exponentialRampToValueAtTime(250, t2 + 2.4);
    this._env(g2, t2, 0.02, 0.3, 2.2, 1.0);
    n2.connect(f2).connect(g2).connect(c.destination); n2.start(t2);
    const o = c.createOscillator(), go = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(90, t2); o.frequency.exponentialRampToValueAtTime(35, t2 + 1);
    this._env(go, t2, 0.01, 0.1, 1.0, 0.8);
    o.connect(go).connect(c.destination); o.start(t2); o.stop(t2 + 1.3);
  }

  lightning(duration = 6) {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    // continuous hiss plus random crackles
    const n = this._noise(duration), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'highpass'; f.frequency.value = 2500;
    this._env(g, t, 0.05, duration - 0.6, 0.5, 0.35);
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 23; lg.gain.value = 0.25;
    lfo.connect(lg).connect(g.gain);
    n.connect(f).connect(g).connect(c.destination);
    n.start(t); lfo.start(t); lfo.stop(t + duration);
    for (let i = 0; i < 14; i++) {
      const tt = t + Math.random() * (duration - 0.3);
      const b = this._noise(0.12), bf = c.createBiquadFilter(), bg = c.createGain();
      bf.type = 'bandpass'; bf.frequency.value = 1500 + Math.random() * 3000;
      this._env(bg, tt, 0.002, 0.02, 0.09, 0.6);
      b.connect(bf).connect(bg).connect(c.destination); b.start(tt);
    }
  }

  water() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(4.5), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(300, t);
    f.frequency.linearRampToValueAtTime(1400, t + 1.2);
    f.frequency.linearRampToValueAtTime(400, t + 4.2);
    this._env(g, t, 0.6, 2.4, 1.4, 0.8);
    n.connect(f).connect(g).connect(c.destination); n.start(t);
  }

  poof() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.6), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.5);
    this._env(g, t, 0.01, 0.05, 0.45, 0.9);
    n.connect(f).connect(g).connect(c.destination); n.start(t);
  }
}
