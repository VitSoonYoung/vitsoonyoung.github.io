import { ballColor, newBalls, skyBodies } from './chain.js';
import { rings } from './progress.js';
import * as THREE from './vendor/three.module.min.js';

export const designs = {
  satin: { edge: '#ee94bc', light: '#ffd1de', ink: '#582744', ghost: '#fff1f7', ball: '#f34250', ring: ['#ff91d3', '#8feafa', '#edbeff', '#ffda96'], style: 'smooth' },
  fuzz: { edge: '#64d9b5', light: '#c6ffe6', ink: '#194f4b', ghost: '#e3fff1', ball: '#a865de', ring: ['#fbb0e8', '#b8ffd9', '#fbd5f4'], style: 'beads' },
  orange: { edge: '#51aef5', light: '#a4ecff', ink: '#154373', ghost: '#e3faff', ball: '#ff761c', ring: ['#77eafe', '#b296ff'], style: 'braid' },
  tennis: { edge: '#a684eb', light: '#e1c9ff', ink: '#452674', ghost: '#f4e8ff', ball: '#b3d514', ring: ['#fa88df', '#9fc5ff', '#b98dff'], style: 'scallop' },
  soccer: { edge: '#ff9e7e', light: '#ffd1ad', ink: '#673426', ghost: '#ffeddb', ball: '#106164', ring: ['#ffbd61', '#fa86cf', '#ffe098'], style: 'flute' },
};
const ringColors = [designs.satin, designs.fuzz, designs.soccer, designs.orange, designs.tennis];
const newRingColors = {
  cushion: ['#75efbf', '#7ee0ff', '#b5ffe5'],
  crescent: ['#ff8f86', '#ffd28f', '#f599db'],
  spikes: ['#bd94fa', '#87dfff', '#bbaaf9'],
  triad: ['#ff92b4', '#ffcf9a', '#ffd4e8'],
  marquise: ['#89e7f9', '#72f4cb', '#e1fff6'],
  hex: ['#af92ff', '#93baff', '#e8bbfa'],
  cog: ['#ffc46a', '#ff9477', '#fff2b4'],
  ribbon: ['#f98cce', '#94d5ff', '#d5b4fb'],
  'double-rail': ['#78e5ee', '#8bb5ff', '#c4f8ff'],
  saucer: ['#ffe399', '#feeabf', '#ec96ae'],
  butterfly: ['#fa91be', '#c792f5', '#ffd8ef'],
  waffle: ['#e73752', '#ff7469', '#f34478', '#ffac9c'],
  lantern: ['#ff9b95', '#ffb77c', '#f6adf4'],
};
export const ringPalettes = rings.map(({ style }, i) => ({
  ring: newRingColors[style] ?? ringColors[i % ringColors.length].ring,
  style,
}));

const TAU = Math.PI * 2;
const BALL_GEOMETRY = new THREE.SphereGeometry(1, 96, 64);

const soccerPanels = makeSoccerPanels();
const ballMaps = new Map();

function makeSoccerPanels() {
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const vertices = geometry.attributes.position;
  const positions = [];
  const faces = [];
  const neighbors = [];
  for (let i = 0; i < vertices.count; i += 3) {
    const face = [];
    for (let j = 0; j < 3; j++) {
      const point = new THREE.Vector3().fromBufferAttribute(vertices, i + j);
      let index = positions.findIndex(position => position.distanceToSquared(point) < 1e-8);
      if (index < 0) {
        index = positions.push(point) - 1;
        neighbors.push(new Set());
      }
      face.push(index);
    }
    for (let j = 0; j < 3; j++) {
      neighbors[face[j]].add(face[(j + 1) % 3]);
      neighbors[face[j]].add(face[(j + 2) % 3]);
    }
    faces.push(face);
  }
  geometry.dispose();

  // Face intersections on the truncated icosahedron become seams on the sphere.
  const pentagons = positions.map((normal, index) => {
    const neighbor = positions[[...neighbors[index]][0]];
    const corner = normal.clone().lerp(neighbor, 1 / 3);
    return { plane: normal.clone().divideScalar(normal.dot(corner)), dark: true };
  });
  const hexagons = faces.map(([a, b, c]) => {
    const normal = positions[a].clone().add(positions[b]).add(positions[c]).normalize();
    return { plane: normal.clone().divideScalar(normal.dot(positions[a])), dark: false };
  });
  return [...pentagons, ...hexagons];
}

