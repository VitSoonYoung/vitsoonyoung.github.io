const milestoneHues = [333, 18, 42, 147, 183, 211, 258, 290, 326, 230];
export const skyStyles = [
  { id:'rose', name:'Rose Dawn', clouds:'Cotton puffs', shift:0, light:88, edge:72 },
  { id:'peach', name:'Peach Haze', clouds:'Low banks', shift:48, light:91, edge:75 },
  { id:'mint', name:'Mint Mist', clouds:'Veils of mist', shift:177, light:88, edge:69 },
  { id:'blue', name:'Blue Hour', clouds:'High wisps', shift:239, light:84, edge:63 },
  { id:'lilac', name:'Lilac Drift', clouds:'Scattered ripples', shift:293, light:89, edge:71 },
  { id:'twilight', name:'Twilight', clouds:'Silver ribbons', shift:330, light:76, edge:51 },
];

export const cloudSprite = id => new URL('./clouds/' + id + '.webp', import.meta.url).href;

export function populateClouds(layer, style, seed) {
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const tiles = [];
  for (const depth of ['far', 'near']) {
    const track = document.createElement('div');
    track.className = 'cloud-track cloud-' + depth;
    for (const side of ['left', 'right']) {
      for (let row = 0; row < 2; row++) {
        const puff = document.createElement('img');
        const variant = random() < .68 ? style : skyStyles[Math.floor(random() * skyStyles.length)];
        puff.src = cloudSprite(variant.id);
        puff.alt = '';
        puff.decoding = 'async';
        puff.style[side] = (-12 + random() * 16) + '%';
        puff.style.top = (row * 50 + 10 + random() * 30) + '%';
        puff.style.width = ((depth === 'near' ? 28 : 17) + random() * 17) + '%';
        puff.style.transform = `translateY(-50%) rotate(${random() * 19 - 9.5}deg) scaleX(${side === 'left' ? 1 : -1})`;
        track.append(puff);
      }
    }
    const previous = track.cloneNode(true);
    previous.classList.add('cloud-previous');
    tiles.push(previous, track);
  }
  layer.replaceChildren(...tiles);
}

export function paintSky(layer, style, milestone) {
  const hue = (milestoneHues[milestone] + style.shift) % 360;
  layer.style.setProperty('--sky-light', `hsl(${hue + 9} 83% ${style.light}%)`);
  layer.style.setProperty('--sky-edge', `hsl(${hue - 9} 66% ${style.edge}%)`);
}
