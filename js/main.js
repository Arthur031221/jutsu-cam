import { FilesetResolver, HandLandmarker, ImageSegmenter, FaceDetector } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs';
import { SEALS, SEAL_ORDER, JUTSU } from './config.js';
import { analyze, RULES, ALL } from './recognizer.js';
import { SealSequencer } from './sequencer.js';
import { EffectEngine, DURATION } from './effects.js';
import { Sfx } from './audio.js';
import { Calligraphy, BRUSH_FONT } from './calligraphy.js';
import { POSES, relaxedFrom, lerpPose, drawPose, poseBounds } from './handmodel.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
const SEG_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const TOL_KEY = 'jutsu-cam/tolerance/v1';
const SEEN_KEY = 'jutsu-cam/seen-tutorial';
const HOLD_MS = 350;
const BG = '#121b30';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

const seq = new SealSequencer({ jutsu: JUTSU });
const fx = new EffectEngine();
const sfx = new Sfx();
const ink = new Calligraphy();
ink.onStroke = () => sfx.brush();

let handLandmarker = null;
let segmenter = null;
let faceDetector = null;
let mouth = null;
let frameNo = 0;
let segTs = 0;
const nextSegTs = (now) => (segTs = Math.max(segTs + 1, Math.round(now)));
let running = false;
let lastVideoTime = -1;
let lastFrame = performance.now();
let screenHands = [];
let tab = 'cast';
let fpsAcc = { n: 0, t: 0 };
let W = 1280, H = 720;

const tol = loadTol();
const learn = { seal: SEAL_ORDER[0], practice: null, holdSince: 0, needRelease: false, done: new Set() };

const personCanvas = document.createElement('canvas');
const pctx = personCanvas.getContext('2d');
const maskCanvas = document.createElement('canvas');
const mctx = maskCanvas.getContext('2d');
let personReady = false;

// ---------------- persistence ----------------
function loadTol() {
  try { return JSON.parse(localStorage.getItem(TOL_KEY)) ?? {}; } catch { return {}; }
}
function saveTol() {
  try { localStorage.setItem(TOL_KEY, JSON.stringify(tol)); } catch { /* storage full or disabled */ }
}

// ---------------- demo drawings ----------------
const bounds = {};
for (const s of SEAL_ORDER) bounds[s] = poseBounds([POSES[s], relaxedFrom(POSES[s])]);
const PERIOD = 3.6;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function demoPose(seal, t) {
  const target = POSES[seal], rest = relaxedFrom(target);
  const u = t % PERIOD;
  let k;
  if (u < 0.5) k = 0;
  else if (u < 1.5) k = ease(u - 0.5);
  else if (u < 3.0) k = 1;
  else k = 1 - ease((u - 3.0) / 0.6);
  return lerpPose(rest, target, k);
}

function paintDemo(cv, seal, t) {
  const c = cv.getContext('2d');
  c.fillStyle = BG;
  c.fillRect(0, 0, cv.width, cv.height);
  const pose = t === null ? POSES[seal] : demoPose(seal, t);
  drawPose(c, pose, { x: 0, y: 0, w: cv.width, h: cv.height }, t === null ? undefined : bounds[seal]);
}

function thumb(seal, w = 128, h = 96) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  paintDemo(cv, seal, null);
  return cv;
}

// ---------------- status ----------------
function setStatus(text, cls = '') {
  const el = $('status');
  el.textContent = text;
  el.className = `status ${cls}`;
}

// ---------------- jutsu tab ----------------
function renderJutsuList() {
  const list = $('jutsuList');
  list.innerHTML = '';
  for (const j of JUTSU) {
    const li = document.createElement('li');
    li.className = 'jutsu';
    li.id = `card-${j.id}`;
    li.style.setProperty('--c', j.color);
    li.innerHTML = `
      <div class="jutsu-el" aria-hidden="true">${j.name[0]}</div>
      <div class="jutsu-name">${j.name}</div>
      <div class="jutsu-desc">${j.desc}</div>
      <div>
        <div class="seq"></div>
        <div class="jutsu-actions">
          <button class="btn" data-practice="${j.id}">跟著練習</button>
          <button class="btn btn-quiet" data-try="${j.id}">直接看特效</button>
        </div>
      </div>`;
    const seqEl = li.querySelector('.seq');
    j.seals.forEach((s, i) => {
      if (i) seqEl.insertAdjacentHTML('beforeend', '<i class="seq-line"></i>');
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.title = SEALS[s].name;
      tile.append(thumb(s));
      tile.insertAdjacentHTML('beforeend', `<span>${SEALS[s].kanji}</span>`);
      seqEl.append(tile);
    });
    list.append(li);
  }
}