const tennisKind = kind => kind.startsWith('tennis');
const tennisSeam = phi => .55 * Math.sin(phi * 2 + .65);
const surfaceColors = kind => ballColor(kind).slice(1).match(/../g).map(channel => parseInt(channel, 16));
const beachPanels = [[255,218,100], [254,249,235], [243,115,130], [254,249,235], [83,188,234], [254,249,235]];
function surfaceMap(kind) {
  if (ballMaps.has(kind)) return ballMaps.get(kind);
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const context = canvas.getContext('2d');
  const data = context.createImageData(canvas.width, canvas.height);
  const seam = [248, 244, 212];
  const base = surfaceColors(kind);
  const darkPanels = newBalls[kind]?.panels ?? [17, 78, 77];
  for (let y = 0; y < canvas.height; y++) {
    const latitude = Math.PI * (0.5 - (y + 0.5) / canvas.height);
    const radial = Math.cos(latitude);
    const dy = Math.sin(latitude);
    for (let x = 0; x < canvas.width; x++) {
      const phi = TAU * (x + 0.5) / canvas.width;
      let color;
      if (tennisKind(kind)) {
        const blend = THREE.MathUtils.smoothstep(Math.abs(latitude - tennisSeam(phi)), 0.022, 0.035);
        color = seam.map((channel, i) => THREE.MathUtils.lerp(channel, base[i], blend));
      } else if (kind === 'basketball') {
        const distance = Math.min(Math.abs(latitude), Math.abs(Math.sin(phi) * radial),
          Math.abs(latitude - .85 * Math.cos(phi * 2)));
        const blend = THREE.MathUtils.smoothstep(distance, .015, .028);
        color = base.map(channel => THREE.MathUtils.lerp(55, channel, blend));
      } else if (kind === 'beachball') {
        const panel = phi * beachPanels.length / TAU;
        const blend = THREE.MathUtils.smoothstep(Math.abs(Math.sin(panel * Math.PI)) * radial, .01, .035);
        color = radial < .13 ? seam : beachPanels[Math.floor(panel)].map(channel => THREE.MathUtils.lerp(channel * .75, channel, blend));
      } else {
        const dx = -Math.cos(phi) * radial;
        const dz = Math.sin(phi) * radial;
        let max = -Infinity;
        let next = -Infinity;
        let dark = false;
        for (const panel of soccerPanels) {
          const distance = panel.plane.x * dx + panel.plane.y * dy + panel.plane.z * dz;
          if (distance > max) {
            next = max;
            max = distance;
            dark = panel.dark;
          } else if (distance > next) {
            next = distance;
          }
        }
        const blend = THREE.MathUtils.smoothstep(max - next, 0.0018, 0.012);
        const leather = dark ? darkPanels : base;
        color = leather.map((channel, i) => THREE.MathUtils.lerp([80, 68, 61][i], channel, blend));
      }
      const grain = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      const shade = (grain - Math.floor(grain) - 0.5) * 8;
      const offset = (y * canvas.width + x) * 4;
      data.data[offset] = color[0] + shade;
      data.data[offset + 1] = color[1] + shade;
      data.data[offset + 2] = color[2] + shade;
      data.data[offset + 3] = 255;
    }
  }
  context.putImageData(data, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  ballMaps.set(kind, texture);
  return texture;
}

const portraits = new Map();
export function ballPortrait(kind) {
  if (portraits.has(kind)) return portraits.get(kind);
  const source = surfaceMap(kind).image;
  const pixels = source.getContext('2d').getImageData(0, 0, source.width, source.height).data;
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 224;
  const ctx = canvas.getContext('2d');
  const portrait = ctx.createImageData(size, size);
  const sinTilt = Math.sin(.35);
  const cosTilt = Math.cos(.35);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + .5) * 2 / size - 1;
      const ny = 1 - (y + .5) * 2 / size;
      const radiusSquared = nx * nx + ny * ny;
      if (radiusSquared >= 1) continue;
      const nz = Math.sqrt(1 - radiusSquared);
      const latitude = Math.asin(ny * cosTilt - nz * sinTilt);
      const azimuth = Math.atan2(nz * cosTilt + ny * sinTilt, -nx) + .57;
      const u = Math.floor(azimuth / TAU * source.width + source.width) % source.width;
      const v = Math.floor((.5 - latitude / Math.PI) * source.height);
      const texel = (v * source.width + u) * 4;
      const offset = (y * size + x) * 4;
      const diffuse = .50 + .57 * Math.max(0, -.41 * nx + .50 * ny + .76 * nz);
      const gloss = Math.max(0, -.25 * nx + .33 * ny + .91 * nz) ** 52 * (tennisKind(kind) ? 12 : 62);
      for (let channel = 0; channel < 3; channel++) {
        portrait.data[offset + channel] = pixels[texel + channel] * diffuse + gloss;
      }
      portrait.data[offset + 3] = 255 * Math.min(1, (1 - Math.sqrt(radiusSquared)) * size / 2);
    }
  }
  ctx.putImageData(portrait, 0, 0);
  portraits.set(kind, canvas);
  return canvas;
}

