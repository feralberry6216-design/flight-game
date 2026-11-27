// world.js — the archipelago SkyCourier flies over: a procedural island
// chain with a runway, a lighthouse, drifting clouds and glowing rings.
// The terrain is one heightfield mesh, so the ground-height function the
// flight model uses is the same math that draws the hills.

import * as THREE from 'three';

// Deterministic pseudo-random helper so the islands look the same every run.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Island centres (x, z, radius, peak height). The main island holds the runway.
export const ISLANDS = [
  { x: 0, z: 0, r: 500, h: 30 },
  { x: 620, z: -480, r: 300, h: 60 },
  { x: -700, z: -350, r: 260, h: 38 },
  { x: 350, z: 620, r: 240, h: 30 },
  { x: -520, z: 620, r: 200, h: 52 },
  { x: 1050, z: 250, r: 180, h: 26 },
  { x: -1050, z: -50, r: 190, h: 22 },
];

export const RUNWAY = {
  x: 0, z: -40, length: 260, width: 26, heading: 0,
};

// The islands' raw height, before the runway flattening.
export function rawIslandHeight(x, z) {
  let h = 0;
  for (const isl of ISLANDS) {
    const dx = x - isl.x;
    const dz = z - isl.z;
    const d = Math.sqrt(dx * dx + dz * dz) / isl.r;
    if (d < 1) {
      const bump = Math.cos(d * Math.PI * 0.5);
      h = Math.max(h, bump * bump * isl.h);
    }
  }
  return h;
}

export function groundHeightAt(x, z) {
  const h = rawIslandHeight(x, z);
  // The runway sits in a flattened valley corridor, blended out over 30 m,
  // so the airfield reads as a grass strip instead of a cliff-side ledge.
  const rx = Math.abs(x - RUNWAY.x);
  const rz = Math.abs(z - RUNWAY.z);
  if (rx < RUNWAY.width / 2 + 30 && rz < RUNWAY.length / 2 + 30) {
    const flat = 2.0;
    const edge = Math.min(1, Math.min((RUNWAY.width / 2 + 30 - rx) / 30, (RUNWAY.length / 2 + 30 - rz) / 30));
    return h * (1 - edge) + flat * edge;
  }
  return h;
}

function islandColour(height, slope) {
  if (height < 1.5) return [0.1, 0.42, 0.6]; // sea floor, below the water
  if (height < 3.5) return [0.85, 0.76, 0.5]; // sand beach
  if (slope > 0.55) return [0.42, 0.38, 0.32]; // rock
  if (height > 30) return [0.35, 0.5, 0.3]; // high green
  return [0.3, 0.55, 0.28]; // low green
}

