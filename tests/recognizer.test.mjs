import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POSES, toResult, relaxedFrom, mirror } from '../js/handmodel.js';
import { analyze, RULES } from '../js/recognizer.js';
import { JUTSU } from '../js/config.js';

const SEALS = Object.keys(POSES);

test('every seal used by a jutsu has a rule and a demo pose', () => {
  for (const s of new Set(JUTSU.flatMap((j) => j.seals))) {
    assert.ok(RULES[s], `rule for ${s}`);
    assert.ok(POSES[s], `pose for ${s}`);
  }
});

test('each demo pose is recognized as its own seal only', () => {
  for (const id of SEALS) {
    const a = analyze(toResult(POSES[id]));
    assert.equal(a.best, id);
    for (const other of SEALS) if (other !== id) assert.equal(a.seals[other].pass, false, `${id} also passes ${other}`);
  }
});

test('recognition holds across position, size, tilt and landmark noise', () => {
  const variants = [
    { cx: 0.3, cy: 0.6 }, { cx: 0.7, cy: 0.4 },
    { size: 0.13 }, { size: 0.3 },
    { rotate: -10 }, { rotate: 10 },
    { aspect: 4 / 3 },
  ];
  for (const id of SEALS) {
    for (const v of variants) assert.equal(analyze(toResult(POSES[id], v), v.aspect).best, id, `${id} ${JSON.stringify(v)}`);
    let hits = 0;
    for (let i = 0; i < 50; i++) if (analyze(toResult(POSES[id], { noise: 0.004 })).best === id) hits++;
    assert.ok(hits >= 45, `${id} with noise: ${hits}/50`);
  }
});

test('mirrored poses (hands swapped) still work', () => {
  for (const id of ['u', 'saru', 'juji']) assert.equal(analyze(toResult(POSES[id].map(mirror))).best, id, id);
});

test('relaxed hands, one relaxed hand or no hands give no seal', () => {
  for (const id of SEALS) assert.equal(analyze(toResult(relaxedFrom(POSES[id]))).best, null, id);
  assert.equal(analyze(toResult([relaxedFrom(POSES.tora)[0]])).best, null);
  assert.equal(analyze({ landmarks: [] }).best, null);
  assert.equal(analyze(undefined).best, null);
});

test('clasped seals still work when only one hand is detected', () => {
  assert.equal(analyze(toResult([POSES.tora[1]])).best, 'tora');
  assert.equal(analyze(toResult([POSES.mi[1]])).best, 'mi');
});

test('the global tolerance scales every seal', () => {
  const pose = POSES.uma.map((p) => ({ ...p, x: p.x * 1.5 }));
  assert.equal(analyze(toResult(pose), 16 / 9, { _all: 0.7 }).seals.uma.pass, false);
  assert.equal(analyze(toResult(pose), 16 / 9, { _all: 1.6 }).seals.uma.pass, true);
});

test('check values line up with check labels', () => {
  const a = analyze(toResult(POSES.uma));
  for (const id of SEALS) assert.equal(a.seals[id].values.length, RULES[id].checks.length, id);
});

test('tolerance narrows and widens the match', () => {
  // fingertips apart: fails when strict, passes when loose
  const pose = POSES.uma.map((p) => ({ ...p, x: p.x * 1.5 }));
  assert.equal(analyze(toResult(pose), 16 / 9, { uma: 0.7 }).seals.uma.pass, false);
  assert.equal(analyze(toResult(pose), 16 / 9, { uma: 1.6 }).seals.uma.pass, true);
});