function makeFur(kind, hex) {
  const count = 15600;
  const points = new Float32Array(count * 6);
  const colors = new Float32Array(count * 6);
  const base = new THREE.Color(hex);
  const seam = new THREE.Color('#efeacb');
  const normal = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const strandColor = new THREE.Color();
  const light = new THREE.Vector3(-0.6, 0.8, 0.42).normalize();
  let seed = 4033;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const phi = random() * TAU;
    const radial = Math.sqrt(1 - y * y);
    normal.set(-Math.cos(phi) * radial, y, Math.sin(phi) * radial);
    const isSeam = tennisKind(kind) && Math.abs(Math.asin(y) - tennisSeam(phi)) < 0.028;
    const length = (0.004 + 0.014 * random()) * (tennisKind(kind) ? 0.56 : 1);
    tip.copy(normal).multiplyScalar(1 + length);
    tip.x += (random() - 0.5) * length;
    tip.z += (random() - 0.5) * length;
    normal.toArray(points, i * 6);
    tip.toArray(points, i * 6 + 3);
    const value = 0.44 + 0.37 * Math.max(0, light.dot(normal)) + random() * 0.26;
    strandColor.copy(isSeam ? seam : base).multiplyScalar(value);
    strandColor.toArray(colors, i * 6);
    strandColor.multiplyScalar(1.32).toArray(colors, i * 6 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.69 });
  return new THREE.LineSegments(geometry, material);
}

const planetSurfaces = new Map();
const mapFiles = {Earth:'earth_daymap', Venus:'venus_atmosphere'};
export function planetSurface(kind) {
  if (!skyBodies.some(([name]) => name === kind)) return null;
  if (!planetSurfaces.has(kind)) {
    const image = new Image();
    image.src = new URL('./textures/' + (mapFiles[kind] ?? kind.toLowerCase()) + '.jpg', import.meta.url);
    planetSurfaces.set(kind, image);
  }
  return planetSurfaces.get(kind);
}

export const ringBands = {
  Saturn:[[1.22,1.52,'#afa28e',.72],[1.53,1.91,'#eedbb2',.94],[1.97,2.22,'#c9bdab',.8]],
  Uranus:[[1.58,1.60,'#bccbd2',.72],[1.82,1.86,'#d7e0e4',.8]],
  Neptune:[[1.6,1.62,'#a0a6ae',.46],[1.94,1.97,'#c1bdb8',.52]],
  Jupiter:[[1.35,1.39,'#c8b4a5',.36],[1.52,1.55,'#cebbaa',.32]]
};

