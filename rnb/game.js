import { enableAudio, muted, muteKey, toggleMute, stopStretch, playSample, playCue } from './audio.js';
import { milestones, ringNames, ringIDs, ringUnlockLevel, railPosition, unlockLevel, elapsedText } from './progress.js';
import { chainScale, isOversized, ballColor, newBalls, skyBodies, finishIndex } from './chain.js';
import * as THREE from './vendor/three.module.min.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { ringPalettes as palettes, ballStretch, ballPortrait, discoAtlas, makeBall, makeRing, ringHeightScale, deepenRingColor, profile, ringBands, planetSurface } from './looks.js';
import { baseEntryTime, defaultDifficultyCurve, difficultyScale, discoDurationMs, createRun, input, advance, restOpening, contactOpening, swipe, spacing } from './motion.js';
import { moveClouds, paintSky, populateClouds } from './sky.js';
import { defaultSlope, parameterNames, savedPreset } from './settings.js';

const el = id => document.getElementById(id);
const arena = el('arena');
const discoLights = el('disco-lights');
const lightColors = ['#79dfff', '#936bff', '#ff6cc8', '#55ead9', '#ffba85'];
for (let i = 0; i < 3; i++) {
  const light = document.createElement('i');
  function moveLight() {
    light.style.left = Math.random() * 100 + '%';
    light.style.top = Math.random() * 100 + '%';
    light.style.color = lightColors[Math.floor(Math.random() * lightColors.length)];
  }
  moveLight();
  light.style.setProperty('--beat', (1.16 + .17 * i) + 's');
  light.style.animationDelay = (-.42 * i) + 's';
  light.addEventListener('animationiteration', moveLight);
  discoLights.append(light);
}

const number = value => Number(value.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 });
const key = 'ring-and-balls-v2-best-cm';
let best = 0;
try { best = Math.max(0, Number(localStorage.getItem(key)) || 0); } catch {}
const settingsKey = 'ring-and-balls-v2-settings';
const sliders = { slope:"", resistanceFill:'×', cadence: '/s', growth: '%', elastic: '%', tintStrength: '%', bore: '%', thick: '%', slip: '%', force: '×', size: ' cm', arc: '%', difficulty: '×', zoom: '%' };
el('slope').defaultValue = defaultSlope;
let saved;
try { saved = JSON.parse(localStorage.getItem(settingsKey)); } catch {}
if (Number.isFinite(saved?.intensitySpeed) && !Number.isFinite(saved.resistanceFill)) {
  saved.resistanceFill = saved.intensitySpeed * 1.5;
}
for (const [id, unit] of Object.entries(sliders)) {
  if (Number.isFinite(saved?.[id])) el(id).value = saved[id];
  el(id + 'Val').value = el(id).value + unit;
}
el('zoomVal').value = el('zoom').valueAsNumber < 0 ? 'Auto' : el('zoom').value + '%';
const difficultyCurve = el('difficulty-curve');
difficultyCurve.value = saved?.difficultyCurve ?? defaultDifficultyCurve;
if (!difficultyCurve.value) difficultyCurve.value = defaultDifficultyCurve;

const clouds = el('clouds');
let cloudPuffs = [];
let paintedMilestone = -1;

function newRun() {
  return Object.assign(createRun(el('size').valueAsNumber, el('bore').valueAsNumber / 100), {
    slope: el('slope').valueAsNumber,
    difficulty: el('difficulty').valueAsNumber,
    difficultyCurve: difficultyCurve.value,
  });
}
let run = newRun();
run.ball.setGrowthPercent(el('growth').valueAsNumber);
let slippery = el('slip').valueAsNumber / 100;
let forceScale = el('force').valueAsNumber;
let elasticity = el('elastic').valueAsNumber / 100;
let ringColorStrength = el('tintStrength').valueAsNumber / 100;
let thickness = el('thick').valueAsNumber / 100;
let practice = false;
let previousRecord = best;
let scoreFrom = 0, scoreTarget = 0, scoreStart = 0;
function displayedScore(now) {
  const t = Math.min(1, Math.max(0, (now - scoreStart) / 650));
  return scoreTarget - (scoreTarget - scoreFrom) * (1 - t) ** 3;
}
function paintScores(now) {
  const value = reducedMotion.matches ? scoreTarget : displayedScore(now);
  showDiameter('score', value);
  showDiameter('best', practice ? best : Math.max(previousRecord, value));
}
let pointer;
const collectionKey = 'ring-and-balls-v2-collection';
// Rewarded unlocks are stored by stable ring ID independently of progression.
const nativeBridge = window.webkit?.messageHandlers?.ringNative;
if (nativeBridge) document.getElementById('debug-remove-ads-label').hidden = false;
const nativeMessage = message => nativeBridge?.postMessage(message);
let collection = { level:0, selected:0, fresh:[], rewarded:[] };
try {
  const data = JSON.parse(localStorage.getItem(collectionKey));
  if (data && Number.isInteger(data.level) && data.level >= 0 && data.level < milestones.length) {
    collection.level = data.level;
    collection.rewarded = Array.isArray(data.rewarded) ? data.rewarded.filter(id => typeof id === 'string') : [];
    const selected = Math.min(ringNames.length - 1, Math.max(0, Math.trunc(Number(data.selected)) || 0));
    collection.selected = ringUnlocked(selected) ? selected : 0;
    collection.fresh = Array.isArray(data.fresh) ? data.fresh : [];
  }
} catch {}
function saveCollection() {
  try { localStorage.setItem(collectionKey, JSON.stringify(collection)); } catch {}
}
for (let level = 1; level < milestones.length; level++) {
  const cm = milestones[level];
  const dot = document.createElement('i');
  dot.className = 'milestone';
  dot.style.bottom = (95 * railPosition(cm)) + '%';
  const names = ringNames.filter((_, index) => ringUnlockLevel(index) === level);
  dot.title = (cm >= 1e5 ? cm/1e5 + ' km' : cm/100 + ' m') + ' · ' + names.join(', ');
  el('rail').append(dot);
}
let testHeld = false, nextTest = 0, endedAt = null, unlockUntil = 0;
let tagAngle = .13, tagVelocity = 0;
let theme = 0;
let previewRing = null;
const preview = el('preview-ring');
ringNames.forEach((name, index) => {
  const label = Number.isFinite(ringUnlockLevel(index)) ? name : name + ' (preview only)';
  preview.add(new Option(label, index));
});
preview.onchange = () => {
  previewRing = Number(preview.value);
  setTheme(previewRing);
  updatePicker();
};

