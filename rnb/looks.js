import * as THREE from 'three';

export const designs = {
  satin: { edge: '#ee94bc', light: '#ffd1de', ink: '#582744', ghost: '#fff1f7', ball: '#f34250', ring: ['#ff91d3', '#8feafa', '#edbeff', '#ffda96'], style: 'smooth' },
  fuzz: { edge: '#64d9b5', light: '#c6ffe6', ink: '#194f4b', ghost: '#e3fff1', ball: '#a865de', ring: ['#fbb0e8', '#b8ffd9', '#fbd5f4'], style: 'beads' },
  orange: { edge: '#51aef5', light: '#a4ecff', ink: '#154373', ghost: '#e3faff', ball: '#ff761c', ring: ['#77eafe', '#b296ff'], style: 'braid' },
  tennis: { edge: '#a684eb', light: '#e1c9ff', ink: '#452674', ghost: '#f4e8ff', ball: '#b3d514', ring: ['#fa88df', '#9fc5ff', '#b98dff'], style: 'scallop' },
  soccer: { edge: '#ff9e7e', light: '#ffd1ad', ink: '#673426', ghost: '#ffeddb', ball: '#106164', ring: ['#ffbd61', '#fa86cf', '#ffe098'], style: 'flute' },
};

const TAU = Math.PI * 2;
const BALL_GEOMETRY = new THREE.SphereGeometry(1, 96, 64);
const BEAD_GEOMETRY = new THREE.SphereGeometry(1, 20, 14);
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

function surfaceMap(kind) {
  if (ballMaps.has(kind)) return ballMaps.get(kind);
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const context = canvas.getContext('2d');
  const data = context.createImageData(canvas.width, canvas.height);
  const seam = [248, 244, 212];
  for (let y = 0; y < canvas.height; y++) {
    const latitude = Math.PI * (0.5 - (y + 0.5) / canvas.height);
    const radial = Math.cos(latitude);
    const dy = Math.sin(latitude);
    for (let x = 0; x < canvas.width; x++) {
      const phi = TAU * (x + 0.5) / canvas.width;
      let color;
      if (kind === 'tennis') {
        const curve = 0.55 * Math.sin(phi * 2 + 0.65);
        const blend = THREE.MathUtils.smoothstep(Math.abs(latitude - curve), 0.022, 0.035);
        color = seam.map((channel, i) => THREE.MathUtils.lerp(channel, [179, 213, 27][i], blend));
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
        const leather = dark ? [17, 78, 77] : [239, 226, 198];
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
    const isSeam = kind === 'tennis' && Math.abs(Math.asin(y) - 0.55 * Math.sin(phi * 2 + 0.65)) < 0.028;
    const length = (0.004 + 0.014 * random()) * (kind === 'tennis' ? 0.56 : 1);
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

export function makeBall(kind) {
  const design = designs[kind];
  const ball = new THREE.Group();
  const sports = kind === 'tennis' || kind === 'soccer';
  const fur = kind === 'tennis' || kind === 'fuzz';
  const material = new THREE.MeshPhysicalMaterial({
    color: sports ? '#ffffff' : design.ball,
    map: sports ? surfaceMap(kind) : null,
    roughness: fur ? 0.96 : kind === 'soccer' ? 0.52 : 0.37,
    clearcoat: fur ? 0 : 0.15,
    clearcoatRoughness: 0.43,
    sheen: fur ? 0.8 : 0,
    sheenColor: design.ball,
    sheenRoughness: 0.94,
  });
  ball.add(new THREE.Mesh(BALL_GEOMETRY, material));
  if (fur) ball.add(makeFur(kind, design.ball));
  return ball;
}

function bubbleMaterial(color, vertexColors = false) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color).multiplyScalar(0.54), vertexColors, roughness: 0.2, metalness: 0.14,
    transmission: 0.67, thickness: 0.24, ior: 1.38,
    clearcoat: 0.64, clearcoatRoughness: 0.14,
    iridescence: 0.83, iridescenceIOR: 1.34,
    iridescenceThicknessRange: [135, 485],
    envMapIntensity: 0.68,
  });
}

