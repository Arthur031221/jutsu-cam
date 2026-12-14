import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SealSequencer } from '../js/sequencer.js';
import { JUTSU, REST, SEALS } from '../js/config.js';

const FIXTURE = [
  { id: 'long', seals: ['a', 'b', 'c', 'd', 'e', 'f'], lenient: 1 },
  { id: 'short', seals: ['x', 'y', 'c'] },
  { id: 'one', seals: ['z'] },
];

const feed = (seq, label, frames, t0, dt = 33) => {
  const out = [];
  for (let i = 0; i < frames; i++) out.push(seq.update(label, t0 + i * dt));
  return { out, t: t0 + frames * dt };
};
const run = (seq, seals) => {
  let t = 0, fired = null;
  for (const s of seals) {
    const r = feed(seq, s, 10, t);
    t = r.t;
    fired = r.out.find((x) => x.jutsu)?.jutsu ?? fired;
  }
  return fired;
};

test('full sequence fires', () => {
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['x', 'y', 'c'])?.id, 'short');
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['a', 'b', 'c', 'd', 'e', 'f'])?.id, 'long');
});

test('single-seal jutsu fires on that seal', () => {
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['z'])?.id, 'one');
});

test('lenient sequence tolerates one missed seal but not two', () => {
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['a', 'b', 'd', 'e', 'f'])?.id, 'long');
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['b', 'c', 'd', 'e', 'f'])?.id, 'long');
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['a', 'b', 'e', 'f']), null);
});

test('strict sequence needs every seal', () => {
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['x', 'c']), null);
});

test('wrong order does not fire', () => {
  assert.equal(run(new SealSequencer({ jutsu: FIXTURE }), ['y', 'x', 'c']), null);
});

test('short flickers are not committed', () => {
  const seq = new SealSequencer({ jutsu: FIXTURE, stableFrames: 6 });
  assert.ok(feed(seq, 'a', 3, 0).out.every((x) => !x.committed));
});

test('held seal counts once until released', () => {
  const seq = new SealSequencer({ jutsu: FIXTURE });
  let r = feed(seq, 'a', 60, 0);
  assert.equal(r.out.filter((x) => x.committed).length, 1);
  r = feed(seq, REST, 10, r.t);
  feed(seq, 'a', 10, r.t);
  assert.equal(seq.buffer.length, 2);
});

test('buffer resets after timeout', () => {
  const seq = new SealSequencer({ jutsu: FIXTURE, timeoutMs: 1000 });
  const r = feed(seq, 'a', 10, 0);
  assert.ok(feed(seq, null, 1, r.t + 2000).out[0].timedOut);
  assert.equal(seq.buffer.length, 0);
});

test('progress counts the matched prefix', () => {
  const seq = new SealSequencer({ jutsu: FIXTURE });
  seq.inject('a', 0);
  seq.inject('b', 100);
  seq.inject('c', 200);
  assert.equal(seq.progress().long, 3);
  assert.equal(seq.progress().short, 0);
});

test('cooldown after a jutsu', () => {
  const seq = new SealSequencer({ jutsu: FIXTURE, cooldownMs: 1000 });
  assert.equal(seq.inject('z', 0).jutsu?.id, 'one');
  assert.equal(seq.inject('a', 200).committed, null);
});

test('config: every seal exists and no sequence is the tail of another', () => {
  for (const j of JUTSU) for (const s of j.seals) assert.ok(SEALS[s], `${j.id}: ${s}`);
  for (const a of JUTSU) for (const b of JUTSU) {
    if (a === b || a.seals.length >= b.seals.length) continue;
    assert.notEqual(b.seals.slice(-a.seals.length).join(), a.seals.join(), `${a.id} is a tail of ${b.id}`);
  }
});

test('config: real jutsu fire from their seals', () => {
  for (const j of JUTSU) assert.equal(run(new SealSequencer({ jutsu: JUTSU }), j.seals)?.id, j.id);
});