let previousTime;
let viewRadius = 1;
let displayedOpening = null;
let tubeHeightScale = 1;
let breath = 0, breathSpeed = 0;
const replayDialog = el('replay-dialog');
let replayOpenedAt = 0, closingReplay = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let zoom = 0;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera();
const prototypes = new Map();
const pools = new Map();
const visible = new Map();
let ring;
let previousTheme = 0;
let morphStart = -Infinity;
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
catch { renderer = null; }
const flat = renderer ? null : document.createElement('canvas');
window.addEventListener('pointerdown', enableAudio, {capture:true});
window.addEventListener('keydown', enableAudio, {capture:true});
function updateMuteButton() {
  el('mute').setAttribute('aria-pressed', String(muted));
}
el('mute').onclick = () => { toggleMute(); updateMuteButton(); };
updateMuteButton();
let warningTint = 0;
const warningColor = new THREE.Color('#ff2038');
const flatSilver = new THREE.Color();
const flatColors = flat && palettes.map(design => design.ring.map(hex => new THREE.Color(hex)));
if (flat) {
  el('view').append(flat);
  setTheme(previewRing ?? collection.selected, true);
  updateHud();
  requestAnimationFrame(frame);
}
if (renderer) setup();
paintScores(performance.now());

function setup() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.transmissionResolutionScale = 0.5;
  el('view').append(renderer.domElement);
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  room.dispose();
  const sky = new THREE.HemisphereLight(0xfff6fb, 0xaf7897, 1.25);
  const light = new THREE.DirectionalLight(0xfff5ef, 2.3);
  light.position.set(-3, 5, 4);
  scene.add(sky, light);
  camera.position.set(0, 1.2, 12);
  camera.lookAt(0, 0, 0);
  ring = makeRing(palettes);
  scene.add(ring.mesh);
  const mirror = makeBall('disco');
  prototypes.set('disco', mirror);
  pools.set('disco', []);
  scene.add(mirror);
  renderer.compile(scene, camera);
  renderer.initTexture(mirror.material.map);
  scene.remove(mirror);
  setTheme(previewRing ?? collection.selected, true);
  updateHud();
  new ResizeObserver(() => renderer.setSize(arena.clientWidth, arena.clientHeight, false)).observe(arena);
  requestAnimationFrame(frame);
}
function setTheme(index, instant = false) {
  previousTheme = instant ? index : theme;
  morphStart = instant ? -Infinity : performance.now();
  theme = index;
  preview.value = String(index);

}
function showDiameter(id, cm) {
  const meters = cm > 100;
  const value = Math.round(cm >= 100000 ? cm / 100000 : meters ? cm / 100 : cm).toLocaleString('en-US');
  const unit = cm >= 100000 ? 'km' : meters ? 'm' : 'cm';
  if (el(id).textContent !== value) el(id).textContent = value;
  if (el(id + 'Unit').textContent !== unit) el(id + 'Unit').textContent = unit;
  return value + ' ' + unit;
}
const starField = el('space');
function populateStars() {
  let seed = 781;
  const random = () => ((seed = (1664525*seed + 1013904223) >>> 0) / 4294967296);
  for (let i=0;i<130;i++) {
    const x=random(), y=random();
    if (random() > .12 + 1.45 * Math.hypot(x-.5,y-.5)) continue;
    const star=document.createElement('i');
    star.style.cssText = 'left:'+x*100+'%;top:'+y*100+'%;--light:'+(.3+.6*random())+';--arrival:'+random()*.78;
    starField.append(star);
  }
}
populateStars();
function updateHud() {
  updateSky();
  el('body-name').textContent = '';
  if (scoreTarget !== run.score) {
    const now = performance.now();
    scoreFrom = displayedScore(now);
    scoreStart = now;
    scoreTarget = run.score;
  }
  el('units').textContent = number(Math.abs(run.lastImpulse)) + (run.lastImpulse > 0 ? ' ↓' : run.lastImpulse < 0 ? ' ↑' : '');
}
function updateSky() {
  const milestone = unlockLevel(run.score);
  if (milestone !== paintedMilestone) {
    paintSky(el('sky'), milestone, clouds);
    paintedMilestone = milestone;
  }
  arena.style.setProperty('--space-depth', THREE.MathUtils.smoothstep(run.index / finishIndex, .48, .80));
}
function ringUnlocked(index) {
  const level = ringUnlockLevel(index);
  return Number.isFinite(level) && (level <= collection.level || collection.rewarded.includes(ringIDs[index]));
}
function nextRingInDirection(direction) {
  for (let index = theme + direction; index >= 0 && index < ringNames.length; index += direction) {
    if (nativeBridge ? Number.isFinite(ringUnlockLevel(index)) : ringUnlocked(index)) return index;
  }
  return null;
}
function updatePicker() {
  const choosing = !run.started && !practice && run.phase !== 'over';
  el('prev-ring').hidden = nextRingInDirection(-1) === null;
  el('next-ring').hidden = nextRingInDirection(1) === null;
  el('picker').hidden = !choosing || (el('prev-ring').hidden && el('next-ring').hidden);
  el('unlock-ring').hidden = !nativeBridge || !choosing || !Number.isFinite(ringUnlockLevel(theme)) || ringUnlocked(theme);
  el('new-tag').hidden = !choosing || !ringUnlocked(theme) || !collection.fresh.includes(theme);
}
function selectRing(direction) {
  if (run.started || practice) return;
  const next = nextRingInDirection(direction);
  if (next === null) return;
  setTheme(next);
  if (ringUnlocked(next)) { collection.selected = next; saveCollection(); }
  tagVelocity += direction * 2;
  updatePicker();
}
el('unlock-ring').onclick = () => {
  if (Number.isFinite(ringUnlockLevel(theme))) nativeMessage({action:'rewardRing', id:ringIDs[theme]});
};
window.ringRewardGranted = id => {
  const index = ringIDs.indexOf(id);
  if (index < 0 || !Number.isFinite(ringUnlockLevel(index)) || ringUnlocked(index)) return;
  collection.rewarded.push(id);
  collection.selected = index;
  collection.fresh.push(index);
  saveCollection();
  setTheme(index);
  updatePicker();
};
el('debug-remove-ads').onchange = e => nativeMessage({action:'debugRemoveAds', enabled:e.target.checked});
el('debug-trigger-ads').onchange = e => nativeMessage({action:'debugTriggerAds', enabled:e.target.checked});
function refreshForecast() {
  if (!el('debug').open) return;
  const progress = run.index / finishIndex;
  const entryTime = fraction => baseEntryTime(fraction, run.slope, run.difficultyCurve) * difficultyScale(run.difficulty);
  const graphMax = baseEntryTime(1, Number(el('slope').max)) * difficultyScale(Number(el('difficulty').max));
  const graphY = fraction => 63 - 56 * entryTime(fraction) / graphMax;
  const points = Array.from({ length: 33 }, (_, i) => (8 + 204 * i / 32) + ' ' + graphY(i / 32));
  el('curve-line').setAttribute('d', 'M' + points.join(' L'));
  el('curve-point').setAttribute('cx', 8 + 204 * progress);
  el('curve-point').setAttribute('cy', graphY(progress));
  el('curve-graph').setAttribute('aria-label', difficultyCurve.selectedOptions[0].text + ' base resistance, from ' + entryTime(0).toFixed(2) + ' to ' + entryTime(1).toFixed(2));
  const hz = el('cadence').valueAsNumber;
  const trial = { ...run, phase:'playing', forecast:true };
  const start = performance.now();
  let count = 0, next = 0;
  for (let tick=0; tick<120*90; tick++) {
    const t = tick/90;
    if (t >= next) { input(trial, 1, start+t*1000); next += 1/hz; count++; }
    if (advance(trial,1/90,start+t*1000,thickness,slippery,forceScale,elasticity,el('resistanceFill').valueAsNumber)) {
      el('forecast').textContent = count + (count === 1 ? ' swipe in ' : ' swipes in ') + t.toFixed(1) + ' s at ' + hz + '/s';
      return;
    }
    if (trial.phase === 'over') break;
  }
  el('forecast').textContent = trial.phase === 'over' ? 'The resistance bar fills before this ball clears.' : 'This cadence does not clear the ball within two minutes.';
}
function draw(dt, railProgress) {
  const ascent = run.index + THREE.MathUtils.clamp((1 - (run.y - run.dip)) / 2, 0, 1);
  const width = arena.clientWidth;
  const height = Math.max(1, arena.clientHeight);
  const cloudOpacity = railProgress < .50 ? 0 :
    (.15 + .85 * THREE.MathUtils.smoothstep(railProgress, .50, .55)) *
    (1 - THREE.MathUtils.smoothstep(ascent / finishIndex, .62, .80));
  clouds.style.setProperty('--cloud-opacity', cloudOpacity);
  if (cloudOpacity) {
    if (!cloudPuffs.length) cloudPuffs = populateClouds(clouds);
    moveClouds(cloudPuffs, width, height, reducedMotion.matches ? 0 : ascent * 32);
  }
  const progress = Math.min(1, (performance.now() - morphStart) / 1000);
  const blend = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
  const lost = run.phase === 'over';
  const rewind = lost ? THREE.MathUtils.smootherstep(performance.now() - endedAt, 0, 1150) : 0;
  const cursor = run.index * (1 - rewind);
  const origin = Math.floor(cursor);
  const fraction = cursor - origin;
  const ratio = fraction ? run.ball(origin + 1).height / run.ball(origin).height : 1;
  const center = .86 + (run.y - .86) * (1 - rewind);
  const originY = center * (1 + fraction * (ratio - 1)) - fraction * spacing(1, ratio);
  const aspect = width / height;
  viewRadius += (chainScale(run.ball(origin)) - viewRadius) * (1 - Math.exp(-4 * dt));
  const manual = el('zoom').valueAsNumber;
  const targetZoom = manual < 0 ? Math.min(1, cursor / 35) : manual / 100;
  zoom += (targetZoom - zoom) * (1 - Math.exp(-5 * dt));
  const playHeight = Math.max(1.9 / aspect, Math.max(4.5, 2.9 / aspect) * (1.5 - .65 * zoom)) * viewRadius;
  const victoryEase = run.phase === 'won'
    ? (reducedMotion.matches ? 1 : THREE.MathUtils.smootherstep(performance.now() - endedAt, 0, 800))
    : 0;
  // Frame the whole planet inside the viewport with space below for the replay action.
  const halfHeight = THREE.MathUtils.lerp(playHeight, Math.max(1.82, 1.06 / aspect), victoryEase);
  const cameraCenter = victoryEase * (run.y * .995 - .12 * halfHeight);
  camera.top = cameraCenter + halfHeight;
  camera.bottom = cameraCenter - halfHeight;
  camera.right = halfHeight * aspect;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  const wanted = new Map();
  const limit = halfHeight * 1.08;
  const tubeScale = thickness * viewRadius;
  const seconds = performance.now() / 1000;
  const idle = !reducedMotion.matches && (run.phase === 'won' || (Math.abs(run.velocity) < .1 && performance.now() - run.lastPush > 650));
  const targetBreath = idle ? .027 * Math.sin(seconds * 2.2) : 0;
  const steps = Math.max(1, Math.ceil(dt * 120));
  for (let i = 0; i < steps; i++) {
    breathSpeed += ((targetBreath - breath) * 56 - breathSpeed * 5) * dt / steps;
    breath += breathSpeed * dt / steps;
  }
  const victoryIdle = run.phase === 'won';
  let opening = run.ringRadius + (victoryIdle ? 0 : breath * viewRadius);
  const bend = el('arc').valueAsNumber / 100;
  function offset(y) {
    const h = Math.max(0, y / viewRadius - 1.3);
    return bend * viewRadius * h * h / (2 + h);
  }
  function place(index, y, radius) {
    const ball = run.ball(index);
    const stretch = ballStretch(ball, y - run.dip, radius);
    const depth = radius / Math.sqrt(stretch);
    const width = depth * ball.width;
    const height = radius * stretch;
    wanted.set(index, { x: offset(y), y, radius, width, height, depth });
    opening = Math.max(opening, contactOpening(height, y - run.dip, tubeScale) * width / height);
  }
  place(origin, originY, 1);
  for (const direction of [-1, 1]) {
    let y = originY, radius = 1, index = origin;
    while (true) {
      index += direction;
      if (index < 0 || !run.ball(index)) break;
      const next = run.ball(index).height / run.ball(origin).height;
      const distance = spacing(radius, next);
      let low = 0, high = distance;
      const x = offset(y);
      // Solve the chord length so bending the chain preserves its gap.
      if (offset(y + direction * distance) !== x) {
        for (let i = 0; i < 16; i++) {
          const dy = (low + high) / 2;
          const dx = offset(y + direction * dy) - x;
          if (Math.hypot(dx, dy) < distance) low = dy;
          else high = dy;
        }
      }
      y += direction * high;
      if (Math.abs(y) - next > limit) break;
      place(index, y, next);
      radius = next;
    }
  }
  // Filter in camera units so a handoff cannot resize the filter history.
  // Expand immediately for contact, then ease the visible rim back onto its spring.
  const targetOpening = (opening + (victoryIdle ? (breath + .03) * viewRadius : 0)) / halfHeight;
  displayedOpening = Math.max(targetOpening, THREE.MathUtils.damp(
    displayedOpening ?? targetOpening, targetOpening, 32, dt
  ));
  opening = displayedOpening * halfHeight;
  const relaxedOpening = restOpening(origin, run.ringDiameter) * viewRadius;
  const targetHeight = ringHeightScale(opening, relaxedOpening, cursor / finishIndex);
  tubeHeightScale = THREE.MathUtils.damp(tubeHeightScale, targetHeight, 12, dt);
  updatePicker();
  if (!el('picker').hidden) {
    const px = arena.clientHeight / (2 * halfHeight);
    const width = 2 * (opening + .4 * tubeScale) * px + 100;
    el('picker').style.width = Math.min(arena.clientWidth - 8, width) + 'px';
    el('picker').style.top = arena.clientHeight / 2 - run.dip * px + 'px';
  }
  if (!el('new-tag').hidden) {
    const px = arena.clientHeight / (2 * halfHeight);
    const anchor = el('new-tag');
    tagVelocity += (-24*tagAngle - 3.8*tagVelocity + 1.1*Math.sin(seconds*2.2) + run.dipVelocity) * dt;
    tagAngle += tagVelocity*dt;
    anchor.style.left = arena.clientWidth/2 + (opening + .16*tubeScale)*px*.9 + 'px';
    anchor.style.top = arena.clientHeight/2 - (run.dip+.06*tubeScale)*px + 'px';
    anchor.style.transform = 'rotate('+tagAngle+'rad)';
  }
  const wave = breathSpeed * .13 * viewRadius + run.wave + Math.min(.035 * viewRadius, Math.abs(run.dipVelocity) * .045);
  const remainingBoost = run.phase === 'playing' ? Math.max(0, run.powerUntil - performance.now()) : 0;
  const heat = THREE.MathUtils.smoothstep(Math.min(remainingBoost, discoDurationMs - remainingBoost), 0, 900);

  arena.classList.toggle('powered', remainingBoost > 0);
  const showHint = run.phase === 'ready' || (run.phase === 'playing' && !pointer && performance.now() - run.lastPush >= 4500);
  arena.classList.toggle('intro', showHint && !replayDialog.open);

  if (flat) {
    const w = arena.clientWidth, h = arena.clientHeight;
    if (flat.width !== w || flat.height !== h) { flat.width = w; flat.height = h; }
    const ctx = flat.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    const scale = h / (2 * halfHeight);
    const paintRing = (from, to) => {
      if (lost) return;
      const color = new THREE.Color();
      const cy = h / 2 + (cameraCenter - run.dip) * scale;
      ctx.save();
      ctx.translate(0, cy);
      ctx.scale(1, tubeHeightScale);
      for (let i = 0; i < 128; i++) {
        const angle = from + (to - from) * i / 128;
        const next = angle + (to - from) / 128;
        const a = profile(palettes[previousTheme].style, angle, 0);
        const b = profile(palettes[theme].style, angle, 0);
        const tube = THREE.MathUtils.lerp(a, b, blend) * tubeScale * scale * .8;
        const radius = opening * scale + tube;
        const cx = w / 2;
        color.copy(flatColors[previousTheme][Math.floor(i / 32) % flatColors[previousTheme].length]);
        const target = flatColors[theme][Math.floor(i / 32) % flatColors[theme].length];
        deepenRingColor(color.lerp(target, blend), ringColorStrength);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + radius * Math.cos(angle), (radius * .1 * Math.sin(angle) - scale * wave * Math.sin(2 * angle - run.wavePhase)) / tubeHeightScale);
        ctx.lineTo(cx + radius * Math.cos(next), (radius * .1 * Math.sin(next) - scale * wave * Math.sin(2 * next - run.wavePhase)) / tubeHeightScale);
        ctx.lineWidth = Math.max(1, tube * 2);
        if (heat) color.lerp(flatSilver.setHSL(.575, .42, .82 + .15 * Math.cos(Math.floor(angle * 12) - seconds * 3)), heat);
        color.lerp(warningColor, warningTint);
        ctx.strokeStyle = '#' + color.getHexString();
        ctx.stroke();
        ctx.lineWidth = Math.max(1, tube * .4);
        ctx.strokeStyle = 'rgba(255,255,255,.66)';
        ctx.stroke();
      }
      ctx.restore();
    };
    paintRing(Math.PI, 2 * Math.PI);
    for (const [index, {x: offsetX, y, radius, width, height}] of wanted) {
      const x = w / 2 + offsetX * scale, cy = h / 2 + (cameraCenter - y * .995) * scale, r = radius * scale;
      const bands = ringBands[run.ball(index).kind] ?? [];
      function paintBands(front) {
        ctx.save();
        ctx.translate(x,cy); ctx.rotate(-.24); ctx.scale(r,r*.32);
        for (const [inner,outer,color,opacity] of bands) {
          ctx.beginPath(); ctx.arc(0,0,(inner+outer)/2,front ? 0 : Math.PI,front ? Math.PI : 2*Math.PI);
          ctx.strokeStyle=color; ctx.globalAlpha=opacity; ctx.lineWidth=outer-inner; ctx.stroke();
        }
        ctx.restore();
      }
      if (bands.length) paintBands(false);
      const shade = ctx.createRadialGradient(x-r*.32, cy-r*.4, 0, x, cy, r);
      shade.addColorStop(0, '#fff2ee');
      shade.addColorStop(.55, ballColor(run.ball(index).kind));
      shade.addColorStop(1, '#754460');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.ellipse(x, cy, width * scale, height * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      const kind = run.ball(index).kind;
      ctx.save();
      ctx.clip();
      ctx.translate(x, cy);
      ctx.scale(width * scale, height * scale);
      const planet = planetSurface(kind);
      if (run.ball(index).bonus) {
        const shift = seconds * .28 % 2;
        const atlas = discoAtlas();
        ctx.drawImage(atlas, -1+shift,-1,2,2);
        ctx.drawImage(atlas, -3+shift,-1,2,2);
        const gloss = ctx.createRadialGradient(-.35,-.4,.04,0,0,1);
        gloss.addColorStop(0,'#ffffffba'); gloss.addColorStop(.48,'#fff0'); gloss.addColorStop(1,'#163554aa');
        ctx.fillStyle = gloss; ctx.fillRect(-1,-1,2,2);
      } else if (planet?.naturalWidth) {
        ctx.globalAlpha = 1;
        ctx.drawImage(planet, -1, -1, 2, 2);
      } else if (newBalls[kind]) {
        ctx.drawImage(ballPortrait(kind), -1, -1, 2, 2);
      } else if (kind === 'gridiron') {
        ctx.fillStyle = '#fff0d4';
        for (const p of [-.73,.67]) ctx.fillRect(p,-1,.07,2);
        ctx.fillRect(-.33,-.19,.66,.04);
        for (let p=-.29;p<.32;p+=.12) ctx.fillRect(p,-.26,.035,.19);
      } else if (kind === 'tennis' || kind === 'marble') {
        ctx.strokeStyle = '#fff1d0'; ctx.lineWidth = .065;
        ctx.beginPath(); ctx.moveTo(-1,-.43); ctx.bezierCurveTo(-.1,.9,.1,-.9,1,.43); ctx.stroke();
      } else if (kind === 'soccer') {
        ctx.fillStyle = '#253e3c';
        for (const [px, py] of [[0,0],[-.8,-.55],[.8,-.55],[.56,.8],[-.56,.8]]) {
          ctx.beginPath();
          for(let j=0;j<5;j++){const a=j*Math.PI*2/5;ctx.lineTo(px+.29*Math.sin(a),py-.29*Math.cos(a));}
          ctx.fill();
        }
      }
      ctx.restore();
      if (bands.length) paintBands(true);
    }
    paintRing(0, Math.PI);
    return;
  }
  for (const [index, mesh] of visible) {
    if (wanted.has(index) && mesh.userData.kind === (run.ball(index).bonus ? 'disco' : run.ball(index).kind)) continue;
    scene.remove(mesh);
    pools.get(mesh.userData.kind).push(mesh);
    visible.delete(index);
  }
  for (const [index, { x, y, width, height, depth }] of wanted) {
    let mesh = visible.get(index);
    if (!mesh) {
      const kind = run.ball(index).bonus ? 'disco' : run.ball(index).kind;
      if (!prototypes.has(kind)) { prototypes.set(kind, makeBall(kind)); pools.set(kind, []); }
      mesh = pools.get(kind).pop() || prototypes.get(kind).clone();
      mesh.userData.kind = kind;
      if (kind === 'gridiron') mesh.rotation.set(0,0,0);
      else mesh.rotation.set(.32, index * .47, -.24);
      visible.set(index, mesh);
      scene.add(mesh);
    }
    mesh.scale.set(width, height, depth);
    if (mesh.userData.kind === 'disco') mesh.rotation.y = seconds * .85;
    mesh.position.set(x, y, 0);
  }
  ring.mesh.visible = !lost;
  ring.update(opening, run.dip, wave, run.wavePhase, tubeScale * .8, previousTheme, theme, blend, ringColorStrength, heat, seconds, warningTint, tubeHeightScale);
  renderer.render(scene, camera);
}
function burstRing() {
  const pixels = arena.clientHeight / (camera.top - camera.bottom);
  const radius = ((displayedOpening ?? .2) * camera.top + .13 * thickness * viewRadius) * pixels;
  for (let i = 0; i < 36; i++) {
    const angle = i * Math.PI / 18;
    const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius * .12;
    const shard = document.createElement('i');
    shard.className = 'ring-shard';
    shard.style.backgroundColor = '#' + new THREE.Color(palettes[theme].ring[i % palettes[theme].ring.length]).getHexString();
    el('view').append(shard);
    const pose = (dx, dy, spin) => 'translate(' + dx + 'px,' + (dy - run.dip * pixels) + 'px) rotate(' + spin + 'deg)';
    const animation = shard.animate([
      {transform:pose(x,y, i*10),opacity:1},
      {transform:pose(x*2.2,y + Math.sin(angle)*radius*.95, i*24),opacity:0}
    ], {duration:550 + i%4*75,easing:'ease-out'});
    animation.onfinish = () => shard.remove();
  }
}
const burstTimes = [0, 720, 1460];
const confettiColors = ['#ffe0a1', '#ff8fba', '#c8afff', '#b8f8df', '#9fdbff'];
let victoryBursts = 0;
function celebrate(burst) {
  const layer = el('confetti');
  const width = arena.clientWidth;
  const height = arena.clientHeight;
  const fragment = document.createDocumentFragment();
  const pieces = [];
  for (let i = 0; i < 36; i++) {
    const piece = document.createElement('i');
    piece.style.left = [50, 25, 75][burst] + '%';
    piece.style.backgroundColor = confettiColors[i % confettiColors.length];
    pieces.push(piece);
    fragment.append(piece);
  }
  layer.append(fragment);
  for (const piece of pieces) {
    const angle = -Math.PI * (.13 + Math.random() * .74);
    const speed = Math.min(width, height) * (.45 + .64 * Math.random());
    const duration = 1.35 + Math.random() * .65;
    const spin = (Math.random() - .5) * 640;
    piece.style.width = (3 + Math.random() * 4) + 'px';
    piece.style.height = (5 + Math.random() * 6) + 'px';
    const frames = Array.from({length:21}, (_, index) => {
      const progress = index / 20;
      const t = progress * duration;
      const x = Math.cos(angle) * speed * (1 - Math.exp(-1.7*t)) / 1.7;
      const y = Math.sin(angle) * speed * t + .45 * height * t*t;
      return {transform:`translate(${x}px,${y}px) rotate(${spin*t}deg) scaleX(${.2+.8*Math.abs(Math.cos(t*5+angle))})`,
        opacity:Math.min(1,(1-progress)*4)};
    });
    const animation = piece.animate(frames, {duration:duration*1000});
    animation.onfinish = () => piece.remove();
  }
}
function frame(now) {
  const dt = Math.min(.08, Math.max(0, (now - (previousTime ?? now)) / 1000));
  previousTime = now;
  if (replayDialog.open) { requestAnimationFrame(frame); return; }
  if (testHeld && el('debug').open && now >= nextTest && !endedAt) {
    act(1); nextTest = now + 1000/el('cadence').valueAsNumber;
  }
  if (run.phase === 'playing') {
    const count = Math.max(1, Math.ceil(dt * 180));
    for (let i = 0; i < count; i++) {
      const passage = (1 - (run.y - run.dip)) / 2;
      if (run.stretchSoundActive && (passage <= 0 || passage >= 1)) {
        stopStretch();
        run.stretchSoundActive = false;
      }
      if (run.phase === 'playing' && run.soundCheckedIndex !== run.index && passage >= .3 && passage < 1) {
        run.soundCheckedIndex = run.index;
        if (isOversized(run.ball(run.index)) || Math.random() < .1) {
          run.stretchSoundActive = true;
          const attempt = run;
          const index = run.index;
          playSample('stretch').then(played => {
            if (played && attempt.index === index) attempt.stretchPlayedIndex = index;
          });
        }
      }
      if (run.phase === 'playing' && passage >= .7 && passage < 1 && run.stretchSoundActive && run.stretchPlayedIndex === run.index && run.popCheckedIndex !== run.index) {
        run.popCheckedIndex = run.index;
        playSample('pop');
      }
      if (advance(run, dt / count, now, thickness, slippery, forceScale, elasticity, el('resistanceFill').valueAsNumber)) {
        stopStretch();
        run.stretchSoundActive = false;
        viewRadius /= run.lastRatio;
        if (!practice && run.score > best) {
          best = run.score;
          try { localStorage.setItem(key, String(best)); } catch {}
        }
        {
          if (run.index === 1) collection.fresh = collection.fresh.filter(id => id !== theme);
          const level = unlockLevel(run.score);
          if (level > collection.level) {
            const unlocked = ringNames.flatMap((_, index) => {
              const requirement = ringUnlockLevel(index);
              return requirement > collection.level && requirement <= level ? [index] : [];
            });
            collection.fresh.push(...unlocked);
            collection.level = level;
            playCue('unlock');
            el('unlock').textContent = unlocked.length + ' new rings unlocked!';
            unlockUntil = now + 2400;
          }
          if (run.index === 1 || unlockUntil > now) saveCollection();
        }
        refreshForecast();
        updateHud();
      }
    }
  }
  if (scoreFrom !== scoreTarget) {
    paintScores(now);
    if (now >= scoreStart + 650) scoreFrom = scoreTarget;
  }
  el('elapsed').textContent = elapsedText(run.elapsed);
  const progress = run.phase === 'won' ? 1 : run.index > Math.round(.95 * finishIndex) ? run.index / finishIndex : .95 * railPosition(run.score);
  el('rail').style.setProperty('--progress', progress*100+'%');
  el('rail').classList.toggle('urgent', progress >= .88);
  el('rail').setAttribute('aria-valuenow',Math.round(progress*100));
  const level = run.phase === 'playing' ? run.resistance : 0;
  warningTint = THREE.MathUtils.damp(warningTint, THREE.MathUtils.smoothstep(level, .5, .95), 3, dt);
  el('strain').style.setProperty('--intensity', run.resistance);
  el('strain').setAttribute('aria-valuenow', Math.round(run.resistance * 100));
  el('strain').classList.toggle('urgent', run.resistance > .75);
  if (el('debug').open) {
    el('stretch-intensity').textContent = (run.intensity * 100).toFixed(1) + '%';
    el('previous-swipes').textContent = run.previousBallSwipes ?? '—';
  }
  el('unlock').hidden = now > unlockUntil;
  if (!reducedMotion.matches) {
    const amplitude = run.phase === 'over' ? 24 * Math.exp(-Math.max(0, now - (endedAt ?? now)) / 210) : run.phase === 'won' ? 0 : 5 * run.shake + (now < run.powerUntil ? 5 : 0);
    const x = amplitude * Math.sin(now * .046);
    const y = amplitude * .65 * Math.sin(now * .061);
    el('view').style.translate = x + 'px ' + y + 'px';
    arena.style.setProperty('--hud-shake', x * .24 + 'px ' + y * .24 + 'px');
  }
  if (run.phase === 'over' || run.phase === 'won') {
    if (endedAt === null) {
      endedAt = now;
      nativeMessage({action:'gameEnded', practice});
      stopStretch();
      if (run.phase === 'over') playSample('explode');
      if (run.phase === 'over' && !reducedMotion.matches) burstRing();
      el('result').hidden = false;
      arena.classList.add('finished');
      if (run.phase === 'won') {
        playCue('victory');
        arena.classList.add('victorious');
        el('victory-time').textContent = elapsedText(run.elapsed);
        el('victory-swipes').textContent = run.swipes.toLocaleString('en-US');
        el('victory').hidden = false;
        el('status').textContent = el('victory-title').textContent;
      }
      testHeld = false;
    }
    if (run.phase === 'won' && !reducedMotion.matches && now - endedAt >= burstTimes[victoryBursts]) {
      celebrate(victoryBursts++);
    }
    if (now-endedAt >= 2000 && el('restart').hidden) { el('restart').hidden=false; el('restart').focus({preventScroll:true}); }
  }
  draw(dt, progress);
  requestAnimationFrame(frame);
}
function act(units, countSwipe = true) {
  if (nativeBridge && !run.started && !ringUnlocked(theme)) return;
  const previousPhase = run.phase;
  input(run, units, performance.now(), countSwipe);
  if (previousPhase === 'ready' && run.phase === 'playing') nativeMessage({action:'gameStarted'});
  updateHud();
}
const debugMenu = el('debug');
function toggleDebug() {
  debugMenu.hidden = !debugMenu.hidden;
  debugMenu.open = !debugMenu.hidden;
  testHeld = false;
}