function makeTube(colors, style, phase = 0) {
  const segments = 104;
  const sides = 18;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array((segments + 1) * (sides + 1) * 3);
  const shades = new Float32Array(positions.length);
  const indices = [];
  const color = new THREE.Color();
  for (let i = 0; i <= segments; i++) {
    const hue = ((i / segments + phase * 0.13) % 1) * colors.length;
    const index = Math.floor(hue);
    color.copy(colors[index]).lerp(colors[(index + 1) % colors.length], hue - index);
    for (let j = 0; j <= sides; j++) {
      const vertex = i * (sides + 1) + j;
      color.toArray(shades, vertex * 3);
      if (i < segments && j < sides) {
        const next = vertex + sides + 1;
        indices.push(vertex, vertex + 1, next, next, vertex + 1, next + 1);
      }
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  geometry.setIndex(indices);

  const mesh = new THREE.Mesh(geometry, bubbleMaterial('#ffffff', true));
  mesh.frustumCulled = false;
  const angles = Array.from({ length: segments + 1 }, (_, i) => i / segments * TAU);
  const crossSection = Array.from({ length: sides + 1 }, (_, i) => i / sides * TAU);
  return {
    mesh,
    update(opening, y, wave, phaseTime, thickness) {
      let offset = 0;
      for (const angle of angles) {
        const twist = angle * 6 + phase;
        const rib = style === 'flute' ? 0.017 * Math.cos(angle * 36) : 0;
        const lobe = style === 'scallop' ? 0.044 * (1 + Math.cos(angle * 8)) : 0;
        const tube = (style === 'braid' ? 0.103 : style === 'beads' ? 0.069 : 0.147 + rib + lobe) * thickness;
        const major = opening + tube + (style === 'braid' ? 0.071 * thickness * (1 + Math.cos(twist)) : 0);
        const height = y + wave * Math.sin(angle * 2 - phaseTime) + (style === 'braid' ? 0.071 * thickness * Math.sin(twist) : 0);
        const x = Math.cos(angle);
        const z = Math.sin(angle);
        for (const section of crossSection) {
          const radius = major + tube * Math.cos(section);
          positions[offset++] = radius * x;
          positions[offset++] = height + tube * Math.sin(section);
          positions[offset++] = radius * z;
        }
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.computeVertexNormals();
      // Join the averaged normals at the duplicated loop and cross-section seams.
      const normals = geometry.attributes.normal;
      const from = new THREE.Vector3();
      const to = new THREE.Vector3();
      const join = (first, last) => {
        from.fromBufferAttribute(normals, first);
        to.fromBufferAttribute(normals, last);
        from.add(to).normalize();
        normals.setXYZ(first, from.x, from.y, from.z);
        normals.setXYZ(last, from.x, from.y, from.z);
      };
      for (let i = 0; i <= segments; i++) join(i * (sides + 1), i * (sides + 1) + sides);
      for (let j = 0; j <= sides; j++) join(j, segments * (sides + 1) + j);
      normals.needsUpdate = true;
    },
  };
}

export function makeRing(design) {
  const group = new THREE.Group();
  const colors = design.ring.map(hex => new THREE.Color(hex));
  const tubes = design.style === 'braid'
    ? [makeTube(colors, 'braid'), makeTube([...colors].reverse(), 'braid', Math.PI)]
    : [makeTube(colors, design.style)];
  group.add(...tubes.map(tube => tube.mesh));
  const beads = [];
  if (design.style === 'beads') {
    const materials = design.ring.map(color => bubbleMaterial(color));
    for (let i = 0; i < 22; i++) {
      const bead = new THREE.Mesh(BEAD_GEOMETRY, materials[i % materials.length]);
      group.add(bead);
      beads.push(bead);
    }
  }
  return {
    group,
    update(opening, y, wave, time, thickness) {
      for (const tube of tubes) tube.update(opening, y, wave, time, thickness);
      const beadRadius = Math.min(0.24, (opening + 0.16) * 0.153) * thickness;
      beads.forEach((bead, i) => {
        const angle = i / beads.length * TAU;
        const major = opening + beadRadius;
        bead.scale.setScalar(beadRadius);
        bead.position.set(Math.cos(angle) * major, y + wave * Math.sin(angle * 2 - time), Math.sin(angle) * major);
      });
    },
  };
}
