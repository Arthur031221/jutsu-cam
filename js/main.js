import { FilesetResolver, HandLandmarker, ImageSegmenter } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs';
import { SEALS, JUTSU, TRAIN_SEALS, MIN_SAMPLES, REST } from './config.js';
import { extractFeatures } from './features.js';
import { SealClassifier } from './classifier.js';
import { SealSequencer } from './sequencer.js';
import { EffectEngine } from './effects.js';
import { Sfx } from './audio.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SEG_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const STORE_KEY = 'jutsu-cam/samples/v1';
const MIN_CONF = 0.6;

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

const clf = new SealClassifier();
const seq = new SealSequencer({ jutsu: JUTSU });
const fx = new EffectEngine();
const sfx = new Sfx();

let handLandmarker = null;
let segmenter = null;
let running = false;
let lastVideoTime = -1;
let lastFrame = performance.now();
let screenHands = [];
let rec = null;
let fpsAcc = { n: 0, t: 0 };
let W = 1280, H = 720;

const personCanvas = document.createElement('canvas');
const pctx = personCanvas.getContext('2d');
const maskCanvas = document.createElement('canvas');
const mctx = maskCanvas.getContext('2d');
let personReady = false;

// storage
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(clf.toJSON())); }
  catch (e) { setStatus('儲存失敗：瀏覽器空間不足', 'err'); }
}
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) clf.load(JSON.parse(raw));
  } catch (e) { console.warn('failed to load samples', e); }
}

// ui
function setStatus(text, cls = '') {
  const el = $('status');
  el.textContent = text;
  el.className = `status ${cls}`;
}

function missingSeals(j) { return j.seals.filter((s) => clf.count(s) < MIN_SAMPLES); }

function renderJutsuList() {
  const prog = seq.progress();
  $('jutsuList').innerHTML = JUTSU.map((j) => {
    const miss = missingSeals(j);
    const seals = j.seals.map((s, i) => `${i ? '<span class="arrow">▶</span>' : ''}<span class="s ${i < prog[j.id] ? 'done' : ''}">${SEALS[s].kanji}</span>`).join('');
    const state = miss.length
      ? `<span class="need">需先訓練：${[...new Set(miss)].map((s) => SEALS[s].kanji).join('、')}</span>`
      : '<span class="ready">● 可施放</span>';
    return `<div class="jutsu" id="card-${j.id}" style="--c:${j.color}">
      <div class="jutsu-head"><span class="jutsu-name">${j.name}</span></div>
      <div class="jutsu-desc">${j.desc}</div>
      <div class="jutsu-seals">${seals}</div>
      <div class="jutsu-foot">${state}<button class="btn sm" data-try="${j.id}">試放特效</button></div>
    </div>`;
  }).join('');
}

function updateJutsuProgress() {
  const prog = seq.progress();
  for (const j of JUTSU) {
    const card = $(`card-${j.id}`);
    if (!card) continue;
    card.querySelectorAll('.s').forEach((el, i) => el.classList.toggle('done', i < prog[j.id]));
  }
}