let debugTouches = new Map();
let debugTapStarted = 0;
let debugTapPeak = 0;
let debugTapValid = false;
let lastDebugTap = -Infinity;

window.addEventListener('touchstart', e => {
  if (e.touches.length === e.changedTouches.length) {
    debugTouches.clear();
    debugTapStarted = e.timeStamp;
    debugTapPeak = 0;
    debugTapValid = true;
  }
  for (const touch of e.changedTouches) {
    debugTouches.set(touch.identifier, touch);
  }
  debugTapPeak = Math.max(debugTapPeak, e.touches.length);
  if (debugTouches.size > 5) debugTapValid = false;
  if (e.touches.length > 1) pointer = undefined;
}, {passive:true});
window.addEventListener('touchmove', e => {
  for (const touch of e.changedTouches) {
    const start = debugTouches.get(touch.identifier);
    if (start && Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY) > 16) {
      debugTapValid = false;
    }
  }
}, {passive:true});
window.addEventListener('touchcancel', () => {
  debugTapValid = false;
  lastDebugTap = -Infinity;
}, {passive:true});
window.addEventListener('touchend', e => {
  if (e.touches.length) return;
  if (!debugTapValid || debugTapPeak !== 5 || debugTouches.size !== 5 || e.timeStamp - debugTapStarted > 350) {
    lastDebugTap = -Infinity;
    return;
  }
  if (debugTapStarted - lastDebugTap <= 450) {
    toggleDebug();
    lastDebugTap = -Infinity;
  } else {
    lastDebugTap = e.timeStamp;
  }
}, {passive:true});

