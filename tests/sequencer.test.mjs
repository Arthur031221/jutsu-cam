import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SealSequencer } from '../js/sequencer.js';
import { JUTSU, REST } from '../js/config.js';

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