function updateJutsuProgress() {
  const prog = seq.progress();
  for (const j of JUTSU) {
    $(`card-${j.id}`)?.querySelectorAll('.tile').forEach((el, i) => el.classList.toggle('lit', i < prog[j.id]));
  }
}

function renderSeqChips() {
  $('seqChips').innerHTML = seq.buffer.map((s) => `<div class="chip">${SEALS[s].kanji}</div>`).join('');
}

// ---------------- learn tab ----------------
function renderPicker() {
  const el = $('sealPicker');
  el.innerHTML = '';
  for (const s of SEAL_ORDER) {
    const b = document.createElement('button');
    b.className = `pick${learn.done.has(s) ? ' done' : ''}`;
    b.dataset.pick = s;
    b.setAttribute('aria-selected', String(s === learn.seal));
    b.setAttribute('aria-label', SEALS[s].name);
    b.append(thumb(s, 120, 90));
    b.insertAdjacentHTML('beforeend', `<span>${SEALS[s].kanji}</span>`);
    el.append(b);
  }
}

function selectSeal(s) {
  learn.seal = s;
  learn.holdSince = 0;
  learn.needRelease = false;
  $('lessonKanji').textContent = SEALS[s].kanji;
  $('lessonName').textContent = SEALS[s].name;
  $('lessonHint').textContent = SEALS[s].hint;
  $('checkList').innerHTML = RULES[s].checks.map((c) => `<li>${c}</li>`).join('');
  $('tolRange').value = tol[s] ?? 1;
  $('targetKanji').textContent = SEALS[s].kanji;
  $('lessonState').textContent = running ? '照著示範比出手印。' : '開啟鏡頭後，照著示範比出手印。';
  $('lessonState').className = 'lesson-state';
  renderPicker();
  renderPractice();
}

function renderPractice() {
  const p = learn.practice;
  $('practice').classList.toggle('hidden', !p);
  if (p) $('practiceText').textContent = `練習 ${p.jutsu.name}　第 ${p.i + 1} / ${p.jutsu.seals.length} 印`;
  $('targetStep').textContent = p ? `${p.jutsu.name}　${p.i + 1} / ${p.jutsu.seals.length}` : SEALS[learn.seal].name;
}

function startPractice(j) {
  learn.practice = { jutsu: j, i: 0 };
  switchTab('learn');
  selectSeal(j.seals[0]);
}

function stopPractice() {
  learn.practice = null;
  renderPractice();
}

function learnStep(a, now) {
  const s = a.seals[learn.seal];
  const items = $('checkList').children;
  for (let i = 0; i < items.length; i++) {
    const v = s.values[i];
    items[i].className = a.hands === 0 ? '' : v >= 0.5 ? 'ok' : 'miss';
  }
  $('lessonMeter').style.width = `${Math.round(s.score * 100)}%`;
  $('lessonMeter').parentElement.classList.toggle('pass', s.pass);
  const pct = $('targetPct');
  pct.textContent = `${Math.round(s.score * 100)}%`;
  pct.classList.toggle('pass', s.pass);

  if (learn.needRelease) {
    if (!s.pass) learn.needRelease = false;
    return;
  }

  const state = $('lessonState');
  if (s.pass) {
    learn.holdSince ||= now;
    state.textContent = '很好，保持住。';
    state.className = 'lesson-state pass';
    if (now - learn.holdSince > HOLD_MS) learnSuccess();
  } else {
    learn.holdSince = 0;
    state.className = 'lesson-state';
    if (a.hands < 2) state.textContent = a.hands ? '只看到一隻手，把兩隻手都放進畫面。' : '把雙手放進畫面。';
    else {
      const miss = RULES[learn.seal].checks.find((_, i) => s.values[i] < 0.5);
      state.textContent = miss ? `還差一點：${miss}` : '再穩一點。';
    }
  }
}