window.addEventListener('keydown', e => {
  if (e.key === '~' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input,select,textarea,[contenteditable]')) {
    e.preventDefault();
    if (!e.repeat) toggleDebug();
    return;
  }
  if (replayDialog.open || !['ArrowDown','ArrowUp'].includes(e.key) || e.target.closest('input,select,textarea')) return;
  e.preventDefault();
  if (e.repeat) return;
  if (e.key === 'ArrowDown' && el('debug').open) {
    testHeld = true;
    nextTest = performance.now() + 1000/el('cadence').valueAsNumber;
  }
  act(e.key === 'ArrowDown' ? 1 : -1);
});
window.addEventListener('keyup',e => { if(e.key==='ArrowDown') testHeld=false; });
window.addEventListener('blur',() => {testHeld=false;pointer=undefined;});
el('debug').addEventListener('toggle',()=>{testHeld=false;refreshForecast();});
el('prev-ring').onclick = () => selectRing(-1);
el('next-ring').onclick = () => selectRing(1);
arena.addEventListener('pointerdown', e => {
  if (replayDialog.open || !e.isPrimary || e.target.closest('button') || e.button !== 0 || endedAt !== null) return;
  const mouse = e.pointerType === 'mouse';
  if (mouse) e.preventDefault();
  pointer = { id:e.pointerId, x:e.clientX, y:e.clientY, t:e.timeStamp, mouse, index:run.index, delivered:0, direction:0 };
  arena.setPointerCapture(e.pointerId);
});
function pushMouseDrag(e) {
  if (pointer.index !== run.index || run.released) return;
  const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
  if (!pointer.direction) {
    if (Math.abs(dy) < 12 || Math.abs(dx) > Math.abs(dy) * 1.4) return;
    pointer.direction = Math.sign(dy);
    // Start the flick clock with motion so a pause after clicking costs no power.
    pointer.motionStart = Math.max(pointer.t, e.timeStamp - 32);
  }
  const travel = dy * pointer.direction;
  const power = swipe(0, travel, e.timeStamp - pointer.motionStart, Math.min(arena.clientHeight, 720));
  if (power <= pointer.delivered) return;
  act(pointer.direction * (power - pointer.delivered), pointer.delivered === 0);
  pointer.delivered = power;
}
window.addEventListener('pointermove', e => {
  if (pointer?.id !== e.pointerId || !pointer.mouse) return;
  if (!(e.buttons & 1)) { pointer = undefined; return; }
  pushMouseDrag(e);
});
window.addEventListener('pointerup', e => {
  if (pointer?.id !== e.pointerId) return;
  if (pointer.mouse) pushMouseDrag(e);
  const { x, y, t, mouse, direction } = pointer;
  pointer = undefined;
  const dx = e.clientX - x, dy = e.clientY - y, ms = e.timeStamp - t;
  if (mouse && direction) return;
  if (!run.started && Math.abs(dx)>30 && Math.abs(dx)>1.4*Math.abs(dy)) {
    selectRing(dx<0?1:-1); return;
  }
  if (mouse) return;
  const units = swipe(dx, Math.abs(dy), ms, arena.clientHeight);
  if (units <= 0) return;
  if (nativeBridge && !run.started && !ringUnlocked(theme)) {
    el('status').textContent = 'Unlock this ring or select an unlocked ring to play.';
    return;
  }
  act(Math.sign(dy) * units);
});
function cancelSwipe(e) {
  if (pointer?.id === e.pointerId) pointer = undefined;
}
arena.addEventListener('pointercancel', cancelSwipe);
arena.addEventListener('lostpointercapture', cancelSwipe);
function reset(index = 0, chain = null) {
  nativeMessage({action:'gameReset'});
  stopStretch();
  endedAt = null; testHeld = false; unlockUntil = 0;
  el('restart').hidden = true;
  arena.classList.remove('finished', 'victorious');
  el('victory').hidden = true;
  el('confetti').replaceChildren();
  victoryBursts = 0;

  displayedOpening = null;
  clouds.replaceChildren();
  cloudPuffs = [];
  practice = index > 0;
  run = newRun();
  if (index) {
    run.discoIndex = chain?.(index)?.bonus ? index : index + 49;
    run.ball.markDisco(run.discoIndex);
  }
  run.ball.setGrowthPercent(el('growth').valueAsNumber);
  run.index = index;
  run.started = index > 0;
  run.score = index ? Math.max(...Array.from({length:index}, (_, i) => run.ball(i).diameter)) : 0;
  previousRecord = best;
  scoreFrom = scoreTarget = run.score;
  paintScores(performance.now());
  run.ringRadius = restOpening(index, run.ringDiameter) * chainScale(run.ball(index));
  zoom = Math.min(1, index / 35);
  viewRadius = chainScale(run.ball(index));
  pointer = undefined;
  el('result').hidden = true;
  el('status').textContent = '';
  setTheme(previewRing ?? collection.selected, true);
  refreshForecast();
  updateHud();
}
el('replay').onclick = () => {
  if (endedAt !== null || replayDialog.open) return;
  testHeld = false;
  pointer = undefined;
  replayOpenedAt = performance.now();
  arena.classList.remove('intro');
  replayDialog.showModal();
  el('confirm-replay').focus({preventScroll:true});
};
async function dismissReplay(restart) {
  if (!replayDialog.open || closingReplay) return;
  closingReplay = true;
  replayDialog.classList.add('closing');
  await Promise.allSettled(replayDialog.getAnimations({subtree:true}).map(animation => animation.finished));
  replayDialog.close();
  replayDialog.classList.remove('closing');
  closingReplay = false;
  const now = performance.now();
  const pause = now - replayOpenedAt;
  if (run.powerUntil > replayOpenedAt) run.powerUntil += pause;
  run.lastPush += pause;
  if (unlockUntil > replayOpenedAt) unlockUntil += pause;
  previousTime = now;
  if (restart) reset();
  el('replay').focus({preventScroll:true});
}
el('cancel-replay').onclick = () => dismissReplay(false);
el('resistanceFill').oninput = () => { el('resistanceFillVal').value = el('resistanceFill').value + '×'; };
el('win-now').onclick = () => {
  const { elapsed, swipes } = run;
  el('debug').open = false;
  reset(finishIndex);
  Object.assign(run, { elapsed, swipes, phase:'playing', released:true, y:-1.09 });
  advance(run, 0, performance.now());
  updateHud();
};
el('clear-data').onclick = () => {
  if (!window.confirm('Clear your best score, unlocked rings, and Debug settings?')) return;
  try {
    for (const storageKey of [key, collectionKey, settingsKey, muteKey]) localStorage.removeItem(storageKey);
    location.reload();
  } catch {
    el('clear-data-status').textContent = 'Could not clear saved game data.';
  }
};
el('clear-rings').onclick = () => {
  collection = {level:0, selected:0, fresh:[], rewarded:[]};
  previewRing = null;
  saveCollection();
  reset();
};
el('confirm-replay').onclick = () => dismissReplay(true);
replayDialog.addEventListener('click', e => { if (e.target === replayDialog) dismissReplay(false); });
replayDialog.addEventListener('cancel', e => { e.preventDefault(); dismissReplay(false); });
el('restart').onclick = () => reset();
el('size').oninput = () => { el('sizeVal').value = el('size').value + ' cm'; reset(); };
el('elastic').oninput = () => {
  elasticity = el('elastic').valueAsNumber / 100;
  el('elasticVal').value = el('elastic').value + '%';
};
el('tintStrength').oninput = () => {
  ringColorStrength = el('tintStrength').valueAsNumber / 100;
  el('tintStrengthVal').value = el('tintStrength').value + '%';
};
el('bore').oninput = () => {
  run.ringDiameter = el('bore').valueAsNumber / 100;
  if (run.phase !== 'playing') run.ringRadius = restOpening(run.index, run.ringDiameter) * chainScale(run.ball(run.index));
  el('boreVal').value = el('bore').value + '%';
};
el('thick').oninput = () => { thickness = Number(el('thick').value) / 100; el('thickVal').value = el('thick').value + '%'; };

