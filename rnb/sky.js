const milestoneHues = [333, 18, 42, 147, 183, 211, 258, 290, 326, 230, 248];

export function populateClouds(layer) {
  const firstSide = Math.random() < .5 ? 'left' : 'right';
  const otherSide = firstSide === 'left' ? 'right' : 'left';
  const puffs = Array.from({ length: 3 }, (_, index) => {
    const element = document.createElement('i');
    const width = 18 + Math.random() * 14;
    element.className = 'cloud-puff';
    element.style[index === 1 ? otherSide : firstSide] = (-7 + Math.random() * 14) + '%';
    element.style.width = width + '%';
    element.style.setProperty('--cloud-angle', (Math.random() * 14 - 7) + 'deg');
    const speed = .48 + Math.random() * .48;
    element.style.opacity = .4 + .22 * speed;
    return { element, width: width / 100, phase: (index + Math.random() * .55) / 3, speed };
  });
  layer.replaceChildren(...puffs.map(puff => puff.element));
  return puffs;
}

export function moveClouds(puffs, width, height, distance) {
  for (const { element, width: fraction, phase, speed } of puffs) {
    // Wrap only when the entire cloud, including its blurred edge, is off-screen.
    const margin = width * fraction * .48 + 14;
    const track = height + margin * 2;
    const y = (phase * track + distance * speed) % track - margin;
    element.style.setProperty('--cloud-y', y + 'px');
  }
}

export function paintSky(layer, milestone, clouds) {
  const hue = milestoneHues[milestone];
  layer.style.setProperty('--sky-light', `hsl(${hue + 9} 83% 88%)`);
  layer.style.setProperty('--sky-edge', `hsl(${hue - 9} 66% 72%)`);
  clouds.style.setProperty('--cloud-color', `hsl(${hue + 9} 72% 91%)`);
}