function learnSuccess() {
  const s = learn.seal;
  learn.done.add(s);
  learn.needRelease = true;
  learn.holdSince = 0;
  sfx.seal();
  showPop(SEALS[s].kanji);
  localStorage.setItem(SEEN_KEY, '1');

  const p = learn.practice;
  if (p) {
    p.i++;
    if (p.i >= p.jutsu.seals.length) {
      const j = p.jutsu;
      stopPractice();
      renderPicker();
      $('lessonState').textContent = `成功施放${j.name}。到「忍術」頁不靠提示再試一次。`;
      cast(j);
    } else {
      selectSeal(p.jutsu.seals[p.i]);
      learn.needRelease = true;
    }
    return;
  }
  renderPicker();
  $('lessonState').textContent = `${SEALS[s].name}完成。`;
  $('lessonState').className = 'lesson-state pass';
}

function showPop(text) {
  const el = $('pop');
  el.textContent = text;
  el.classList.remove('hidden');
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(showPop.t);
  showPop.t = setTimeout(() => el.classList.add('hidden'), 800);
}

// ---------------- HUD ----------------
function updateNow(a, now) {
  const k = $('nowKanji');
  let label, score;
  if (a.best) {
    k.textContent = SEALS[a.best].kanji;
    k.classList.add('on');
    label = SEALS[a.best].name;
    score = a.seals[a.best].score;
  } else {
    k.classList.remove('on');
    if (a.closest) {
      k.textContent = SEALS[a.closest].kanji;
      score = a.seals[a.closest].score;
      label = `最接近 ${SEALS[a.closest].name}`;
    } else {
      k.textContent = '・';
      score = 0;
      label = '沒有偵測到手';
    }
  }
  $('nowName').textContent = label;
  $('nowBar').style.width = `${Math.round(score * 100)}%`;

  const left = seq.buffer.length ? Math.max(0, 1 - (now - seq.lastCommitTime) / seq.timeoutMs) : 0;
  $('seqTimer').style.width = `${left * 100}%`;
}

// ---------------- models ----------------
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
  setStatus('載入手部模型');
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
  // face detector finds the mouth for the fireball
  FaceDetector.createFromOptions(vision, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
  }).then((f) => { faceDetector = f; }).catch((e) => console.warn('face detector failed to load', e));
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
    $('startMsg').textContent = '鏡頭沒有開啟。請在網址列旁允許使用攝影機，並確認沒有其他程式正在使用鏡頭。';
    setStatus('鏡頭沒有開啟', 'err');
    return;
  }
  try { await initModels(); }
  catch (e) {
    console.error(e);
    btn.disabled = false;
    $('startMsg').textContent = '模型下載失敗。確認網路連線後重新整理頁面。';
    setStatus('模型下載失敗', 'err');
    return;
  }
  W = canvas.width = video.videoWidth;
  H = canvas.height = video.videoHeight;
  personCanvas.width = W; personCanvas.height = H;
  $('intro').classList.add('hidden');
  running = true;
  setStatus('鏡頭運作中', 'ok');
  selectSeal(learn.seal);
  if (!localStorage.getItem(SEEN_KEY)) switchTab('learn');
  updateTargetHud();
}

// ---------------- main loop ----------------
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const t = now / 1000;

  if (!running) {
    const i = Math.floor(t / PERIOD) % SEAL_ORDER.length;
    paintDemo($('introCanvas'), SEAL_ORDER[i], t);
    const k = SEALS[SEAL_ORDER[i]].kanji;
    if ($('introKanji').textContent !== k) $('introKanji').textContent = k;
  }
  if (tab === 'learn') paintDemo($('lessonCanvas'), learn.seal, t);
  if (!running) return;
  if (tab === 'learn') paintDemo($('targetCanvas'), learn.seal, t);

  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    onHands(handLandmarker.detectForVideo(video, now), now);
    frameNo++;
    if (faceDetector && (fx.has('fire') || frameNo % 5 === 0)) updateMouth(faceDetector.detectForVideo(video, now));
    if (segmenter && fx.clone.alpha > 0) segmenter.segmentForVideo(video, nextSegTs(now), onMask);
    else personReady = false;
  }

  const env = { W, H, hands: screenHands, mouth, onPoof: () => sfx.poof(), onRasengan };
  fx.update(dt, env);
  rasenganSound();
  ink.update(dt);
  render(env);

  fpsAcc.n++; fpsAcc.t += dt;
  if (fpsAcc.t > 0.5) { $('fps').textContent = `${Math.round(fpsAcc.n / fpsAcc.t)} fps`; fpsAcc = { n: 0, t: 0 }; }
}

function onHands(res, now) {
  const hands = res.landmarks ?? [];
  screenHands = hands.map((h) => h.map((p) => ({ x: (1 - p.x) * W, y: p.y * H })));
  const a = analyze(res, W / H, tol);
  if (tab === 'learn') learnStep(a, now);
  else handleSeqResult(seq.update(a.best, now));
  updateNow(a, now);
}