el('slip').oninput = () => { slippery = el('slip').valueAsNumber / 100; el('slipVal').value = el('slip').value + '%'; };
el('slope').oninput = () => {
  run.slope = el('slope').valueAsNumber;
  el('slopeVal').value = run.slope.toFixed(1);
};
el('difficulty').oninput = () => {
  run.difficulty = el('difficulty').valueAsNumber;
  el('difficultyVal').value = el('difficulty').value + '×';
};
difficultyCurve.oninput = () => { run.difficultyCurve = difficultyCurve.value; };
el('force').oninput = () => { forceScale = el('force').valueAsNumber; el('forceVal').value = forceScale + '×'; };

el('zoom').oninput = () => { el('zoomVal').value = el('zoom').valueAsNumber < 0 ? 'Auto' : el('zoom').value + '%'; };
el('growth').oninput = () => {
  run.ball.setGrowthPercent(el('growth').valueAsNumber);
  el('growthVal').value = el('growth').value + '%';
};
el('arc').oninput = () => { el('arcVal').value = el('arc').value + '%'; };
el('cadence').oninput = () => { el('cadenceVal').value = el('cadence').value + '/s'; };
function saveDebugSettings() {
  const values = Object.fromEntries(Object.keys(sliders).map(id => [id, el(id).valueAsNumber]));
  values.difficultyCurve = difficultyCurve.value;
  refreshForecast();
  try { localStorage.setItem(settingsKey, JSON.stringify(values)); } catch {}
  el('params').hidden = true;
  el('copy-status').textContent = '';
}
el('debug').addEventListener('input', saveDebugSettings);
el('load-preset').onclick = () => {
  const resizeBall = el('size').valueAsNumber !== savedPreset.startingDiameterCm;
  for (const [id, parameter] of Object.entries(parameterNames)) {
    el(id).value = savedPreset[parameter];
  }
  difficultyCurve.value = savedPreset.difficultyCurve;
  difficultyCurve.oninput();
  for (const id of Object.keys(parameterNames)) {
    if (id !== 'size') el(id).oninput();
  }
  if (resizeBall) el('size').oninput();
  saveDebugSettings();
  el('copy-status').textContent = 'Saved preset loaded.';
};
el('copy').onclick = async () => {
  const params = JSON.stringify({
    game: savedPreset.game,
    ...Object.fromEntries(Object.entries(parameterNames).map(([id, parameter]) => [parameter, el(id).valueAsNumber])),
    difficultyCurve: difficultyCurve.value,
  }, null, 2);
  const field = el('params');
  try {
    await navigator.clipboard.writeText(params);
    el('copy-status').textContent = 'Copied.';
  } catch {
    field.hidden = false;
    field.value = params;
    field.focus();
    field.select();
    el('copy-status').textContent = 'Copy the selected parameters.';
  }
};

const jump = el('progress-jump');
for (const label of ['Start', 'Next oversized ball', 'Next disco ball', '25%', '50%', '75%', ...skyBodies.map(([name]) => name)]) {
  jump.add(new Option(label, label));
}
jump.onchange = () => {
  const target = jump.value;
  let index = 0;
  if (target === 'Next disco ball') {
    index = run.discoIndex <= finishIndex ? run.discoIndex : Math.min(finishIndex, run.index + 49);
    run.ball.markDisco(index);
  } else if (target === 'Next oversized ball') {
    index = run.index + 1;
    while (index <= finishIndex && !run.ball(index).bonus && run.ball(index).kind.startsWith('pearl')) index++;
    if (index > finishIndex) {
      index = 0;
      while (!run.ball(index).bonus) index++;
    }
  } else if (target.endsWith('%')) index = Math.round(finishIndex * parseInt(target) / 100);
  else if (target !== 'Start') {
    while (index < finishIndex && run.ball(index).kind !== target) index++;
  }
  reset(index, run.ball);
  jump.selectedIndex = 0;
  el('debug').open = false;
  jump.blur();
};