// Keep the mirror atlas shared between the GPU material and canvas renderer.
let mirrorAtlas;
export function discoAtlas() {
  if (mirrorAtlas) return mirrorAtlas;
  mirrorAtlas = document.createElement('canvas');
  mirrorAtlas.width = 512;
  mirrorAtlas.height = 256;
  const ctx = mirrorAtlas.getContext('2d');
  ctx.fillStyle = '#516e91';
  ctx.fillRect(0, 0, 512, 256);
  const silver = ['#b7d8ef', '#e5f5ff', '#93bddc', '#ffffff', '#c8e7ff'];
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 32; x++) {
      const n = Math.sin(17*x + 37*y) * 43758.5453;
      ctx.fillStyle = silver[Math.floor((n - Math.floor(n))*silver.length)];
      ctx.fillRect(x*16+1,y*16+1,15,15);
      ctx.fillStyle = '#ffffff99';
      ctx.fillRect(x*16+1,y*16+1,15,1);
    }
  }
  return mirrorAtlas;
}

const squashAmount = {rubber:.07, tennis:.055, soccer:.045, gridiron:.045, pingpong:.025};

export function ballStretch(ball, centerDistance, radius) {
  const amount = ball.bonus ? 0 : squashAmount[ball.kind.split('-')[0]] ?? 0;
  const depth = Math.max(0, 1 - (centerDistance / radius) ** 2);
  return 1 + amount * depth ** 2;
}

export function makeBall(kind) {
  if (kind === 'disco') {
    const map = new THREE.CanvasTexture(discoAtlas());
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({
      map, emissiveMap: map, emissive: 0xcceaff, emissiveIntensity: .8, metalness: .72, roughness: .14, flatShading: true, envMapIntensity: 1.7
    });
    return new THREE.Mesh(new THREE.SphereGeometry(1,32,16), material);
  }
  const color = ballColor(kind);
  const ball = new THREE.Group();
  const patterned = tennisKind(kind) || kind.startsWith('soccer') || kind === 'basketball' || kind === 'beachball';
  const pearl = kind.startsWith('pearl');
  let map = patterned ? surfaceMap(kind) : null;
  if (kind === 'gridiron' || kind === 'marble') {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 512, 256);
    if (kind === 'gridiron') {
      ctx.fillStyle = '#fff2d4';
      for (const x of [42, 205]) ctx.fillRect(x, 0, 9, 256);
      ctx.fillRect(90, 105, 78, 4);
      for (let x = 94; x < 168; x += 11) ctx.fillRect(x, 98, 4, 17);
    } else {
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.moveTo(-10, i*52);
        ctx.bezierCurveTo(150, i*52+130, 220, i*52-125, 522, i*52);
        ctx.strokeStyle = i%2 ? '#ffe7ca' : '#198b96'; ctx.lineWidth = 10; ctx.stroke();
      }
    }
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
  }
  const planet = planetSurface(kind);
  if (planet) {
    map = new THREE.Texture(planet);
    if (planet.complete && planet.naturalWidth) map.needsUpdate = true;
    else planet.addEventListener("load", () => { map.needsUpdate = true; }, {once:true});
    map.colorSpace = THREE.SRGBColorSpace;
  }
  const material = new THREE.MeshPhysicalMaterial({
    emissive: kind === 'Sun' ? '#ff9100' : '#000000',
    emissiveIntensity: .48,
    color: map ? '#ffffff' : color, map,
    roughness: pearl || kind === 'marble' ? .18 : tennisKind(kind) ? .94 : kind === 'beachball' ? .28 : .54,
    clearcoat: pearl || kind === 'marble' ? .8 : kind === 'beachball' ? .55 : .08,
    iridescence: pearl ? .78 : 0, iridescenceIOR: 1.35,
    sheen: pearl ? .55 : 0, sheenColor: color
  });
  ball.add(new THREE.Mesh(BALL_GEOMETRY, material));
  for (const [inner, outer, color, opacity] of ringBands[kind] ?? []) {
    const band = new THREE.Mesh(new THREE.RingGeometry(inner,outer,128),
      new THREE.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
    band.rotation.x = Math.PI / 2;
    ball.add(band);
  }
  if (tennisKind(kind)) ball.add(makeFur(kind, color));
  return ball;
}

