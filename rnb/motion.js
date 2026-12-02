export const DEFAULT_START_TENTHS = 10;
export const DEFAULT_THICKNESS = 2.4;
const BALL_SEQUENCE = ['satin', 'fuzz', 'orange', 'tennis', 'satin', 'orange', 'soccer', 'fuzz'];

export function makeRound(index, initialTenths = DEFAULT_START_TENTHS, thickness = DEFAULT_THICKNESS) {
  const tenths = initialTenths * 1.10 ** index;
  // At large diameters the resting ring grows slowly so a run can continue indefinitely.
  const caliber = Math.max(DEFAULT_START_TENTHS / 10, tenths / 10 / 1.76);
  const radius = tenths / 10 / caliber;
  return {
    kind: BALL_SEQUENCE[index % BALL_SEQUENCE.length],
    tenths,
    radius,
    thickness,
    y: readyHeight(radius, thickness),
    speed: 0,
    dip: 0,
    dipSpeed: 0,
    wave: 0,
    released: false,
    cleared: false,
  };
}

export function readyHeight(radius, thickness) {
  return radius + 0.05 + 0.19 * thickness;
}

export function linkDistance(radius, otherRadius, thickness) {
  return radius + otherRadius + 0.33 + 0.44 * thickness;
}

export function exitHeight(radius, thickness) {
  return -radius - 0.28 - 0.25 * thickness;
}

export function swipeStrength(dx, dy, ms, height, mouse = false) {
  const minimum = mouse ? 9 : Math.max(16, height * 0.028);
  if (dy < minimum || dy < Math.abs(dx) * 1.15) return 0;
  const distance = Math.min(1, dy / (height * 0.34));
  const speed = Math.min(1, dy / (Math.max(ms, 45) * 1.25));
  return 0.37 + distance * 0.35 + speed * 0.28;
}

export function push(round, strength) {
  if (round.released || !strength) return;
  if (strength < 0) {
    round.speed = Math.max(-13, Math.min(round.speed, 0) + strength * 12);
    return;
  }
  round.speed = Math.min(13, Math.max(round.speed, 0) + strength * 12);
  round.wave += strength * Math.max(0, round.radius - 0.96) * 0.03;
}

export function openingFor(round) {
  const crossSection = 0.19 * round.thickness;
  const contactRadius = round.radius + crossSection;
  // The hoop expands to enclose the sphere's slice at the ring's current height.
  const gap = Math.max(0, Math.abs(round.y - round.dip) - 0.055);
  return Math.max(1, Math.sqrt(Math.max(0, contactRadius ** 2 - gap ** 2)) - crossSection);
}

export function ringForce(round) {
  const relativeY = round.y - round.dip;
  const stretch = openingFor(round) - 1;
  // The ring squeezes toward the narrower end on either side of the equator.
  const slope = -relativeY / (round.radius + 0.19 * round.thickness);
  const stiffness = 18 * Math.sqrt(round.thickness);
  return stretch * slope * stiffness * (1 + 2.8 * Math.max(0, slope));
}

export function step(round, dt) {
  const stretch = openingFor(round) - 1;
  const relativeY = round.y - round.dip;
  const contact = Math.min(1, stretch * 4);
  const force = ringForce(round);
  const extraSize = Math.max(0, round.radius - 1);

  if (!round.released && relativeY < -round.radius * 0.31 && round.speed > 0) {
    round.released = true;
  }

  if (round.released) {
    const exit = exitHeight(round.radius, round.thickness);
    // The chain takes up the ball's momentum and settles it below the ring.
    round.speed += ((round.y - exit) * 88 + force - round.speed * 11) * dt;
    if (Math.abs(round.y - exit) < 0.001 && Math.abs(round.speed) < 0.01) {
      round.y = exit;
      round.speed = 0;
    }
  } else {
    const sliding = Math.min(1, Math.max(0, -relativeY / (round.radius * 0.31)));
    const drag = 2 + contact * (3.5 + extraSize * 15) * (1 - sliding * 0.75);
    const friction = 0.36 + contact * 2.8 * (1 - sliding * 0.85);
    if (Math.abs(round.speed) > 0.005 || Math.abs(force) > friction) {
      const speed = round.speed + (force - round.speed * drag) * dt;
      round.speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - friction * dt);
    } else {
      round.speed = 0;
    }
  }
  round.y -= round.speed * dt;
  const start = readyHeight(round.radius, round.thickness);
  if (round.y > start) {
    round.y = start;
    round.speed = 0;
  }

  const dipTarget = -stretch * (0.14 + Math.max(0, round.speed) * 0.043);
  round.dipSpeed += ((dipTarget - round.dip) * 100 - round.dipSpeed * 10) * dt;
  round.dip += round.dipSpeed * dt;
  round.wave += (Math.abs(round.dipSpeed) * 0.06 - round.wave * 5.4) * dt;

  if (!round.cleared && round.y < round.dip - round.radius - 0.21 * round.thickness) {
    round.cleared = true;
    return true;
  }
  return false;
}