function handleSeqResult(r) {
  if (r.timedOut) { renderSeqChips(); updateJutsuProgress(); }
  if (r.committed) { sfx.seal(); renderSeqChips(); updateJutsuProgress(); }
  if (r.jutsu) cast(r.jutsu);
}

function cast(j) {
  // keep rubbing the same Rasengan instead of restarting it when the pose flickers
  if (j.id === 'rasengan' && fx.has('rasengan')) return;
  fx.trigger(j, { W, H, hands: screenHands, mouth });
  if (j.id === 'clone') sfx.poof();
  else if (j.id !== 'rasengan') sfx[j.id]?.(DURATION[j.id]);
  writeName(j);
  seq.reset();
  renderSeqChips();
  updateJutsuProgress();
  const card = $(`card-${j.id}`);
  if (card) { card.classList.add('casting'); setTimeout(() => card.classList.remove('casting'), 2000); }
}

let rasenganAudio = null;
function rasenganSound() {
  const r = fx.rasengan();
  if (r?.state === 'hold') {
    rasenganAudio ??= sfx.rasenganLoop();
    rasenganAudio.set(r.level);
  } else if (rasenganAudio) {
    rasenganAudio.stop(r?.state === 'thrown');
    rasenganAudio = null;
  }
}

function onRasengan(event) {
  if (event === 'throw') sfx.whoosh();
  if (event === 'boom') sfx.boom();
}

function updateMouth(res) {
  const k = res.detections?.[0]?.keypoints;
  // keypoint 3 is the mouth centre
  mouth = k?.[3] ? { x: (1 - k[3].x) * W, y: k[3].y * H } : null;
}

// Candidate columns for the jutsu name, as fractions of the (mirrored) width.
const COLUMNS = [0.09, 0.2, 0.8, 0.91];

function personCoverage() {
  if (!segmenter) return null;
  let cover = null;
  segmenter.segmentForVideo(video, nextSegTs(performance.now()), (r) => {
    const m = r.confidenceMasks?.[0];
    if (!m) return;
    const data = m.getAsFloat32Array(), mw = m.width, mh = m.height;
    cover = COLUMNS.map((cx) => {
      const x0 = Math.floor((1 - cx - 0.06) * mw), x1 = Math.ceil((1 - cx + 0.06) * mw);
      let sum = 0, n = 0;
      for (let y = Math.floor(mh * 0.08); y < mh * 0.85; y += 4) {
        for (let x = Math.max(0, x0); x < Math.min(mw, x1); x += 4) { sum += data[y * mw + x]; n++; }
      }
      return n ? sum / n : 1;
    });
  });
  return cover;
}

function writeName(j) {
  const cover = personCoverage();
  const busy = handsCenter() ?? mouth;
  const score = COLUMNS.map((cx, i) => {
    let s = cover ? cover[i] : 0;
    if (busy) s += Math.max(0, 0.35 - Math.abs(cx * W - busy.x) / W) * 2;
    if (!cover && busy) s -= Math.abs(cx * W - busy.x) / W;
    return s;
  });
  const i = score.indexOf(Math.min(...score));
  const dur = DURATION[j.id] ?? 4;
  ink.show(j.name, { x: COLUMNS[i] * W, top: H * 0.08, bottom: H * 0.8, maxSize: W * 0.12, hold: Math.max(2.5, dur - 1.5) });
}

function handsCenter() {
  if (!screenHands.length) return null;
  let x = 0, y = 0;
  for (const h of screenHands) { x += h[9].x; y += h[9].y; }
  return { x: x / screenHands.length, y: y / screenHands.length };
}

function onMask(result) {
  const mask = result.confidenceMasks?.[0];
  if (!mask) return;
  const mw = mask.width, mh = mask.height;
  if (maskCanvas.width !== mw || maskCanvas.height !== mh) { maskCanvas.width = mw; maskCanvas.height = mh; }
  const data = mask.getAsFloat32Array();
  const img = mctx.createImageData(mw, mh);
  for (let i = 0; i < data.length; i++) img.data[i * 4 + 3] = Math.min(1, Math.max(0, (data[i] - 0.35) / 0.3)) * 255;
  mctx.putImageData(img, 0, 0);
  pctx.globalCompositeOperation = 'source-over';
  pctx.clearRect(0, 0, W, H);
  pctx.drawImage(video, 0, 0, W, H);
  pctx.globalCompositeOperation = 'destination-in';
  pctx.drawImage(maskCanvas, 0, 0, W, H);
  pctx.globalCompositeOperation = 'source-over';
  personReady = true;
}