export function buildWorld(scene) {
  const world = { rings: [], clouds: [], runwayLights: [] };

  // Sky: a big gradient dome, plus a bright sun disc and a few clouds.
  const skyGeo = new THREE.SphereGeometry(4200, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      top: { value: new THREE.Color(0x2f7fc4) },
      mid: { value: new THREE.Color(0x9fd4ef) },
      bottom: { value: new THREE.Color(0xdff2fb) },
    },
    vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vPos; uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; void main(){ float t = normalize(vPos).y; vec3 c = t > 0.15 ? mix(mid, top, smoothstep(0.15, 0.75, t)) : mix(bottom, mid, smoothstep(-0.1, 0.15, t)); gl_FragColor = vec4(c, 1.0); }',
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(120, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }),
  );
  sun.position.set(1800, 1100, -2600);
  sun.lookAt(0, 0, 0);
  scene.add(sun);

  // Sea: one large plane with gentle animated normals faked by opacity bands.
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x1e6f9e, roughness: 0.25, metalness: 0.35 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = 0;
  scene.add(sea);

  // Terrain: a 160x160 heightfield over the island chain, vertex-coloured.
  const SIZE = 3400;
  const SEG = 150;
  const terrainGeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colours = new Float32Array(posAttr.count * 3);
  const shadeRand = mulberry32(777);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = groundHeightAt(x, z);
    // Below sea level the mesh sinks under the sea plane, so the water shows.
    posAttr.setY(i, h < 1.5 ? -2 : h);
    // Colour from the raw island height, not the flattened one: the
    // airfield valley is grass, and sand only appears at the shoreline.
    const hRaw = rawIslandHeight(x, z);
    const h2 = rawIslandHeight(x + 8, z);
    const slope = Math.abs(h2 - hRaw) / 8;
    const [r, g, b] = islandColour(hRaw, slope);
    // A little per-vertex shade variation so the hills do not read as flat bands.
    const v = 0.9 + shadeRand() * 0.2;
    colours[i * 3] = r * v;
    colours[i * 3 + 1] = g * v;
    colours[i * 3 + 2] = b * v;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
  );
  scene.add(terrain);

  // Runway: dark asphalt strip with white centre dashes and threshold bars.
  const runwayGroup = new THREE.Group();
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(RUNWAY.width, 0.4, RUNWAY.length),
    new THREE.MeshStandardMaterial({ color: 0x2e3138, roughness: 0.9 }),
  );
  strip.position.set(RUNWAY.x, 2.1, RUNWAY.z);
  runwayGroup.add(strip);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let d = -110; d <= 110; d += 24) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.15, 10), dashMat);
    dash.position.set(RUNWAY.x, 2.35, RUNWAY.z + d);
    runwayGroup.add(dash);
  }
  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(RUNWAY.width - 4, 0.15, 4), dashMat);
    bar.position.set(RUNWAY.x, 2.35, RUNWAY.z + side * (RUNWAY.length / 2 - 8));
    runwayGroup.add(bar);
  }
  scene.add(runwayGroup);
  // Runway edge lights, small glowing posts.
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd23e });
  for (let d = -120; d <= 120; d += 30) {
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), lightMat);
      lamp.position.set(RUNWAY.x + side * (RUNWAY.width / 2 + 2), 2.6, RUNWAY.z + d);
      scene.add(lamp);
      world.runwayLights.push(lamp);
    }
  }

  // Lighthouse on the main island's northern point.
  const lighthouse = new THREE.Group();
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(4, 5.5, 34, 12),
    new THREE.MeshStandardMaterial({ color: 0xf5f2ea, roughness: 0.7 }),
  );
  tower.position.y = 17;
  lighthouse.add(tower);
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(4.4, 4.6, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xd43d2a, roughness: 0.7 }),
  );
  band.position.y = 22;
  lighthouse.add(band);
  const lampRoom = new THREE.Mesh(
    new THREE.CylinderGeometry(3, 3, 5, 12),
    new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4, metalness: 0.5 }),
  );
  lampRoom.position.y = 36;
  lighthouse.add(lampRoom);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff0a0 }),
  );
  beacon.position.y = 36;
  lighthouse.add(beacon);
  lighthouse.position.set(150, groundHeightAt(150, -330), -330);
  scene.add(lighthouse);
  world.beacon = beacon;

  // Clouds: clusters of white flattened spheres, drifting slowly.
  // Unlit white so they read as bright clouds against the sky, not grey lumps.
  const rand = mulberry32(20261126);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
  for (let c = 0; c < 26; c++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(rand() * 3);
    for (let p = 0; p < puffs; p++) {
      const r = 14 + rand() * 22;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat);
      puff.scale.y = 0.45;
      puff.position.set((rand() - 0.5) * 70, (rand() - 0.5) * 8, (rand() - 0.5) * 40);
      cloud.add(puff);
    }
    const angle = rand() * Math.PI * 2;
    const dist = 500 + rand() * 1400;
    cloud.position.set(Math.cos(angle) * dist, 180 + rand() * 160, Math.sin(angle) * dist);
    scene.add(cloud);
    world.clouds.push(cloud);
  }

  // Fog and light: soft haze, a warm sun and a cool ambient lift.
  scene.fog = new THREE.Fog(0xcfe8f5, 900, 4200);
  const sunLight = new THREE.DirectionalLight(0xfff2d8, 2.4);
  sunLight.position.set(1500, 1200, -800);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0xbfd9e8, 0.9));
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x3d6b3a, 0.7);
  scene.add(hemi);

  return world;
}

// A ring the plane flies through: a glowing torus plus a point light halo.
// Rings are created by missions.js and added to the scene; this factory
// only builds the mesh so the look stays in one place.
export function buildRingMesh(innerRadius = 11) {
  const group = new THREE.Group();
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(innerRadius, 1.3, 12, 40),
    new THREE.MeshStandardMaterial({ color: 0xffd23e, emissive: 0xaa7700, emissiveIntensity: 0.9, roughness: 0.3 }),
  );
  group.add(torus);
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(innerRadius, 0.4, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0xfff6c9 }),
  );
  group.add(inner);
  // A small floating beacon above the ring so it reads from far away.
  const beacon = new THREE.Mesh(
    new THREE.ConeGeometry(3, 9, 4),
    new THREE.MeshBasicMaterial({ color: 0xffd23e }),
  );
  beacon.position.y = innerRadius + 14;
  beacon.rotation.x = Math.PI;
  group.add(beacon);
  group.userData.beacon = beacon;
  return group;
}

export function updateWorld(world, t, dt) {
  for (const cloud of world.clouds) {
    cloud.position.x += dt * 3.5;
    if (cloud.position.x > 2000) cloud.position.x = -2000;
  }
  if (world.beacon) {
    const s = 1 + Math.sin(t * 2.2) * 0.25;
    world.beacon.scale.set(s, s, s);
  }
}