// Every style shares the same vertices so the surface can change shape in place.
export function profile(style, angle, section) {
  switch (style) {
    case 'cushion': {
      const corner = Math.sqrt(1 - Math.sin(2 * angle) ** 2 * .45);
      return .12 + .42 * (1 - corner);
    }
    case 'crescent': {
      const shoulder = .5 + .5 * Math.cos(angle + .26);
      return .069 + .176 * shoulder ** 1.6;
    }
    case 'spikes': {
      const tip = 1 - Math.acos(Math.cos(9 * angle)) / Math.PI;
      const outside = .67 + .33 * Math.cos(section);
      return .123 + .084 * tip ** 2 * outside;
    }
    case 'triad':
      return .094 + .17 * (.5 + .5 * Math.cos(3 * angle + .35)) ** 1.25;
    case 'marquise':
      return .09 + .174 * Math.abs(Math.cos(angle)) ** 3;
    case 'hex': {
      const edge = Math.acos(Math.cos(6 * angle)) / Math.PI;
      return .127 + .094 * (1 - edge) ** 1.2;
    }
    case 'cog':
      return .125 + .093 * THREE.MathUtils.smoothstep(Math.cos(10 * angle), -.2, .35);
    case 'ribbon':
      return .10 + .097 * (.5 + .5 * Math.cos(2 * section - 3 * angle)) ** 1.5;
    case 'double-rail':
      return .113 + .094 * Math.sin(section) ** 2;
    case 'saucer':
      return .096 + .128 * (.5 + .5 * Math.cos(section)) ** 5;
    case 'butterfly': {
      const wings = .5 + .5 * Math.cos(4 * angle - .65);
      return .084 + .171 * wings * (.73 + .27 * Math.cos(angle));
    }
    case 'waffle': {
      const tile = Math.cos(14 * angle) * Math.cos(4 * section);
      return .158 + .048 * THREE.MathUtils.smoothstep(tile, -.24, .66);
    }
    case 'lantern': {
      const lantern = (.5 + .5 * Math.cos(7 * angle + .29)) ** 1.4;
      return .097 + .157 * lantern * (.73 + .27 * Math.sin(section));
    }
    case 'petal': return .16 + .035 * Math.cos(5 * angle) + .025 * Math.cos(3 * section - 10 * angle);
    case 'lace': return .16 + .035 * Math.cos(18 * angle) + .03 * Math.cos(3 * section + 9 * angle);
    case 'crown': return .155 + .03 * Math.cos(16 * angle) + .025 * Math.cos(32 * angle - 3 * section);
    case 'beads': return .065 + .15 * Math.sqrt(.5 + .5 * Math.cos(20 * angle));
    case 'flute': return .15 + .033 * Math.cos(32 * angle);
    case 'braid': return .15 + .045 * Math.cos(2 * section - 12 * angle);
    case 'scallop': return .16 + .05 * Math.cos(8 * angle);
    default: return .147;
  }
}

// Increase the separation between pastel channels while preserving their hue.
export function deepenRingColor(color, strength) {
  const exponent = 1 + 2 * strength;
  return color.setRGB(color.r ** exponent, color.g ** exponent, color.b ** exponent);
}

export function ringHeightScale(opening, rest, progress) {
  const relaxed = 1 - .48 * THREE.MathUtils.smoothstep(progress, 0, 1);
  const extension = THREE.MathUtils.smoothstep(opening / rest, 1, 2.6);
  return relaxed * (1 - .20 * extension);
}