const copyCanvas = document.createElement('canvas');
function copyLayer(env) {
  if (copyCanvas.width !== W || copyCanvas.height !== H) { copyCanvas.width = W; copyCanvas.height = H; }
  const c = copyCanvas.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, W, H);
  fx.drawCopies(c, env);
  return copyCanvas;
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
    // far clones first; each clone also repeats whatever jutsu is active
    const copies = fx.mirrored ? copyLayer(env) : null;
    for (const s of [...fx.clone.slots].sort((a, b) => a.s - b.s)) {
      const dw = W * s.s, dh = H * s.s;
      const alpha = fx.clone.alpha * (s.s < 0.9 ? 0.85 : 1);
      ctx.globalAlpha = alpha;
      ctx.filter = s.s < 0.9 ? 'brightness(0.8) saturate(0.9)' : 'none';
      ctx.drawImage(personCanvas, W / 2 - dw / 2 + s.dx * W, H - dh, dw, dh);
      ctx.filter = 'none';
      if (copies) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, off.x, off.y);
        // the same placement as the clone image, expressed in screen (unmirrored) coordinates
        ctx.globalAlpha = alpha;
        ctx.drawImage(copies, W / 2 - (W * s.s) / 2 - s.dx * W, H * (1 - s.s), W * s.s, H * s.s);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(personCanvas, 0, 0, W, H); // real person stays in front
  }
  ctx.restore();

  if (!fx.busy) drawSkeleton();
  fx.draw(ctx, env);
  ink.draw(ctx);
}

function drawSkeleton() {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(228,220,200,0.75)';
  ctx.fillStyle = '#e3b23c';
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

// ---------------- tabs and events ----------------
function updateTargetHud() {
  $('hudTarget').classList.toggle('hidden', !(running && tab === 'learn'));
}

function switchTab(name) {
  tab = name;
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  document.querySelectorAll('.tab-body').forEach((b) => b.classList.toggle('hidden', b.id !== `tab-${name}`));
  if (name !== 'learn' && learn.practice) stopPractice();
  seq.reset();
  renderSeqChips();
  updateJutsuProgress();
  updateTargetHud();
}

document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
$('startBtn').addEventListener('click', start);
$('practiceStop').addEventListener('click', stopPractice);

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.pick) { if (learn.practice) stopPractice(); selectSeal(b.dataset.pick); }
  if (b.dataset.practice) startPractice(JUTSU.find((j) => j.id === b.dataset.practice));
  if (b.dataset.try) {
    sfx.unlock();
    if (running) cast(JUTSU.find((j) => j.id === b.dataset.try));
    else setStatus('先開啟鏡頭才能看特效', 'err');
  }
});

$('tolRange').addEventListener('input', (e) => {
  tol[learn.seal] = parseFloat(e.target.value);
  saveTol();
});
$('tolAll').value = tol[ALL] ?? 1;
$('tolAll').addEventListener('input', (e) => {
  tol[ALL] = parseFloat(e.target.value);
  saveTol();
});
$('tolAllReset').addEventListener('click', () => {
  delete tol[ALL];
  $('tolAll').value = 1;
  saveTol();
});
$('tolReset').addEventListener('click', () => {
  delete tol[learn.seal];
  $('tolRange').value = 1;
  saveTol();
});

// keyboard simulation, for testing without hands
document.addEventListener('keydown', (e) => {
  if (!running || e.target.tagName === 'INPUT') return;
  if (tab === 'learn') {
    if (e.key === ' ') { e.preventDefault(); learnSuccess(); }
    return;
  }
  if (e.key === 'Escape') { seq.reset(); renderSeqChips(); updateJutsuProgress(); return; }
  const i = e.key === '0' ? 9 : parseInt(e.key, 10) - 1;
  if (i >= 0 && i < SEAL_ORDER.length) handleSeqResult(seq.inject(SEAL_ORDER[i], performance.now()));
});

$('keyHint').innerHTML = SEAL_ORDER.map((s, i) => `<kbd>${(i + 1) % 10}</kbd>${SEALS[s].kanji}`).join(' ');
document.fonts?.load(`100px ${BRUSH_FONT}`);
renderJutsuList();
selectSeal(learn.seal);
requestAnimationFrame(loop);
