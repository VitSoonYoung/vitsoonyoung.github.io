// Diameter milestones in centimeters. The rail uses logarithmic distance.
export const milestones = [1, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000, 1000000000, 10000000000];
export const ringNames = ['Classic', 'Bubble beads', 'Scallop', 'Fluted', 'Opal beads', 'Braid', 'Petal', 'Lace', 'Crown', 'Solar lace'];
export const railPosition = cm => Math.min(1, Math.log(Math.max(1, cm)) / Math.log(1392000 * 100000));
export function unlockLevel(cm) {
  return Math.max(0, milestones.findLastIndex(value => cm >= value));
}
export function elapsedText(seconds) {
  const whole = Math.floor(seconds);
  return String(Math.floor(whole / 60)).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0');
}
