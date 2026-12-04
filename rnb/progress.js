// Diameter milestones in centimeters. The rail uses logarithmic distance.
export const milestones = [1, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000, 1000000000, 10000000000, 50000000000];
// Keep IDs stable even if display names or their order change. New rings get a new ID.
// The Cushion and Crescent inherit the rewards for the shapes they replace.
export const rings = [
  {id:'classic', name:'Classic', style:'smooth'},
  {id:'bubble-beads', name:'Cushion', style:'cushion'},
  {id:'scallop', name:'Crescent', style:'crescent'},
  {id:'fluted', name:'Fluted', style:'flute'},
  {id:'opal-beads', name:'Opal beads', style:'beads'},
  {id:'braid', name:'Braid', style:'braid'},
  {id:'petal', name:'Petal', style:'petal'},
  {id:'lace', name:'Lace', style:'lace'},
  {id:'crown', name:'Crown', style:'crown'},
  {id:'solar-lace', name:'Solar lace', style:'lace'},
  {id:'soft-spikes', name:'Soft Spikes', style:'spikes'},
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