export function makeRing(palettes) {
  const segments = 160, sides = 20;
  const geometry = new THREE.BufferGeometry();
  const count = (segments + 1) * (sides + 1);
  const positions = new THREE.Float32BufferAttribute(count * 3, 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.Float32BufferAttribute(count * 3, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  const indices = [];
  const angles = Array.from({length: segments + 1}, (_, i) => i * TAU / segments);
  const sections = Array.from({length: sides + 1}, (_, i) => i * TAU / sides);
  const profiles = palettes.map(design => {
    const palette = design.ring.map(hex => new THREE.Color(hex));
    return angles.map(angle => {
      const hue = (angle / TAU % 1) * palette.length;
      const base = Math.floor(hue);
      return {
        color: palette[base].clone().lerp(palette[(base + 1) % palette.length], hue - base),
        radii: sections.map(section => profile(design.style, angle, section))
      };
    });
  });
  for (let i = 0; i < segments; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1;
    indices.push(a, a+1, b, b, a+1, b+1);
  }
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: .035, metalness: .08, transmission: .91,
    thickness: .08, ior: 1.33, clearcoat: 1, clearcoatRoughness: .02,
    iridescence: 1, iridescenceIOR: 1.36, iridescenceThicknessRange: [120, 650],
    envMapIntensity: 1.6
  }));
  mesh.frustumCulled = false;
  // Parametric coordinates stay attached to the tube as its shape morphs.
  const surface = [];
  for (const a of angles) for (const b of sections) surface.push(Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b));
  geometry.setAttribute('tileCoord', new THREE.Float32BufferAttribute(surface, 4));
  const warning = { value: 0 };
  const burn = { value: 0 }, clock = { value: 0 };
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.warningTint = warning;
    shader.uniforms.discoAmount = burn;
    shader.uniforms.discoTime = clock;
    shader.vertexShader = 'attribute vec4 tileCoord; varying vec4 vTile;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = tileCoord;');
    shader.fragmentShader = 'uniform float warningTint, discoAmount, discoTime; varying vec4 vTile;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      {
        vec2 uv = vec2(atan(vTile.y,vTile.x),atan(vTile.w,vTile.z)) / 6.2831853;
        vec2 tiles = (uv + vec2(discoTime*.115,discoTime*.045)) * vec2(64.,12.);
        vec2 cell = floor(tiles);
        vec2 edge = abs(fract(tiles)-.5);
        float face = 1.0-smoothstep(.39,.49,max(edge.x,edge.y));
        float phase = cell.x*.09817477 + discoTime*.84;
        vec3 silver = mix(vec3(.42,.64,.86), vec3(.88,.96,1.), .5+.5*cos(phase*3.+cell.y*.52));
        float highlight = pow(max(0.,cos(phase*4.-cell.y*.524)),22.);
        diffuseColor.rgb = mix(diffuseColor.rgb, silver*(.24+.76*face), discoAmount);
        totalEmissiveRadiance += discoAmount*face*(silver*1.35+vec3(2.6)*highlight);

      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.,.014,.039), warningTint);
      totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(.28,.003,.012), warningTint);`);
  };
  const tint = new THREE.Color();
  return { mesh, update(opening, y, wave, time, thickness, from, to, t, strength = .65, heat = 0, seconds = 0, warningTint = 0, heightScale = 1) {
    warning.value = warningTint;
    burn.value = heat;
    clock.value = seconds;
    mesh.material.transmission = (.91 - .47 * strength) * (1 - .96 * heat) * (1 - .75 * warningTint);
    mesh.material.iridescence = 1 - .999 * heat;
    mesh.material.metalness = .08 + .78 * heat;
    let k = 0;
    angles.forEach((angle, i) => {
      const a = profiles[from][i], b = profiles[to][i];
      deepenRingColor(tint.copy(a.color).lerp(b.color, t), strength);
      const height = y + wave * Math.sin(angle * 2 - time);
      const x = Math.cos(angle), z = Math.sin(angle);
      sections.forEach((section, j) => {
        const tube = thickness * THREE.MathUtils.lerp(a.radii[j], b.radii[j], t);
        const radius = opening + tube * (1 + Math.cos(section));
        positions.setXYZ(k, radius * x, height + tube * heightScale * Math.sin(section), radius * z);
        colors.setXYZ(k++, tint.r, tint.g, tint.b);
      });
    });
    positions.needsUpdate = colors.needsUpdate = true;
    geometry.computeVertexNormals();
  }};
}