function renderSealList() {
  $('sealList').innerHTML = TRAIN_SEALS.map((id) => {
    const s = SEALS[id], n = clf.count(id), ok = n >= MIN_SAMPLES;
    return `<div class="seal-row">
      <div class="k ${ok ? 'ok' : ''}">${s.kanji}</div>
      <div>
        <div class="t">${s.name}</div>
        <div class="h">${s.hint}</div>
        <div class="act">
          <span class="count ${ok ? 'ok' : ''}">${n} / ${MIN_SAMPLES}</span>
          <button class="btn sm" data-rec="${id}" ${running ? '' : 'disabled'}>錄製</button>
          <button class="btn sm danger" data-clear="${id}" ${n ? '' : 'disabled'}>清除</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderAll() { renderJutsuList(); renderSealList(); }

function renderSeqChips() {
  $('seqChips').innerHTML = seq.buffer.map((s) => `<div class="chip lit">${SEALS[s].kanji}</div>`).join('');
}

function updateHud(pred, now) {
  const el = $('sealKanji');
  if (rec) return;
  if (pred.label && pred.label !== REST && pred.confidence >= MIN_CONF) {
    el.textContent = SEALS[pred.label].kanji;
    el.classList.add('on');
    $('sealName').textContent = `${SEALS[pred.label].name}　${Math.round(pred.confidence * 100)}%`;
    $('sealConf').style.width = `${pred.confidence * 100}%`;
  } else {
    el.textContent = '—';
    el.classList.remove('on');
    $('sealName').textContent = screenHands.length ? (clf.total ? '未辨識出手印' : '尚未訓練') : '沒有偵測到手';
    $('sealConf').style.width = '0%';
  }
  const left = seq.buffer.length ? Math.max(0, 1 - (now - seq.lastCommitTime) / seq.timeoutMs) : 0;
  $('seqTimer').style.width = `${left * 100}%`;
  if (seq.buffer.length && left === 0) renderSeqChips();
}

// models
async function createHandLandmarker(vision, delegate) {
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: HAND_MODEL, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

async function initModels() {
  setStatus('載入手部模型中…');
  const vision = await FilesetResolver.forVisionTasks(WASM);
  try { handLandmarker = await createHandLandmarker(vision, 'GPU'); }
  catch (e) { console.warn('GPU delegate failed, falling back to CPU', e); handLandmarker = await createHandLandmarker(vision, 'CPU'); }
  // segmenter is only needed for the clone jutsu, load it in the background
  ImageSegmenter.createFromOptions(vision, {
    baseOptions: { modelAssetPath: SEG_MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  }).then((s) => { segmenter = s; }).catch((e) => console.warn('segmenter failed to load', e));
}

async function start() {
  const btn = $('startBtn');
  btn.disabled = true;
  sfx.unlock();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
    video.srcObject = stream;
    await video.play();
  } catch (e) {
    btn.disabled = false;
    $('startMsg').textContent = '無法開啟鏡頭：請確認瀏覽器已允許使用攝影機，且沒有其他程式占用。';
    setStatus('鏡頭開啟失敗', 'err');
    return;
  }
  try { await initModels(); }
  catch (e) {
    console.error(e);
    btn.disabled = false;
    $('startMsg').textContent = '模型載入失敗，請檢查網路後重新整理頁面。';
    setStatus('模型載入失敗', 'err');
    return;
  }
  W = canvas.width = video.videoWidth;
  H = canvas.height = video.videoHeight;
  personCanvas.width = W; personCanvas.height = H;
  $('startOverlay').classList.add('hidden');
  running = true;
  setStatus(clf.total ? '鏡頭運作中' : '鏡頭運作中・請先訓練手印', 'ok');
  renderSealList();
  if (!clf.total) switchTab('train');
  requestAnimationFrame(loop);
}

// main loop
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const res = handLandmarker.detectForVideo(video, now);
    onHands(res, now);
    if (segmenter && fx.clone.alpha > 0) {
      segmenter.segmentForVideo(video, now, onMask);
    } else personReady = false;
  }

  const env = { W, H, hands: screenHands, onPoof: () => sfx.poof() };
  fx.update(dt, env);
  render(env);

  fpsAcc.n++; fpsAcc.t += dt;
  if (fpsAcc.t > 0.5) { $('fps').textContent = `${Math.round(fpsAcc.n / fpsAcc.t)} fps`; fpsAcc = { n: 0, t: 0 }; }
}

function onHands(res, now) {
  const hands = res.landmarks ?? [];
  screenHands = hands.map((h) => h.map((p) => ({ x: (1 - p.x) * W, y: p.y * H })));
  const feat = extractFeatures(hands, W / H);

  if (rec) {
    if (rec.phase === 'record' && feat) { clf.add(rec.seal, feat); rec.got++; }
    return;
  }

  const pred = clf.predict(feat);
  const label = pred.confidence >= MIN_CONF ? pred.label : null;
  const r = seq.update(label, now);
  handleSeqResult(r);
  updateHud(pred, now);
}

function handleSeqResult(r) {
  if (r.timedOut) { renderSeqChips(); updateJutsuProgress(); }
  if (r.committed) { sfx.seal(); renderSeqChips(); updateJutsuProgress(); }
  if (r.jutsu) cast(r.jutsu);
}

function cast(j) {
  fx.trigger(j, { W, H, hands: screenHands });
  sfx[j.id]?.();
  if (j.id === 'clone') sfx.poof();
  renderSeqChips();
  updateJutsuProgress();
  const card = $(`card-${j.id}`);
  if (card) { card.classList.add('casting'); setTimeout(() => card.classList.remove('casting'), 1500); }
  setTimeout(() => { if (!seq.buffer.length) $('seqChips').innerHTML = ''; }, 300);
}

function onMask(result) {
  const mask = result.confidenceMasks?.[0];
  if (!mask) return;
  const mw = mask.width, mh = mask.height;
  if (maskCanvas.width !== mw || maskCanvas.height !== mh) { maskCanvas.width = mw; maskCanvas.height = mh; }
  const data = mask.getAsFloat32Array();
  const img = mctx.createImageData(mw, mh);
  for (let i = 0; i < data.length; i++) {
    const a = Math.min(1, Math.max(0, (data[i] - 0.35) / 0.3)); // soften edges
    img.data[i * 4 + 3] = a * 255;
  }
  mctx.putImageData(img, 0, 0);
  pctx.globalCompositeOperation = 'source-over';
  pctx.clearRect(0, 0, W, H);
  pctx.drawImage(video, 0, 0, W, H);
  pctx.globalCompositeOperation = 'destination-in';
  pctx.drawImage(maskCanvas, 0, 0, W, H);
  pctx.globalCompositeOperation = 'source-over';
  personReady = true;
}

function render(env) {
  const off = fx.shakeOffset();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.translate(off.x, off.y);

  // mirrored view
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, W, H);
  if (fx.clone.alpha > 0 && personReady) {
    const slots = [...fx.clone.slots].sort((a, b) => a.s - b.s);
    for (const s of slots) {
      const dw = W * s.s, dh = H * s.s;
      ctx.globalAlpha = fx.clone.alpha * (s.s < 0.9 ? 0.85 : 1);
      ctx.filter = s.s < 0.9 ? 'brightness(0.8) saturate(0.9)' : 'none';
      ctx.drawImage(personCanvas, W / 2 - dw / 2 + s.dx * W, H - dh, dw, dh);
    }
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.drawImage(personCanvas, 0, 0, W, H); // real person stays in front
  }
  ctx.restore();

  if ($('showSkel').checked && !fx.busy) drawSkeleton();
  fx.draw(ctx, env);
}

function drawSkeleton() {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(239,230,210,0.7)';
  ctx.fillStyle = '#d2452c';
  for (const h of screenHands) {
    ctx.beginPath();
    for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
      ctx.moveTo(h[start].x, h[start].y);
      ctx.lineTo(h[end].x, h[end].y);
    }
    ctx.stroke();
    for (const p of h) { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

// recording
function recordSeal(seal) {
  if (!running || rec) return;
  const COUNT = 3, DURATION = 2500;
  rec = { seal, phase: 'count', got: 0 };
  $('recOverlay').classList.remove('hidden');
  $('recKanji').textContent = SEALS[seal].kanji;
  $('recBar').style.width = '0%';
  let n = COUNT;
  const tick = () => {
    if (n > 0) {
      $('recText').textContent = `請結「${SEALS[seal].name}」… ${n}`;
      n--;
      setTimeout(tick, 1000);
      return;
    }
    rec.phase = 'record';
    sfx.seal();
    const t0 = performance.now();
    const prog = () => {
      const p = (performance.now() - t0) / DURATION;
      $('recBar').style.width = `${Math.min(1, p) * 100}%`;
      $('recText').textContent = `錄製中… ${rec.got} 筆（手可以小幅移動）`;
      if (p < 1) requestAnimationFrame(prog);
      else finish();
    };
    requestAnimationFrame(prog);
  };
  const finish = () => {
    const got = rec.got;
    rec = null;
    $('recOverlay').classList.add('hidden');
    save();
    renderAll();
    setStatus(got ? `已錄製 ${SEALS[seal].name} ${got} 筆` : '沒有偵測到手，請把手放在畫面中再試一次', got ? 'ok' : 'err');
  };
  tick();
}

// events
function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.tab-body').forEach((b) => b.classList.toggle('hidden', b.id !== `tab-${name}`));
}

document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
$('startBtn').addEventListener('click', start);

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.rec) recordSeal(t.dataset.rec);
  if (t.dataset.clear) {
    if (confirm(`確定清除「${SEALS[t.dataset.clear].name}」的所有樣本？`)) { clf.clear(t.dataset.clear); save(); renderAll(); }
  }
  if (t.dataset.try) {
    sfx.unlock();
    const j = JUTSU.find((x) => x.id === t.dataset.try);
    if (running) cast(j);
    else setStatus('請先開啟鏡頭', 'err');
  }
});

$('clearAllBtn').addEventListener('click', () => {
  if (confirm('確定清除所有手印樣本？')) { clf.clear(); save(); renderAll(); }
});

$('exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(clf.toJSON())], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'jutsu-samples.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    clf.load(JSON.parse(await file.text()));
    save();
    renderAll();
    setStatus(`已匯入 ${clf.total} 筆樣本`, 'ok');
  } catch (err) {
    setStatus(`匯入失敗：${err.message}`, 'err');
  }
  e.target.value = '';
});

$('strict').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  clf.thresholdScale = 1 / v;
  $('strictVal').textContent = v.toFixed(1);
});
$('sound').addEventListener('change', (e) => { sfx.enabled = e.target.checked; });

// keyboard simulation
const KEY_SEALS = TRAIN_SEALS.filter((s) => s !== REST);
document.addEventListener('keydown', (e) => {
  if (!running || rec || e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') { seq.reset(); renderSeqChips(); updateJutsuProgress(); return; }
  const i = parseInt(e.key, 10) - 1;
  if (i >= 0 && i < KEY_SEALS.length) {
    const r = seq.inject(KEY_SEALS[i], performance.now());
    handleSeqResult(r);
  }
});

$('minSamples').textContent = MIN_SAMPLES;
$('keyHint').innerHTML = KEY_SEALS.map((s, i) => `<kbd>${i + 1}</kbd>${SEALS[s].kanji}`).join(' ');
load();
renderAll();
