export const defaultSlope = 40;
export const defaultResistanceFill = 4;

// Map the Debug controls to the keys used in copied parameters.
export const parameterNames = {
  resistanceFill: 'resistanceFillMultiplier',
  elastic: 'ringElasticityPercent',
  tintStrength: 'ringColorIntensityPercent',
  bore: 'ringOpeningDiameterPercent',
  thick: 'ringThicknessPercent',
  slope: 'difficultySlope',
  difficulty: 'difficulty',
  slip: 'slipperyPercent',
  force: 'forceScale',
  growth: 'nextBallSizeIncreasePercent',
  zoom: 'cameraZoomPercent',
  arc: 'arcPercent',
  size: 'startingDiameterCm',
  cadence: 'testSwipesPerSecond',
};

export const savedPreset = {
  game: 'Ring & Balls v2',
  resistanceFillMultiplier: 1.7,
  ringElasticityPercent: 75,
  ringColorIntensityPercent: 42,
  ringOpeningDiameterPercent: 50,
  ringThicknessPercent: 300,
  difficultySlope: 10,
  difficulty: 29.7,
  difficultyCurve: 'ease-out',
  slipperyPercent: 53,
  forceScale: 2,
  nextBallSizeIncreasePercent: 10,
  cameraZoomPercent: 47,
  arcPercent: 64,
  startingDiameterCm: 1,
  testSwipesPerSecond: 2.5,
};
