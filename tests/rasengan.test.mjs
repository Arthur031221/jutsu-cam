import { test } from 'node:test';
import assert from 'node:assert/strict';

// Minimal canvas stub so the effect engine can run under Node.
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
const { EffectEngine } = await import('../js/effects.js');

const W = 1280, H = 720, DT = 1 / 30;
const hand = (x, y) => Array.from({ length: 21 }, (_, i) => (i === 0 ? { x, y: y + 40 } : i === 9 ? { x, y: y - 40 } : { x, y }));
const JUTSU = { id: 'rasengan', name: '螺旋丸' };

function start() {
  const fx = new EffectEngine();
  const events = [];
  const env = (hands) => ({ W, H, hands, onRasengan: (e) => events.push(e) });
  fx.trigger(JUTSU, env([hand(640, 300), hand(640, 500)]));
  return { fx, events, env };
}

test('the sphere sits on the lower palm and follows it', () => {
  const { fx, env } = start();
  for (let i = 0; i < 30; i++) fx.update(DT, env([hand(640, 300), hand(700, 520)]));
  const e = fx.effects[0];
  assert.ok(Math.abs(e.pos.x - 700) < 5, `x ${e.pos.x}`);
  assert.ok(e.pos.y < 520, 'sits above the palm');
});

test('rubbing with the upper hand makes it grow; resting lets it shrink', () => {
  const { fx, env } = start();
  for (let i = 0; i < 30; i++) fx.update(DT, env([hand(640, 300), hand(640, 500)]));
  const still = fx.effects[0].r;
  for (let i = 0; i < 90; i++) {
    const a = i * 0.5;
    fx.update(DT, env([hand(640 + Math.cos(a) * 60, 330 + Math.sin(a) * 30), hand(640, 500)]));
  }
  const rubbed = fx.effects[0].r;
  assert.ok(rubbed > still * 1.5, `${still} -> ${rubbed}`);
  for (let i = 0; i < 300; i++) fx.update(DT, env([hand(640, 300), hand(640, 500)]));
  assert.ok(fx.effects[0].r < rubbed, 'shrinks when idle');
});

test('a fast swing throws it, and it explodes', () => {
  const { fx, events, env } = start();
  for (let i = 0; i < 40; i++) fx.update(DT, env([hand(640, 300), hand(640, 500)]));
  assert.equal(fx.rasengan().state, 'hold');
  for (let i = 1; i <= 3; i++) fx.update(DT, env([hand(640, 300), hand(640 + i * 60, 500 - i * 20)]));
  assert.equal(fx.rasengan().state, 'thrown');
  assert.deepEqual(events, ['throw']);
  for (let i = 0; i < 30; i++) fx.update(DT, env([]));
  assert.ok(events.includes('boom'));
  for (let i = 0; i < 60; i++) fx.update(DT, env([]));
  assert.equal(fx.rasengan(), null, 'effect ends after the blast');
});

test('slow movement does not throw', () => {
  const { fx, env } = start();
  for (let i = 0; i < 120; i++) fx.update(DT, env([hand(640, 300), hand(600 + i, 500)]));
  assert.equal(fx.rasengan().state, 'hold');
});

test('losing the hands for a while fades it out', () => {
  const { fx, env } = start();
  for (let i = 0; i < 40; i++) fx.update(DT, env([hand(640, 300), hand(640, 500)]));
  for (let i = 0; i < 90; i++) fx.update(DT, env([]));
  assert.equal(fx.rasengan(), null);
});

test('without any hands it plays as a demo: grows, then is thrown', () => {
  const fx = new EffectEngine();
  const events = [];
  const env = { W, H, hands: [], onRasengan: (e) => events.push(e) };
  fx.trigger(JUTSU, env);
  for (let i = 0; i < 60; i++) fx.update(DT, env);
  assert.equal(fx.rasengan().state, 'hold');
  for (let i = 0; i < 60; i++) fx.update(DT, env);
  assert.ok(events.includes('throw') && events.includes('boom'), events.join());
});

test('shadow clones stay out while a Rasengan is held and are mirrored onto it', () => {
  const fx = new EffectEngine();
  const env = { W, H, hands: [hand(640, 300), hand(640, 500)], onRasengan() {} };
  fx.trigger({ id: 'clone' }, env);
  fx.trigger(JUTSU, env);
  assert.ok(fx.mirrored);
  for (let i = 0; i < 30 * 15; i++) fx.update(DT, env); // well past the clone's own duration
  assert.ok(fx.has('clone') && fx.has('rasengan'));
  assert.ok(fx.clone.alpha > 0.99);
  // once the Rasengan is gone the clones leave on their own
  for (let i = 0; i < 30 * 4; i++) fx.update(DT, { ...env, hands: [] });
  assert.equal(fx.has('rasengan'), false);
  assert.equal(fx.has('clone'), false);
});
