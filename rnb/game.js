import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { designs, makeBall, makeRing } from './looks.js';
import {
  DEFAULT_START_TENTHS, DEFAULT_THICKNESS, makeRound, openingFor, push,
  linkDistance, readyHeight, step, swipeStrength,
} from './motion.js';

const game = document.querySelector('#game');
const backdrop = document.querySelector('#backdrop');
const viewport = document.querySelector('#viewport');
const bestLabel = document.querySelector('#best');
const currentLabel = document.querySelector('#current');
const score = document.querySelector('#score');
const restart = document.querySelector('#restart');
const thicknessSlider = document.querySelector('#ring-thickness');
const thicknessValue = document.querySelector('#ring-thickness-value');
const diameterSlider = document.querySelector('#initial-diameter');
const diameterValue = document.querySelector('#initial-diameter-value');
const hint = document.querySelector('#hint');
const instruction = document.querySelector('#instruction');
const footerScore = document.querySelector('#footer-score');
const announcement = document.querySelector('#announcement');
const storageKey = 'ring-and-balls-best-tenths';

const format = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 2 });
const scoreNumber = tenths => format.format(tenths / 10);
const scoreText = tenths => scoreNumber(tenths) + ' cm';

function readBest() {
  try {
    const value = Number(localStorage.getItem(storageKey));
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
} catch {
  instruction.textContent = 'WebGL 2 is needed to play.';
  hint.dataset.error = '';
}
if (renderer) startGame(renderer);

function startGame(renderer) {
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.transmissionResolutionScale = 0.5;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  viewport.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  camera.near = 0.1;
  camera.far = 50;
  const environmentScene = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(environmentScene, 0.055).texture;
  generator.dispose();
  environmentScene.dispose();

  const fill = new THREE.HemisphereLight('#fff9fe', '#efbecb', 0.8);
  const key = new THREE.DirectionalLight('#fff2f0', 1.75);
  const rim = new THREE.DirectionalLight('#edf5ff', 1.1);
  key.position.set(-3, 6, 4);
  rim.position.set(4, 3, -5);
  const shadow = makeShadow();
  scene.add(fill, key, rim, shadow);

  const ballCache = new Map();
  const ringCache = new Map();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let best = readBest();
  let current = 0;
  let index = 0;
  let initialDiameter = DEFAULT_START_TENTHS;
  let thickness = DEFAULT_THICKNESS;
  let round;
  const queue = [];
  const trailing = [];
  const projected = new THREE.Vector3();
  let entry = null;
  let ring;
  let pointer;
  let clearTime = 0;
  let last = performance.now();
  let elapsed = 0;
  let dirty = true;
  let paletteIndex = 0;
  let viewHeight = 0;
  let targetViewHeight = 0;
  let aspect = 1;
  const renderSize = new THREE.Vector2();
  let backdropFade;
  const palettes = Object.values(designs);

  function applyPalette(design) {
    for (const name of ['edge', 'light', 'ink', 'ghost']) game.style.setProperty('--' + name, design[name]);
    document.querySelector('meta[name="theme-color"]').content = design.edge;
    shadow.material.color.set(design.ink);
    fill.groundColor.set(design.edge);
  }

  function updateBackdrop() {
    const next = Math.floor(current / 100);
    if (next === paletteIndex) return;
    paletteIndex = next;
    showRing();
    const design = palettes[next % palettes.length];
    if (backdropFade) {
      backdropFade.cancel();
      backdropFade = undefined;
    }
    if (reducedMotion.matches) {
      applyPalette(design);
      return;
    }
    backdrop.style.background = `radial-gradient(ellipse at 50% 46%, ${design.light}, ${design.edge} 83%)`;
    const fade = backdrop.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 1000, easing: 'cubic-bezier(0.645, 0.045, 0.355, 1)', fill: 'forwards',
    });
    backdropFade = fade;
    fade.finished.then(() => {
      if (backdropFade !== fade) return;
      applyPalette(design);
      backdropFade = undefined;
      fade.cancel();
      dirty = true;
    }).catch(() => {});
  }

  function showScores() {
    const value = scoreNumber(current);
    currentLabel.textContent = value;
    footerScore.textContent = scoreText(current);
    score.setAttribute('aria-label', 'Current score ' + scoreText(current));
    score.classList.toggle('long', value.length >= 4);
    bestLabel.textContent = scoreText(best);
  }

  function addBall() {
    const next = makeRound(index + queue.length, initialDiameter, thickness);
    const { kind } = next;
    if (!ballCache.has(kind)) ballCache.set(kind, makeBall(kind));
    const mesh = ballCache.get(kind).clone();
    mesh.rotation.set(kind === 'tennis' ? 0.49 : 0.2, kind === 'soccer' ? 0.46 : 0.1, -0.29);
    mesh.scale.setScalar(next.radius);
    queue.push({ ...next, mesh });
    scene.add(mesh);
  }

  function placeQueue() {
    queue[0].mesh.position.y = round.y + (entry ? entry.offset * (1 - entry.progress) ** 2 : 0);
    for (let i = 1; i < queue.length; i++) {
      const previous = queue[i - 1];
      const ball = queue[i];
      ball.mesh.position.y = previous.mesh.position.y + linkDistance(ball.radius, previous.radius, thickness);
    }
    // Keep the last ball beyond the top edge so resizing and movement expose no end.
    while (projected.set(0, queue.at(-1).mesh.position.y - queue.at(-1).radius, 0).project(camera).y < 1.1) {
      const previous = queue.at(-1);
      addBall();
      const ball = queue.at(-1);
      ball.mesh.position.y = previous.mesh.position.y + linkDistance(ball.radius, previous.radius, thickness);
    }
    let leader = queue[0];
    for (const ball of trailing) {
      ball.mesh.position.y = leader.mesh.position.y - linkDistance(ball.radius, leader.radius, thickness);
      leader = ball;
    }
  }

  function showRound(feedFromAbove = false) {
    while (queue.length < 3) addBall();
    round = queue[0];
    round.thickness = thickness;
    const ready = readyHeight(round.radius, thickness);
    round.y = feedFromAbove ? Math.min(ready, round.mesh.position.y) : ready;
    const offset = Math.max(0, round.mesh.position.y - round.y);
    entry = feedFromAbove && offset > 0.01 && !reducedMotion.matches ? { offset, progress: 0, strength: 0 } : null;

    if (!ring) showRing();

    instruction.textContent = 'Swipe down';
    restart.hidden = index === 0;
    pointer = undefined;
    clearTime = 0;
    resize(!feedFromAbove);
  }

  function resize(snap = false) {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    aspect = width / height;
    const baseViewHeight = Math.max(6.1, round.radius * 4.45 + 0.95, (round.radius * 2 + 0.65 * thickness + 0.3) / aspect);
    const objectScale = 0.2 * Math.cbrt(Math.max(1, initialDiameter / (DEFAULT_START_TENTHS * 1.76)));
    targetViewHeight = baseViewHeight / objectScale;
    if (snap || !viewHeight || reducedMotion.matches) viewHeight = targetViewHeight;
    renderer.getSize(renderSize);
    if (renderSize.x !== width || renderSize.y !== height) renderer.setSize(width, height, false);
    updateCamera();
    dirty = true;
  }

  function updateCamera() {
    camera.left = -viewHeight * aspect / 2;
    camera.right = -camera.left;
    camera.top = viewHeight / 2;
    camera.bottom = -camera.top;
    const center = viewHeight * 0.093;
    camera.position.set(0, center + 3.8, 8.1);
    camera.lookAt(0, center, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function showRing() {
    const design = palettes[paletteIndex % palettes.length];
    const nextRing = ringCache.get(design.style);
    if (ring === nextRing) return;
    if (ring) scene.remove(ring.group);
    ring = nextRing;
    scene.add(ring.group);
  }

  function clearRound() {
    current = round.tenths;
    updateBackdrop();
    if (current > best) {
      best = current;
      try {
        localStorage.setItem(storageKey, String(best));
      } catch {
        // The current session keeps its best score if storage is unavailable.
      }
    }
    showScores();
    announcement.textContent = 'Cleared ' + scoreText(current) + '. Best ' + scoreText(best) + '.';
    instruction.textContent = 'Through!';
    restart.hidden = false;
  }

  function render(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    elapsed += dt;
    const moving = entry || round.speed !== 0 || round.released
      || Math.abs(round.dip) > 0.0001 || round.wave > 0.0001;
    const zooming = viewHeight !== targetViewHeight;
    if (moving || dirty || zooming) {
      if (entry) {
        entry.progress = Math.min(1, entry.progress + dt / 0.3);
        if (entry.progress === 1) {
          push(round, entry.strength);
          entry = null;
        }
      }
      const substeps = Math.max(1, Math.ceil(dt * 180));
      for (let i = 0; i < substeps; i++) {
        if (step(round, dt / substeps)) clearRound();
      }
      if (round.cleared) {
        clearTime += dt;
        if (clearTime >= (reducedMotion.matches ? 0.18 : 0.29)) {
          placeQueue();
          trailing.unshift(queue.shift());
          if (trailing.length > 3) scene.remove(trailing.pop().mesh);
          index++;
          showRound(true);
        }
      }
      if (viewHeight !== targetViewHeight) {
        viewHeight = THREE.MathUtils.damp(viewHeight, targetViewHeight, 7, dt);
        if (Math.abs(viewHeight - targetViewHeight) < 0.002) viewHeight = targetViewHeight;
        updateCamera();
      }
      placeQueue();
      const opening = openingFor(round);
      const wave = reducedMotion.matches ? 0 : Math.min(0.045, round.wave);
      ring.update(opening, round.dip, wave, elapsed * 8, thickness);
      shadow.scale.set(2.95 * opening, 2 * opening, 1);
      shadow.material.opacity = 0.26 + Math.min(0.13, Math.max(0, -round.dip) * 0.52);
      renderer.render(scene, camera);
      dirty = false;
    }
    requestAnimationFrame(render);
  }

  game.addEventListener('pointerdown', event => {
    if (round.released || (event.pointerType !== 'mouse' && !event.isPrimary) || event.button !== 0 || event.target.closest('button, summary, .debug-panel')) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
    game.setPointerCapture(event.pointerId);
  });

  window.addEventListener('pointerup', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const strength = swipeStrength(event.clientX - pointer.x, event.clientY - pointer.y,
      event.timeStamp - pointer.time, viewport.clientHeight, event.pointerType === 'mouse');
    pointer = undefined;
    if (!strength || round.released) return;
    applyInput(strength);
    if (round.radius > 1) instruction.textContent = 'Swipe farther or faster';
  });

  function applyInput(strength) {
    if (entry) entry.strength = strength;
    else push(round, strength);
  }

  window.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || event.target.closest?.('input, select, textarea')) return;
    event.preventDefault();
    applyInput(event.key === 'ArrowDown' ? 0.72 : -0.55);
  });

  function cancelPointer(event) {
    if (pointer?.id === event.pointerId) pointer = undefined;
  }
  game.addEventListener('lostpointercapture', cancelPointer);
  window.addEventListener('pointercancel', cancelPointer);

  function restartRun() {
    for (const ball of [...queue.splice(0), ...trailing.splice(0)]) scene.remove(ball.mesh);
    index = 0;
    current = 0;
    updateBackdrop();
    showScores();
    showRound();
    announcement.textContent = 'Run restarted. Best ' + scoreText(best) + '.';
  }

  restart.addEventListener('click', restartRun);
  thicknessSlider.addEventListener('input', () => {
    const atRest = !round.cleared && round.y === readyHeight(round.radius, thickness);
    thickness = thicknessSlider.valueAsNumber / 100;
    thicknessValue.value = thicknessSlider.value + '%';
    round.thickness = thickness;
    if (atRest) round.y = readyHeight(round.radius, thickness);
    resize();
  });
  diameterSlider.addEventListener('input', () => {
    initialDiameter = Math.round(diameterSlider.valueAsNumber * 10);
    diameterValue.value = scoreText(initialDiameter);
    restartRun();
  });

  new ResizeObserver(resize).observe(viewport);
  for (const design of palettes) {
    const prepared = makeRing(design);
    prepared.update(1, 0, 0, 0, thickness);
    ringCache.set(design.style, prepared);
    scene.add(prepared.group);
  }
  renderer.compile(scene, camera);
  for (const prepared of ringCache.values()) scene.remove(prepared.group);
  applyPalette(palettes[0]);
  showScores();
  showRound();
  requestAnimationFrame(render);
}

function makeShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, '#ffffffe6');
  gradient.addColorStop(0.46, '#ffffff9e');
  gradient.addColorStop(1, '#ffffff00');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, opacity: 0.28,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, -0.52, -0.07);
  return shadow;
}
