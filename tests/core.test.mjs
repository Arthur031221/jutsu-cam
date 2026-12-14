import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFeatures, FEATURE_DIM } from '../js/features.js';
import { SealClassifier } from '../js/classifier.js';
import { SealSequencer } from '../js/sequencer.js';
import { JUTSU, REST } from '../js/config.js';

// synthetic hand: 21 points, `shape` spreads the fingers
function fakeHand(cx, cy, size, shape, jitter = 0) {
  const pts = [{ x: cx, y: cy, z: 0 }];
  for (let f = 0; f < 5; f++) {
    const ang = -Math.PI / 2 + (f - 2) * 0.3 + shape * (f % 2 ? 1 : -1);
    for (let j = 1; j <= 4; j++) {
      const r = size * (0.25 * j);
      pts.push({ x: cx + Math.cos(ang) * r + (Math.random() - 0.5) * jitter, y: cy + Math.sin(ang) * r + (Math.random() - 0.5) * jitter, z: 0 });
    }
  }
  return pts;
}

test('features are translation and scale invariant', () => {
  const a = extractFeatures([fakeHand(0.3, 0.6, 0.1, 0.2), fakeHand(0.5, 0.6, 0.1, -0.1)]);
  const b = extractFeatures([fakeHand(0.5, 0.4, 0.2, 0.2), fakeHand(0.9, 0.4, 0.2, -0.1)]); // shifted and 2x larger
  assert.equal(a.length, FEATURE_DIM);
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-4, `index ${i}`);
});

test('hand order does not change features', () => {
  const h1 = fakeHand(0.3, 0.6, 0.1, 0.2), h2 = fakeHand(0.5, 0.6, 0.1, -0.1);
  assert.deepEqual(extractFeatures([h1, h2]), extractFeatures([h2, h1]));
});

test('no hands -> null', () => {
  assert.equal(extractFeatures([]), null);
  assert.equal(extractFeatures(undefined), null);
});

test('knn separates seals and rejects unseen poses', () => {
  const clf = new SealClassifier();
  const shapes = { tora: 0, mi: 0.5, uma: 1.0 };
  for (const [label, sh] of Object.entries(shapes))
    for (let i = 0; i < 40; i++) clf.add(label, extractFeatures([fakeHand(0.3, 0.5, 0.1, sh, 0.004), fakeHand(0.5, 0.5, 0.1, -sh, 0.004)]));

  for (const [label, sh] of Object.entries(shapes)) {
    const p = clf.predict(extractFeatures([fakeHand(0.4, 0.4, 0.15, sh, 0.004), fakeHand(0.7, 0.4, 0.15, -sh, 0.004)]));
    assert.equal(p.label, label);
    assert.ok(p.confidence > 0.8);
  }
  const unknown = clf.predict(extractFeatures([fakeHand(0.5, 0.5, 0.1, 2.5)]));
  assert.equal(unknown.label, null);
});

test('samples round-trip through json', () => {
  const clf = new SealClassifier();
  clf.add('tora', extractFeatures([fakeHand(0.3, 0.5, 0.1, 0)]));
  const clf2 = new SealClassifier();
  clf2.load(JSON.parse(JSON.stringify(clf.toJSON())));
  assert.equal(clf2.count('tora'), 1);
  assert.throws(() => clf2.load({ dim: 3, data: {} }));
});

// sequencer
const feed = (seq, label, frames, t0, dt = 33) => {
  const out = [];
  for (let i = 0; i < frames; i++) out.push(seq.update(label, t0 + i * dt));
  return { out, t: t0 + frames * dt };
};

test('correct sequence fires the jutsu', () => {
  const seq = new SealSequencer({ jutsu: JUTSU });
  let t = 0, fired = null;
  for (const s of ['mi', 'uma', 'tora']) {
    const r = feed(seq, s, 10, t);
    t = r.t;
    fired = r.out.find((x) => x.jutsu)?.jutsu ?? fired;
  }
  assert.equal(fired?.id, 'fire');
  assert.equal(seq.buffer.length, 0);
});

test('short flickers are not committed', () => {
  const seq = new SealSequencer({ jutsu: JUTSU, stableFrames: 6 });
  const r = feed(seq, 'mi', 3, 0);
  assert.ok(r.out.every((x) => !x.committed));
});

test('held seal counts once until released', () => {
  const seq = new SealSequencer({ jutsu: JUTSU });
  let r = feed(seq, 'tora', 60, 0);
  assert.equal(r.out.filter((x) => x.committed).length, 1);
  r = feed(seq, REST, 10, r.t);
  r = feed(seq, 'tora', 10, r.t);
  assert.equal(seq.buffer.length, 2);
});

test('buffer resets after timeout', () => {
  const seq = new SealSequencer({ jutsu: JUTSU, timeoutMs: 1000 });
  let r = feed(seq, 'mi', 10, 0);
  r = feed(seq, null, 1, r.t + 2000);
  assert.ok(r.out[0].timedOut);
  assert.equal(seq.buffer.length, 0);
});

test('wrong order does not fire', () => {
  const seq = new SealSequencer({ jutsu: JUTSU });
  let t = 0, fired = false;
  for (const s of ['tora', 'uma', 'mi']) {
    const r = feed(seq, s, 10, t);
    t = r.t;
    if (r.out.some((x) => x.jutsu && x.jutsu.id === 'fire')) fired = true;
  }
  assert.equal(fired, false);
});

test('progress reports matched prefix', () => {
  const seq = new SealSequencer({ jutsu: JUTSU });
  seq.inject('mi', 0);
  seq.inject('uma', 100);
  const p = seq.progress();
  assert.equal(p.fire, 2);
  assert.equal(p.water, 0);
});

test('no sequence is the tail of another', () => {
  for (const a of JUTSU) for (const b of JUTSU) {
    if (a === b || a.seals.length >= b.seals.length) continue;
    const tail = b.seals.slice(-a.seals.length).join();
    assert.notEqual(tail, a.seals.join(), `${a.id} is a tail of ${b.id}`);
  }
});

test('cooldown after a jutsu', () => {
  const seq = new SealSequencer({ jutsu: JUTSU, cooldownMs: 1000 });
  seq.inject('inu', 0);
  const r = seq.inject('tora', 100);
  assert.equal(r.jutsu?.id, 'clone');
  const r2 = seq.inject('inu', 200);
  assert.equal(r2.committed, null);
});
