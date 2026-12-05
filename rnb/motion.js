import { makeChain, chainScale, isOversized, finishIndex } from './chain.js';
import { defaultResistanceFill, defaultSlope } from './settings.js';
// Positions and velocities use the active ball's radius as their unit.
export const growth = 1.1;
export const spacing = (a, b) => a + b + 0.1 * Math.min(a, b);
export const kinds = ['satin', 'fuzz', 'orange', 'tennis', 'satin', 'orange', 'soccer', 'fuzz'];
export const discoDurationMs = 8000;
const difficultyCurves = {
  linear: progress => progress,
  'ease-in': progress => progress ** 2,
  'ease-out': progress => 1 - (1 - progress) ** 2,
  'ease-in-out': progress => progress ** 2 * (3 - 2 * progress),
};
export const defaultDifficultyCurve = 'ease-out';
export const baseEntryTime = (progress, slope = defaultSlope, curve = defaultDifficultyCurve) =>
  .12 + slope * difficultyCurves[curve](progress);
export const difficultyScale = (difficulty = 17.1) => (difficulty / 17.1) ** .9;
export const referenceRate = 2.5;
const smoothRamp = (value, start, end) => {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
};
const resistanceTime = (index, slope = defaultSlope) => {
  const progress = index / finishIndex;
  const midgame = smoothRamp(progress, .20, .36) * (1 - smoothRamp(progress, .78, .98));
  const finale = Math.max(0, (index - (finishIndex - 5)) / 5);
  // Steeper slopes hold the ring open longer, so allow more time to push through.
  const extraSlope = Math.max(0, slope / 10 - 1);
  const allowance = 1 + extraSlope * smoothRamp(progress, .015, .22) * (1 - smoothRamp(progress, .80, 1));
  return (10 + 140 * progress) * allowance / (1 + 1.05 * midgame) + 190 * finale;
};
export function createRun(start = 1, ringDiameter = .50) {
  const ball = makeChain(start);
  ball.markDisco(49);
  return { ball, discoIndex:49, powerUntil: 0, lastRatio: 1, ringDiameter, start, index: 0,
    pressure: 0, lastPush: -Infinity, lastImpulse: 0, score: 0, y: .86, velocity: 0, dip: 0,
    ringRadius: restOpening(0, ringDiameter), wave: 0, wavePhase: .86, waveVelocity: 0,
    radialVelocity: 0, dipVelocity: 0, released: false, phase: 'ready',
    intensity: 0, resistance: 0, shake: 0, elapsed: 0, swipes: 0, ballSwipes: 0,
    previousBallSwipes: null, started: false, drive: 0 };
}
export function input(run, units, now, countSwipe = true) {

  if (run.phase === 'over' || run.released) return;
  if (units > 0 && run.phase === 'ready') run.phase = 'playing';
  if (run.phase !== 'playing') return;
  if (units > 0 && countSwipe) {
    run.swipes++;
    run.ballSwipes++;
  }
  run.pulling = units < 0;
  const bonus = isOversized(run.ball(run.index));
  const effectiveIndex = run.index + (bonus ? 24 : 0);
  const progression = effectiveIndex / (effectiveIndex + 35);
  const resistance = 1 + progression * Math.sqrt(run.difficulty ?? 17.1) * 1.25;
  const mass = bonus ? 2.35 : 1;
  const gain = units > 0 && now < run.powerUntil ? 10 : 1;
  const impulse = (run.index === 0 ? units * 2.2 : units) * (units > 0 ? (gain * 9) / (resistance * mass) : 5);
  // A push loads the spring briefly. Sustained strokes can keep working
  // against the restoring force even after the initial impulse slows.
  run.pressure = units > 0 ? Math.min(110, run.pressure + impulse * (bonus ? 3.4 : 2.6)) : 0;
  run.drive = Math.min(8 * gain, Math.max(-3, run.drive + units * gain));
  run.lastPush = now;
  run.lastImpulse = impulse;
  const entryDepth = Math.min(1, Math.max(0, 1 - (run.y - run.dip) / 1.12));
  const directImpulse = units > 0 ? impulse * (1 - entryDepth ** 2 * (run.index / finishIndex)) : impulse;
  run.velocity = Math.max(-32, Math.min(12, run.velocity - directImpulse));
}
export function swipe(dx, dy, ms, height) {
  if (dy < 12 || dy < Math.abs(dx) * 0.65) return 0;
  const distance = dy / height;
  return Math.min(20, Math.max(0.15, distance * (4 + 3 * Math.min(6, distance * 1000 / Math.max(20, ms)))));
}
export const restOpening = (index, diameter = .50) => diameter * (.69 + .16 / growth ** (index * .4)) / .85;
export function contactOpening(radius, height, thickness) {
  const tube = 0.13 * thickness;
  return Math.sqrt(Math.max(0, (radius + tube) ** 2 - height ** 2)) - tube;
}
export function advance(run, dt, now, thickness = 2.4, slippery = 1, forceScale = 2, elasticity = .75, resistanceFill = defaultResistanceFill) {
  if (run.phase !== 'playing') return false;
  const frameDt = dt;
  dt *= .32;
  const height = run.y - run.dip;
  const ball = run.ball(run.index);
  const scale = chainScale(ball);
  thickness *= scale;
  const rest = restOpening(run.index, run.ringDiameter) * scale;
  const opening = contactOpening(1, height, thickness) * ball.width;
  if (run.powerUntil && now >= run.powerUntil) {
    run.powerUntil = 0;
    run.discoIndex = run.index + 49;
    if (!run.forecast) run.ball.markDisco(run.discoIndex);
  }
  const stretch = Math.max(0, opening - rest);
  // The equator is a neutral band spanning 45–55% of the passage.
  const recoil = Math.abs(height) > .10 ? 85 * forceScale * stretch * Math.sign(height) : 0;
  run.elapsed += frameDt;
  const previousRadius = run.index ? run.ball(run.index - 1).height / ball.height : 1;
  const previousHeight = height - spacing(1, previousRadius);
  const previousOpening = run.index ? contactOpening(previousRadius, previousHeight, thickness) * run.ball(run.index - 1).width : 0;
  const clearance = Math.max(opening, previousOpening);
  // Contact geometry gives the rate at which the sphere opens or unloads the ring.
  const trailing = run.index > 0 && previousOpening > opening;
  const contactHeight = trailing ? previousHeight : height;
  const width = trailing ? run.ball(run.index - 1).width : ball.width;
  const strain = Math.max(0, clearance - rest) / rest;
  // Measure stretch at the ring's center plane, where the ball loads the ring.
  const activeSection = ball.width * Math.sqrt(Math.max(0, 1 - height ** 2));
  const trailingSection = run.index
    ? run.ball(run.index - 1).width * Math.sqrt(Math.max(0, previousRadius ** 2 - previousHeight ** 2)) : 0;
  const stretchedOpening = Math.max(rest, activeSection, trailingSection);
  run.intensity = 1 - rest / stretchedOpening;
  const fillRate = run.intensity * resistanceFill / resistanceTime(run.index, run.slope);
  run.resistance = Math.min(1, Math.max(0, run.resistance + frameDt * (run.intensity > 0 ? fillRate : -6)));
  const shakeTarget = run.intensity * (.12 + .88 * run.resistance);
  run.shake += (shakeTarget - run.shake) * (1 - Math.exp(-6 * frameDt));
  if (run.resistance >= 1) { run.phase = 'over'; return false; }
  const openingRate = strain > 0
    ? -width * contactHeight * (run.velocity - run.dipVelocity) / Math.max(.1, clearance / width + .13 * thickness)
    : 0;
  const load = strain * (1 + Math.min(4, Math.abs(openingRate) / rest));
  const response = elasticity * load / (0.45 + load);
  const tension = Math.min(2, Math.max(strain, run.ringRadius / rest - 1));
  const stiffness = 105 + 55 * tension;
  run.radialVelocity += ((rest - run.ringRadius) * stiffness - run.radialVelocity * (8 - 6 * response)) * dt;
  // A stationary ball can hold a stretch. Only changing contact drives ripples.
  const drive = 32 * response * rest * Math.tanh(openingRate / rest);
  run.waveVelocity += (drive - (105 + 60 * tension) * run.wave - (6 - 3 * response) * run.waveVelocity) * frameDt;
  run.wave += run.waveVelocity * frameDt;
  run.ringRadius += run.radialVelocity * dt;
  if (run.ringRadius < clearance) {
    run.ringRadius = clearance;
    run.radialVelocity = Math.max(0, run.radialVelocity);
  }
  const friction = (1 - slippery) * stretch * 40;
  // Half the surface gap lies below the active ball's bottom pole.
  const seat = run.index ? 1 + 0.05 * Math.min(1, previousRadius) : 1;
  const target = run.released ? -1.4 : seat;
  const spring = run.released ? 80 : 12;
  const damping = run.released ? 8 : isOversized(ball) ? 7 : 3;
  const sincePush = now - run.lastPush;
  if (sincePush > 550) run.pressure *= Math.exp(-12 * dt);
  if (sincePush > 250) run.pulling = false;
  const entryVelocity = run.velocity;
  if (run.pulling) run.velocity *= Math.exp(-12 * dt);
  else run.velocity += ((target - run.y) * spring - run.velocity * (damping + friction) - run.pressure) * dt;
  // Blend into a load-limited travel speed as the contact patch widens.
  // Oversized balls keep the ring under load across a longer surface.
  if (!run.pulling && !run.released && stretch > 0 && height >= -.10 && sincePush < 800) {
    const depth = Math.min(1, Math.max(0, 1 - height / 1.12));
    const loadWeight = depth * depth * (3 - 2 * depth);
    const progress = run.index / finishIndex;
    const finale = Math.max(0, (run.index - (finishIndex - 5)) / 5);
    const normalEntryTime = baseEntryTime(progress, run.slope, run.difficultyCurve);
    // Establish oversized resistance early, then let the existing size curve take over.
    const earlyLoad = Math.max(0, 1 - progress / .65) ** 2;
    const entryTime = isOversized(ball) ? normalEntryTime * 2.5 + 2.8 * earlyLoad : normalEntryTime;
    const lateOversizeLoad = progress >= .5 && isOversized(ball) && ball.kind !== 'Uranus' ? 1.5 : 1;
    const seconds = lateOversizeLoad * (entryTime + (145 - entryTime) * finale ** 2) * difficultyScale(run.difficulty);
    const driveSpeed = Math.max(0, run.drive) / (referenceRate * .32);
    const loadedSpeed = driveSpeed / (seconds * (.28 + 1.65 * depth ** 2));
    const engagement = loadWeight * Math.min(1, seconds / .8);
    run.velocity -= (run.velocity - entryVelocity) * engagement;
    const coupling = 1 - Math.exp(-90 * engagement * frameDt);
    run.velocity += (run.dipVelocity - loadedSpeed - run.velocity) * coupling;
  }
  // Keep recoil in the velocity update after applying the entry speed limit.
  const swipeControl = !run.pulling && height > 0 && run.drive > 0
    ? Math.min(1, Math.max(0, (800 - sincePush) / 350)) : 0;
  run.velocity += recoil * (1 - .995 * swipeControl) * dt;
  run.drive *= Math.exp(-frameDt);
  const displacement = run.velocity * dt;
  run.y += displacement;
  // Track ripple orientation by chain travel, independent of the active ball's origin.
  run.wavePhase += displacement / scale;
  const contact = Math.max(0, 1 - Math.abs(run.y));
  run.dipVelocity += ((-(.09 + .19 * response) * contact - run.dip) * 125 - run.dipVelocity * (10 - 7 * response)) * dt;
  run.dip += run.dipVelocity * dt;
  if (!run.pulling && !run.released && run.y - run.dip < -.10) {
    run.released = true;
  }
  if (!run.released || run.y > -1.08) return false;
  run.score = Math.max(run.score, ball.diameter);
  run.started = true;
  run.drive = 0;
  run.previousBallSwipes = run.ballSwipes;
  run.ballSwipes = 0;
  if (run.index === run.discoIndex) { run.powerUntil = now + discoDurationMs; run.discoIndex = Infinity; }
  if (ball.kind === 'Uranus') {
    run.phase = 'won';
    run.lastRatio = 1;
    return true;
  }
  const ratio = run.ball(run.index + 1).height / ball.height;
  run.lastRatio = ratio;
  run.index++;
  run.pressure = 0;
  run.y = (run.y + spacing(1, ratio)) / ratio;
  run.ringRadius /= ratio;
  run.radialVelocity /= ratio;
  run.wave /= ratio;
  run.waveVelocity /= ratio;
  run.velocity /= ratio;
  run.dip /= ratio;
  run.dipVelocity /= ratio;
  run.released = false;
  return true;
}
