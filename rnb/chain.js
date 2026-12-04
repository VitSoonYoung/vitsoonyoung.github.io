// Centimeters across. For the American football this is its long axis.
const landmarks = [
  [1.25, 'rubber'], [1.65, 'marble'], [4, 'pingpong'], [6.7, 'tennis'],
  [22, 'soccer'], [28, 'gridiron'],
];
// Equatorial planetary diameters in kilometers (NASA Planetary Fact Sheet).
export const skyBodies = [
  ['Mercury',4879,'#a99e90'], ['Mars',6792,'#c15e3c'],
  ['Venus',12104,'#dfb47b'], ['Earth',12756,'#437eb6'],
  ['Neptune',49528,'#4169bd'],
  ['Saturn',120536,'#d8b583'], ['Jupiter',142984,'#c69e84'],
  ['Sun',1392000,'#ffb439'], ['Uranus',51118,'#9edbdc']
];
export const finishIndex = 810;
export const bonusSize = 1.95;
// Convert ordinary-chain dimensions into the active ball’s radius units.
export const isOversized = ball => ball.bonus || !ball.kind.startsWith("pearl");
export const chainScale = ball => ball.width / (isOversized(ball) ? bonusSize : 1);
const pearlColors = ['#f0b046', '#d83e86', '#08ad95', '#eb663b', '#397cd7', '#9651ce'];
export const newBalls = {
  'soccer-midnight': { name:'Midnight Soccer', color:'#dceaff', panels:[46, 55, 138] },
  'soccer-coral': { name:'Coral Soccer', color:'#fff0df', panels:[228, 83, 99] },
  'tennis-pink': { name:'Raspberry Tennis', color:'#ea559d' },
  'tennis-blue': { name:'Blue Tennis', color:'#4caff0' },
  basketball: { name:'Basketball', color:'#ed853f' },
  beachball: { name:'Beach Ball', color:'#ffce66' },
};
export function ballColor(kind) {
  if (kind.startsWith('pearl')) return pearlColors[Number(kind.slice(5))];
  const body = skyBodies.find(([name]) => name === kind);
  if (body) return body[2];
  return newBalls[kind]?.color ?? {rubber:'#e66572', marble:'#62c7ba', pingpong:'#fff4db', tennis:'#b3d514', soccer:'#fbf6dc', gridiron:'#98502e'}[kind];
}
export function makeChain(start) {
  const balls = [];

  const stops = [{index:0, cm:start, kind:'pearl0'}];
  for (const [cm, kind] of landmarks) {
    if (cm > start) stops.push({index:Math.max(stops.at(-1).index + 1, Math.round(Math.log(cm / start) / Math.log(1.1))), cm, kind});
  }
  skyBodies.forEach(([kind, km], i) => stops.push({
    index: Math.round(finishIndex * (.60 + .05 * i)), cm: km * 100000, kind
  }));
  // Rotate special designs without changing the spacing of special encounters.
  const specialDesigns = [
    ['rubber', 'basketball'], ['marble', 'beachball'], ['pingpong'],
    ['tennis', 'tennis-pink', 'tennis-blue'], ['soccer', 'soccer-midnight', 'soccer-coral'], ['gridiron'],
  ];
  const specials = new Map();
  for (let slot = 0; ; slot++) {
    const index = Math.round(finishIndex * (.003 + slot * .04 / landmarks.length));
    if (index >= finishIndex) break;
    const family = specialDesigns[slot % specialDesigns.length];
    specials.set(index, family[Math.floor(slot / specialDesigns.length) % family.length]);
  }

  balls.push({diameter:start, height:1, width:1, kind:'pearl0', bonus:false});
  for (let k = 1; k < stops.length; k++) {
    const from = stops[k-1], to = stops[k];
    let weight = 0;
    for (let i = from.index + 1; i <= to.index; i++) {
      const bonus = false;
      weight++;
      const planet = i === to.index && skyBodies.some(([name]) => name === to.kind);
      const kind = planet ? to.kind : specials.get(i) ?? 'pearl' + i % pearlColors.length;
      const width = kind === 'gridiron' ? 1.65 : 1;
      balls.push({diameter:weight, height:1, width, kind, bonus});
    }
    for (let i = from.index + 1; i <= to.index; i++) {
      balls[i].diameter = i === to.index ? to.cm : from.cm * (to.cm / from.cm) ** (balls[i].diameter / weight);
    }
  }
  const ballAt = index => balls[index];
  ballAt.setGrowthPercent = percent => {
    const ratio = 1 + percent / 100;
    let diameter = 1;
    for (const ball of balls) {
      ball.height = diameter / chainScale(ball);
      diameter *= ratio;
    }
  };
  ballAt.markDisco = index => {
    const ball = balls[index];
    if (!ball || ball.bonus || skyBodies.some(([name]) => name === ball.kind)) return;
    if (!isOversized(ball)) ball.height *= bonusSize;
    ball.bonus = true;
    const stop = stops.find(point => point.index >= index);
    if (stop.index > index) {
      const before = balls[index-1].diameter;
      const weights = stop.index-index+8;
      for(let i=index; i<stop.index; i++) {
        balls[i].diameter = before * (stop.cm / before) ** ((8+i-index)/weights);
      }
    }
  };
  ballAt.setGrowthPercent(10);
  return ballAt;
}
