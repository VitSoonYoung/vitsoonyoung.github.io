// Diameter milestones in centimeters. The rail uses logarithmic distance.
export const milestones = [1, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000, 1000000000, 10000000000];
// Keep IDs stable even if display names or their order change. New rings get a new ID.
export const rings = [
  {id:'classic', name:'Classic'}, {id:'bubble-beads', name:'Bubble beads'},
  {id:'scallop', name:'Scallop'}, {id:'fluted', name:'Fluted'},
  {id:'opal-beads', name:'Opal beads'}, {id:'braid', name:'Braid'},
  {id:'petal', name:'Petal'}, {id:'lace', name:'Lace'},
  {id:'crown', name:'Crown'}, {id:'solar-lace', name:'Solar lace'},
];
export const ringNames = rings.map(ring => ring.name);
export const ringIDs = rings.map(ring => ring.id);
export const railPosition = cm => Math.min(1, Math.log(Math.max(1, cm)) / Math.log(1392000 * 100000));
export function unlockLevel(cm) {
  return Math.max(0, milestones.findLastIndex(value => cm >= value));
}
export function elapsedText(seconds) {
  const whole = Math.floor(seconds);
  return String(Math.floor(whole / 60)).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0');
}
