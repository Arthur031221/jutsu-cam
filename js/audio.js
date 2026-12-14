// Procedural WebAudio sounds modelled on the anime's cues; no audio assets.

export class Sfx {
  constructor() { this.ctx = null; this.enabled = true; }

  unlock() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.out = this.ctx.createDynamicsCompressor();
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  _ok() { return this.enabled && this.ctx; }

  _noise(seconds) {
    const c = this.ctx;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    return src;
  }

  _env(param, t0, attack, hold, release, peak = 1) {
    param.setValueAtTime(0.0001, t0);
    param.exponentialRampToValueAtTime(peak, t0 + attack);
    param.setValueAtTime(peak, t0 + attack + hold);
    param.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
  }

  _filter(type, freq, q = 1) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  _gain() { return this.ctx.createGain(); }

  /** Hand seal: a quick cloth swish with a hard click, like the anime's seal cut. */
  seal() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.15), f = this._filter('bandpass', 2500, 1.4), g = this._gain();
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + 0.07);
    this._env(g.gain, t, 0.004, 0.025, 0.08, 0.7);
    n.connect(f).connect(g).connect(this.out);
    n.start(t);
    const o = c.createOscillator(), og = this._gain();
    o.type = 'square';
    o.frequency.setValueAtTime(2400, t + 0.02);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.05);
    this._env(og.gain, t + 0.02, 0.002, 0.008, 0.04, 0.18);
    o.connect(this._filter('highpass', 600)).connect(og).connect(this.out);
    o.start(t + 0.02);
    o.stop(t + 0.1);
  }

  /** Brush stroke for each calligraphy character. */
  brush() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.25), f = this._filter('bandpass', 1400, 0.8), g = this._gain();
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.2);
    this._env(g.gain, t, 0.02, 0.05, 0.15, 0.35);
    n.connect(f).connect(g).connect(this.out);
    n.start(t);
  }

  /** Inhale, then a long roaring blast of fire with crackles. */
  fire() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const n1 = this._noise(0.4), f1 = this._filter('bandpass', 500, 1.5), g1 = this._gain();
    f1.frequency.setValueAtTime(400, t);
    f1.frequency.exponentialRampToValueAtTime(1800, t + 0.33);
    this._env(g1.gain, t, 0.25, 0.05, 0.08, 0.35);
    n1.connect(f1).connect(g1).connect(this.out);
    n1.start(t);

    const t2 = t + 0.35;
    const n2 = this._noise(4), f2 = this._filter('lowpass', 2600, 0.7), g2 = this._gain();
    f2.frequency.setValueAtTime(3200, t2);
    f2.frequency.exponentialRampToValueAtTime(380, t2 + 3.6);
    this._env(g2.gain, t2, 0.05, 1.6, 2.0, 1.0);
    n2.connect(f2).connect(g2).connect(this.out);
    n2.start(t2);

    const o = c.createOscillator(), go = this._gain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(75, t2);
    o.frequency.exponentialRampToValueAtTime(38, t2 + 2.5);
    this._env(go.gain, t2, 0.03, 0.8, 1.8, 0.35);
    o.connect(this._filter('lowpass', 200)).connect(go).connect(this.out);
    o.start(t2);
    o.stop(t2 + 3);

    for (let i = 0; i < 26; i++) {
      const tt = t2 + 0.2 + Math.random() * 2.6;
      const b = this._noise(0.05), bg = this._gain();
      this._env(bg.gain, tt, 0.001, 0.005, 0.03, 0.25 + Math.random() * 0.3);
      b.connect(this._filter('highpass', 2500)).connect(bg).connect(this.out);
      b.start(tt);
    }
  }

  /** A chorus of fast, shrill chirps over an electric buzz: the "thousand birds". */
  chidori(duration = 8) {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime, end = t + duration;
    const master = this._gain();
    this._env(master.gain, t, 0.3, duration - 0.9, 0.6, 0.9);
    master.connect(this.out);

    for (let v = 0; v < 3; v++) {
      const o = c.createOscillator(), g = this._gain(), bp = this._filter('bandpass', 3200, 3);
      o.type = 'square';
      g.gain.setValueAtTime(0, t);
      for (let tt = t; tt < end; tt += 0.025 + Math.random() * 0.03) {
        o.frequency.setValueAtTime(2200 + Math.random() * 2300, tt);
        g.gain.setValueAtTime(Math.random() < 0.75 ? 0.05 + Math.random() * 0.07 : 0, tt);
      }
      o.connect(bp).connect(g).connect(master);
      o.start(t);
      o.stop(end);
    }

    const buzz = c.createOscillator(), bz = this._gain(), lfo = c.createOscillator(), lg = this._gain();
    buzz.type = 'sawtooth';
    buzz.frequency.value = 110;
    bz.gain.value = 0.12;
    lfo.frequency.value = 31;
    lg.gain.value = 0.08;
    lfo.connect(lg).connect(bz.gain);
    buzz.connect(this._filter('bandpass', 1100, 1.5)).connect(bz).connect(master);
    buzz.start(t); lfo.start(t); buzz.stop(end); lfo.stop(end);

    const hiss = this._noise(duration), hg = this._gain();
    hg.gain.value = 0.12;
    hiss.connect(this._filter('highpass', 4500)).connect(hg).connect(master);
    hiss.start(t);

    for (let i = 0; i < 22; i++) {
      const tt = t + Math.random() * (duration - 0.5);
      const b = this._noise(0.1), bg = this._gain();
      this._env(bg.gain, tt, 0.001, 0.01, 0.08, 0.5);
      b.connect(this._filter('bandpass', 1500 + Math.random() * 3500, 1)).connect(bg).connect(master);
      b.start(tt);
    }
  }

  /** Smoke burst: a soft thump with a dull whoosh. */
  poof() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.6), f = this._filter('lowpass', 1500, 0.8), g = this._gain();
    f.frequency.setValueAtTime(1600, t);
    f.frequency.exponentialRampToValueAtTime(180, t + 0.5);
    this._env(g.gain, t, 0.006, 0.04, 0.45, 0.9);
    n.connect(f).connect(g).connect(this.out);
    n.start(t);
    const o = c.createOscillator(), og = this._gain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.25);
    this._env(og.gain, t, 0.004, 0.03, 0.22, 0.9);
    o.connect(og).connect(this.out);
    o.start(t);
    o.stop(t + 0.35);
  }

  /**
   * Continuous high-speed whirr. `set(level)` (0..1) raises pitch and volume as the
   * sphere grows; `stop()` fades it out.
   */
  rasenganLoop() {
    if (!this._ok()) return { set() {}, stop() {} };
    const c = this.ctx, t = c.currentTime;
    const master = this._gain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.6, t + 0.5);
    master.connect(this.out);

    const lfo = c.createOscillator(), lg = this._gain();
    lfo.frequency.value = 18;
    lg.gain.value = 0.25;
    lfo.connect(lg);

    const saw = c.createOscillator(), sg = this._gain();
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(110, t);
    saw.frequency.exponentialRampToValueAtTime(170, t + 0.8);
    sg.gain.value = 0.3;
    lg.connect(sg.gain);
    saw.connect(this._filter('lowpass', 1400, 2)).connect(sg).connect(master);

    const n = this._noise(4), ng = this._gain(), nf = this._filter('bandpass', 900, 2);
    n.loop = true;
    ng.gain.value = 0.5;
    lg.connect(ng.gain);
    n.connect(nf).connect(ng).connect(master);

    const whine = c.createOscillator(), wg = this._gain(), vib = c.createOscillator(), vg = this._gain();
    whine.frequency.value = 800;
    vib.frequency.value = 9;
    vg.gain.value = 25;
    vib.connect(vg).connect(whine.frequency);
    wg.gain.value = 0.05;
    whine.connect(wg).connect(master);

    for (const o of [lfo, saw, whine, vib, n]) o.start(t);
    let stopped = false;
    return {
      set(level) {
        if (stopped) return;
        const now = c.currentTime, k = Math.max(0, Math.min(1, level));
        saw.frequency.setTargetAtTime(170 + 260 * k, now, 0.1);
        nf.frequency.setTargetAtTime(900 + 2600 * k, now, 0.1);
        lfo.frequency.setTargetAtTime(18 + 26 * k, now, 0.1);
        whine.frequency.setTargetAtTime(800 + 900 * k, now, 0.1);
        master.gain.setTargetAtTime(0.6 + 0.4 * k, now, 0.1);
      },
      stop(fast = false) {
        if (stopped) return;
        stopped = true;
        const now = c.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(0.0001, now, fast ? 0.03 : 0.15);
        for (const o of [lfo, saw, whine, vib, n]) o.stop(now + 1);
      },
    };
  }

  /** Throw: a fast falling whoosh. */
  whoosh() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.6), f = this._filter('bandpass', 3000, 2), g = this._gain();
    f.frequency.setValueAtTime(4000, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.5);
    this._env(g.gain, t, 0.02, 0.15, 0.35, 0.8);
    n.connect(f).connect(g).connect(this.out);
    n.start(t);
  }

  /** Impact: deep boom with a long rumbling tail. */
  boom() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), og = this._gain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.8);
    this._env(og.gain, t, 0.005, 0.1, 0.9, 1);
    o.connect(og).connect(this.out);
    o.start(t);
    o.stop(t + 1.2);
    const n = this._noise(2), f = this._filter('lowpass', 3000, 0.7), g = this._gain();
    f.frequency.setValueAtTime(4000, t);
    f.frequency.exponentialRampToValueAtTime(150, t + 1.8);
    this._env(g.gain, t, 0.005, 0.1, 1.7, 1);
    n.connect(f).connect(g).connect(this.out);
    n.start(t);
  }
}
