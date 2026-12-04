const milestoneHues = [333, 18, 42, 147, 183, 211, 258, 290, 326, 230];
export const skyStyles = [
  { id:'rose', name:'Rose Dawn', clouds:'Cotton puffs', shift:0, light:88, edge:72 },
  { id:'peach', name:'Peach Haze', clouds:'Low banks', shift:48, light:91, edge:75 },
  { id:'mint', name:'Mint Mist', clouds:'Veils of mist', shift:177, light:88, edge:69 },
  { id:'blue', name:'Blue Hour', clouds:'High wisps', shift:239, light:84, edge:63 },
  { id:'lilac', name:'Lilac Drift', clouds:'Scattered ripples', shift:293, light:89, edge:71 },
  { id:'twilight', name:'Twilight', clouds:'Silver ribbons', shift:330, light:76, edge:51 },
];

export function paintSky(layer, style, milestone) {
  const hue = (milestoneHues[milestone] + style.shift) % 360;
  layer.style.setProperty('--sky-light', `hsl(${hue + 9} 83% ${style.light}%)`);
  layer.style.setProperty('--sky-edge', `hsl(${hue - 9} 66% ${style.edge}%)`);
}
