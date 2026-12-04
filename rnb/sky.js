const milestoneHues = [333, 18, 42, 147, 183, 211, 258, 290, 326, 230];
export const skyStyles = [
  { id:'rose', name:'Rose Dawn', shift:0, light:88, edge:72 },
  { id:'peach', name:'Peach Haze', shift:48, light:91, edge:75 },
  { id:'mint', name:'Mint Mist', shift:177, light:88, edge:69 },
  { id:'blue', name:'Blue Hour', shift:239, light:84, edge:63 },
  { id:'lilac', name:'Lilac Drift', shift:293, light:89, edge:71 },
  { id:'twilight', name:'Twilight', shift:330, light:76, edge:51 },
];

export function populateClouds(layer) {
  const tiles = [];
  for (const depth of ['far', 'near']) {
    const track = document.createElement('div');
    track.className = 'cloud-track cloud-' + depth;
    for (const side of ['left', 'right']) {
      for (let row = 0; row < 2; row++) {
        const puff = document.createElement('i');
        puff.className = 'cloud-puff';
        puff.style[side] = (-12 + Math.random() * 16) + '%';
        puff.style.top = (row * 50 + 10 + Math.random() * 30) + '%';
        puff.style.width = ((depth === 'near' ? 26 : 15) + Math.random() * 16) + '%';
        puff.style.transform = `translateY(-50%) rotate(${Math.random() * 14 - 7}deg)`;
        track.append(puff);
      }
    }
    const previous = track.cloneNode(true);
    previous.classList.add('cloud-previous');
    tiles.push(previous, track);
  }
  layer.replaceChildren(...tiles);
}

export function paintSky(layer, style, milestone, clouds = layer) {
  const hue = (milestoneHues[milestone] + style.shift) % 360;
  layer.style.setProperty('--sky-light', `hsl(${hue + 9} 83% ${style.light}%)`);
  layer.style.setProperty('--sky-edge', `hsl(${hue - 9} 66% ${style.edge}%)`);
  clouds.style.setProperty('--cloud-color', `hsl(${hue + 9} 72% ${(style.light + 94) / 2}%)`);
}
