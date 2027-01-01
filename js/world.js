// Open-world original fantasy-island 3D environment with terrain, river, landmarks & collectibles
import { WORLD_LANDMARKS } from './data.js';
import { createGrassTexture, createStoneTexture, createGlowTexture } from './textures.js';

export const WATER_LEVEL = -1.25;
export const WORLD_RADIUS = 88;

// Deterministic smooth terrain height query shared by mesh, props & physics
export function getTerrainHeight(x, z) {
  let h =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 2.2 +
    Math.sin(x * 0.019 + 1.1) * Math.sin(z * 0.021 - 0.6) * 3.4 +
    Math.cos((x + z) * 0.032) * 1.1;

  // Flatten central meadow spawn (0, 18)
  const dSpawn = Math.hypot(x - 0, z - 18);
  if (dSpawn < 18) {
    const t = Math.max(0, 1 - dSpawn / 18);
    h = h * (1 - t * t * 0.85) + 0.35 * (t * t * 0.85);
  }

  // Elevated Ancient Seal plateau (0, -22)
  const dStatue = Math.hypot(x - 0, z + 22);
  if (dStatue < 18) {
    const t = Math.max(0, 1 - dStatue / 18);
    const plateau = 3.2;
    h = h * (1 - smoothstep(t)) + plateau * smoothstep(t);
  }

  // Windmill cliff east (46, -12)
  const dMill = Math.hypot(x - 46, z + 12);
  if (dMill < 22) {
    const t = Math.max(0, 1 - dMill / 22);
    h = h * (1 - smoothstep(t) * 0.9) + 9.2 * smoothstep(t);
  }

  // Ancient ruins plateau north-west (-38, -56)
  const dRuins = Math.hypot(x + 38, z + 56);
  if (dRuins < 24) {
    const t = Math.max(0, 1 - dRuins / 24);
    h = h * (1 - smoothstep(t) * 0.85) + 4.4 * smoothstep(t);
  }

  // Winding turquoise river / lake on the west-south
  const riverCenterX = -22 + Math.sin(z * 0.045) * 11;
  const distRiver = Math.abs(x - riverCenterX);
  const lakeDist = Math.hypot(x + 42, z - 24);
  if (distRiver < 10.5 && z > -55 && z < 65) {
    const carve = Math.cos((distRiver / 10.5) * Math.PI * 0.5);
    h -= carve * carve * 4.8;
  }
  if (lakeDist < 20) {
    const carve = Math.max(0, 1 - lakeDist / 20);
    h -= smoothstep(carve) * 4.5;
  }

  // Outer mountain rim
  const distEdge = Math.hypot(x, z);
  if (distEdge > 74) {
    const rim = (distEdge - 74) / 36;
    h += rim * rim * 34 + Math.sin(Math.atan2(z, x) * 9) * rim * 8;
  }

  return h;
}

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function buildWorld(THREE, scene, toonGrad, savedState) {
  const grassTex = createGrassTexture(THREE);
  const stoneTex = createStoneTexture(THREE);
  const glowTex = createGlowTexture(THREE, 'rgba(130,255,222,1)', 'rgba(52,212,168,0)');
  const goldGlowTex = createGlowTexture(THREE, 'rgba(255,236,155,1)', 'rgba(242,189,78,0)');

  const interactables = [];
  const oculi = [];
  const chests = [];
  const waypoints = [];
  const updrafts = [];
  const animated = {
    windmillBlades: null,
    water: null,
    clouds: [],
    dandelions: null,
    skySanctum: null,
    sunMesh: null,
    moonMesh: null,
    statueOrb: null,
    fireParticles: [],
    titleIslands: null,
    windPillars: [],
  };

  // === TERRAIN MESH ===
  const seg = 110;
  const size = 240;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0x7ccf62);
  const cHigh = new THREE.Color(0x9fd670);
  const cSand = new THREE.Color(0xe6d3a3);
  const cCliff = new THREE.Color(0x8c877c);
  const cSnow = new THREE.Color(0xf2f7fc);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const dEdge = Math.hypot(x, z);
    if (y < WATER_LEVEL + 0.65) {
      tmp.copy(cSand);
    } else if (y > 22 && dEdge > 78) {
      tmp.copy(cSnow);
    } else if (y > 10.5 && dEdge > 68) {
      tmp.copy(cCliff);
    } else if (y > 5.5) {
      tmp.copy(cGrass).lerp(cHigh, Math.min(1, (y - 5.5) / 6));
    } else {
      tmp.copy(cGrass);
    }

    // Dirt road leading from spawn (0, 18) to statue (0, -22) and windmill
    if (Math.abs(x) < 2.8 && z > -20 && z < 24) {
      tmp.lerp(new THREE.Color(0xdcc89f), 0.55);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrainMat = new THREE.MeshToonMaterial({
    map: grassTex,
    vertexColors: true,
    gradientMap: toonGrad,
  });
  const terrain = new THREE.Mesh(geo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // === TURQUOISE WATER ===
  const waterGeo = new THREE.PlaneGeometry(200, 200, 32, 32);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x3ec8d9,
    emissive: 0x165f75,
    emissiveIntensity: 0.25,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.78,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER_LEVEL;
  scene.add(water);
  animated.water = water;

  // === SKY DOME, SUN, MOON & DISTANT FLOATING ISLE ===
  const skyGeo = new THREE.SphereGeometry(200, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x4b93e6) },
      midColor: { value: new THREE.Color(0x9bd2ff) },
      bottomColor: { value: new THREE.Color(0xeef6ff) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(bottomColor, midColor, smoothstep(-0.08, 0.25, h));
        col = mix(col, topColor, smoothstep(0.22, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  // Sun disc
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(9, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff5cc })
  );
  scene.add(sunMesh);
  animated.sunMesh = sunMesh;

  // Moon disc
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(6.5, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xe6efff })
  );
  scene.add(moonMesh);
  animated.moonMesh = moonMesh;

  // Floating Sky Island (Đảo Thiên Quang silhouette high above the northern peaks!)
  const skySanctum = new THREE.Group();
  const islBase = new THREE.Mesh(
    new THREE.ConeGeometry(14, 10, 7),
    new THREE.MeshBasicMaterial({ color: 0xdcebf7, transparent: true, opacity: 0.72 })
  );
  islBase.rotation.x = Math.PI;
  skySanctum.add(islBase);
  const islSpire = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 2.2, 13, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 })
  );
  islSpire.position.y = 8;
  skySanctum.add(islSpire);
  skySanctum.position.set(-45, 92, -135);
  scene.add(skySanctum);
  animated.skySanctum = skySanctum;

  // Three original floating isles form the panoramic title-screen vista.
  // They are decorative and are hidden when the player enters the main world.
  const titleIslands = new THREE.Group();
  titleIslands.name = 'ThreeIsleTitlePanorama';
  const islandPalettes = [0x85bd71, 0x78b9a4, 0x9bc77a];
  const islandSpecs = [
    { x: -43, y: 15, z: -76, s: 0.86 },
    { x: 0, y: 21, z: -88, s: 1.12 },
    { x: 45, y: 13, z: -73, s: 0.92 },
  ];
  for (let islandIndex = 0; islandIndex < islandSpecs.length; islandIndex += 1) {
    const spec = islandSpecs[islandIndex];
    const scale = spec.s;
    const isle = new THREE.Group();
    isle.position.set(spec.x, spec.y, spec.z);
    isle.scale.setScalar(scale);

    const rock = new THREE.Mesh(
      new THREE.ConeGeometry(9.6, 13, 8),
      new THREE.MeshToonMaterial({ color: 0x777f7e, gradientMap: toonGrad }),
    );
    rock.rotation.x = Math.PI;
    rock.position.y = -6.2;
    rock.castShadow = true;
    isle.add(rock);

    const shelf = new THREE.Mesh(
      new THREE.CylinderGeometry(9.2, 10.1, 1.3, 9),
      new THREE.MeshToonMaterial({ color: islandPalettes[islandIndex], gradientMap: toonGrad }),
    );
    shelf.position.y = -0.35;
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    isle.add(shelf);

    const grassTop = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.1, 0.34, 9),
      new THREE.MeshToonMaterial({ color: islandPalettes[islandIndex], gradientMap: toonGrad }),
    );
    grassTop.position.y = 0.48;
    isle.add(grassTop);

    // Small original landmark silhouettes make each island distinct at a distance.
    const obelisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.52, 3.4, 6),
      new THREE.MeshToonMaterial({ color: 0xc9c4b2, gradientMap: toonGrad }),
    );
    obelisk.position.set(islandIndex === 1 ? -1.3 : 1.4, 2.1, -0.8);
    isle.add(obelisk);

    for (let treeIndex = 0; treeIndex < 3; treeIndex += 1) {
      const side = treeIndex - 1;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.17, 1.0, 6),
        new THREE.MeshToonMaterial({ color: 0x775139, gradientMap: toonGrad }),
      );
      trunk.position.set(side * 2.2, 1.08, 2.2 + (treeIndex % 2) * 0.7);
      isle.add(trunk);
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(0.9, 2.4, 7),
        new THREE.MeshToonMaterial({ color: treeIndex % 2 ? 0x438d58 : 0x5ca965, gradientMap: toonGrad }),
      );
      crown.position.set(trunk.position.x, 2.55, trunk.position.z);
      isle.add(crown);
    }
    titleIslands.add(isle);
  }
  scene.add(titleIslands);
  animated.titleIslands = titleIslands;

  // Fluffy Stylized Clouds
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
  for (let i = 0; i < 18; i++) {
    const cg = new THREE.Group();
    const puffs = 3 + Math.floor(Math.random() * 3);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(5 + Math.random() * 4.5, 10, 8), cloudMat);
      m.position.set((p - puffs / 2) * 5.2, Math.random() * 2.2, (Math.random() - 0.5) * 3.5);
      m.scale.set(1.3, 0.72, 1.0);
      cg.add(m);
    }
    const angle = (i / 18) * Math.PI * 2;
    const rad = 55 + Math.random() * 75;
    cg.position.set(Math.cos(angle) * rad, 38 + Math.random() * 22, Math.sin(angle) * rad);
    cg.userData = { speed: 0.6 + Math.random() * 0.8, angle, rad };
    scene.add(cg);
    animated.clouds.push(cg);
  }

  // === MATERIALS ===
  const stoneMat = new THREE.MeshToonMaterial({ map: stoneTex, color: 0xe6e0d2, gradientMap: toonGrad });
  const darkStoneMat = new THREE.MeshToonMaterial({ color: 0x7b7870, gradientMap: toonGrad });
  const woodMat = new THREE.MeshToonMaterial({ color: 0x875c38, gradientMap: toonGrad });
  const roofMat = new THREE.MeshToonMaterial({ color: 0x5c362e, gradientMap: toonGrad });
  const goldMat = new THREE.MeshToonMaterial({ color: 0xf2c95d, emissive: 0x593d07, emissiveIntensity: 0.25, gradientMap: toonGrad });

  // === ANCIENT WIND SEAL MONUMENT (Trụ Cổ Phong Ấn) ===
  const statueGroup = new THREE.Group();
  const sy = getTerrainHeight(0, -22);
  statueGroup.position.set(0, sy, -22);

  const dais1 = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.4, 0.8, 12), stoneMat);
  dais1.position.y = 0.4;
  dais1.receiveShadow = true;
  statueGroup.add(dais1);

  const dais2 = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.4, 0.7, 10), stoneMat);
  dais2.position.y = 1.1;
  statueGroup.add(dais2);

  // Carved glowing Anemo pedestal + floating winged deity silhouette
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.8, 3.6, 8), stoneMat);
  plinth.position.y = 3.2;
  plinth.castShadow = true;
  statueGroup.add(plinth);

  const body = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.4, 8), stoneMat);
  body.position.y = 6.2;
  body.castShadow = true;
  statueGroup.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 12), stoneMat);
  head.position.y = 8.1;
  statueGroup.add(head);

  // Sweeping stone wings
  const wingGeo = new THREE.BoxGeometry(3.6, 1.2, 0.25);
  const leftWing = new THREE.Mesh(wingGeo, stoneMat);
  leftWing.position.set(-2.2, 6.7, -0.35);
  leftWing.rotation.z = 0.45;
  leftWing.castShadow = true;
  statueGroup.add(leftWing);
  const rightWing = leftWing.clone();
  rightWing.position.x = 2.2;
  rightWing.rotation.z = -0.45;
  statueGroup.add(rightWing);

  // Radiant Anemo Orb held in front
  const statueOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.68, 0),
    new THREE.MeshBasicMaterial({ color: 0x61ffd2 })
  );
  statueOrb.position.set(0, 6.4, 1.25);
  statueGroup.add(statueOrb);
  animated.statueOrb = statueOrb;

  const orbSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.9 }));
  orbSprite.scale.set(4.5, 4.5, 1);
  statueOrb.add(orbSprite);

  const statueLight = new THREE.PointLight(0x34d4a8, 2.2, 22);
  statueLight.position.set(0, 6.4, 1.5);
  statueGroup.add(statueLight);

  scene.add(statueGroup);
  interactables.push({
    type: 'statue',
    id: 'statue_wind',
    name: 'Trụ Cổ Phong Ấn',
    x: 0,
    y: sy + 1.5,
    z: -22,
    radius: 5.5,
  });

  // === STONE BRIDGE ACROSS THE RIVER ===
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(-20.5, WATER_LEVEL + 2.1, -6);
  bridgeGroup.rotation.y = 0.12;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(19, 0.7, 5.2), stoneMat);
  deck.receiveShadow = true;
  deck.castShadow = true;
  bridgeGroup.add(deck);
  for (const side of [-2.4, 2.4]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(19, 0.9, 0.45), stoneMat);
    rail.position.set(0, 0.75, side);
    bridgeGroup.add(rail);
    for (let px = -8; px <= 8; px += 4) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, 0.7), darkStoneMat);
      post.position.set(px, 0.85, side);
      bridgeGroup.add(post);
    }
  }
  for (const px of [-5, 5]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 5.2, 8), darkStoneMat);
    pillar.position.set(px, -2.5, 0);
    bridgeGroup.add(pillar);
  }
  scene.add(bridgeGroup);

  // === WINDMILL LANDMARK (Phong Xa) ===
  const millGroup = new THREE.Group();
  const my = getTerrainHeight(46, -12);
  millGroup.position.set(46, my - 0.5, -12);
  millGroup.rotation.y = -0.65;

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, 15.5, 10), stoneMat);
  tower.position.y = 7.75;
  tower.castShadow = true;
  tower.receiveShadow = true;
  millGroup.add(tower);

  const millRoof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 4.6, 10), roofMat);
  millRoof.position.y = 17.6;
  millRoof.castShadow = true;
  millGroup.add(millRoof);

  const millDoor = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.1, 0.6), woodMat);
  millDoor.position.set(0, 1.6, 4.0);
  millGroup.add(millDoor);

  const bladesPivot = new THREE.Group();
  bladesPivot.position.set(0, 14.0, 3.1);
  const sailMat = new THREE.MeshToonMaterial({ color: 0xfaf3e3, gradientMap: toonGrad, side: THREE.DoubleSide });
  for (let b = 0; b < 4; b++) {
    const arm = new THREE.Group();
    arm.rotation.z = (b * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 9.2, 0.25), woodMat);
    spar.position.y = 4.6;
    arm.add(spar);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 6.8), sailMat);
    sail.position.set(1.15, 5.4, 0.14);
    arm.add(sail);
    bladesPivot.add(arm);
  }
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 10), woodMat);
  bladesPivot.add(hub);
  millGroup.add(bladesPivot);
  animated.windmillBlades = bladesPivot;
  scene.add(millGroup);

  // === ANCIENT RUIN ARCHES (Di Tích Cổ Bắc) ===
  const ruinsGroup = new THREE.Group();
  const ry = getTerrainHeight(-38, -56);
  ruinsGroup.position.set(-38, ry - 0.3, -56);

  const floorSlab = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.2, 0.6, 12), stoneMat);
  floorSlab.receiveShadow = true;
  ruinsGroup.add(floorSlab);

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const h = i % 2 === 0 ? 7.8 : 5.2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, h, 8), stoneMat);
    col.position.set(Math.cos(ang) * 9.5, h / 2, Math.sin(ang) * 9.5);
    col.castShadow = true;
    ruinsGroup.add(col);
  }
  // Grand broken archway
  const arch = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.85, 8, 18, Math.PI), stoneMat);
  arch.position.set(0, 6.2, -5.5);
  arch.castShadow = true;
  ruinsGroup.add(arch);
  scene.add(ruinsGroup);

  // Small arch near spawn path
  const entryArch = new THREE.Group();
  const ey = getTerrainHeight(0, 3);
  entryArch.position.set(0, ey - 0.2, 3);
  for (const sx of [-4.2, 4.2]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 1.1), stoneMat);
    p.position.set(sx, 3.1, 0);
    p.castShadow = true;
    entryArch.add(p);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.0, 1.4), stoneMat);
  lintel.position.set(0, 6.4, 0);
  entryArch.add(lintel);
  scene.add(entryArch);

  // === CAMPFIRE & COOKING POT (Nấu ăn hồi máu) ===
  const campX = 9;
  const campZ = 15;
  const campY = getTerrainHeight(campX, campZ);
  const camp = new THREE.Group();
  camp.position.set(campX, campY, campZ);
  for (let i = 0; i < 6; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32), darkStoneMat);
    rock.position.set(Math.cos((i / 6) * Math.PI * 2) * 0.9, 0.15, Math.sin((i / 6) * Math.PI * 2) * 0.9);
    camp.add(rock);
  }
  const pot = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.6), darkStoneMat);
  pot.position.y = 0.85;
  camp.add(pot);
  const fire = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.1, 6),
    new THREE.MeshBasicMaterial({ color: 0xff7b29 })
  );
  fire.position.y = 0.55;
  camp.add(fire);
  animated.fireParticles.push(fire);
  const fireLight = new THREE.PointLight(0xff8c42, 1.8, 12);
  fireLight.position.y = 1.4;
  camp.add(fireLight);
  scene.add(camp);
  interactables.push({
    type: 'cook',
    id: 'campfire_main',
    name: 'Nồi Nấu Ăn (Hồi HP)',
    x: campX,
    y: campY + 0.5,
    z: campZ,
    radius: 3.6,
  });

  // === TELEPORT WAYPOINTS ===
  for (const lm of WORLD_LANDMARKS) {
    if (lm.type !== 'waypoint') continue;
    const wy = getTerrainHeight(lm.x, lm.z);
    const unlocked = savedState.unlockedWaypoints.includes(lm.id);
    const wpGroup = new THREE.Group();
    wpGroup.position.set(lm.x, wy, lm.z);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 0.5, 6), stoneMat);
    base.position.y = 0.25;
    wpGroup.add(base);

    const spire = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.75, 0),
      new THREE.MeshBasicMaterial({ color: unlocked ? 0x45e8ff : 0xff5a5a })
    );
    spire.position.y = 2.6;
    spire.scale.set(0.65, 1.85, 0.65);
    wpGroup.add(spire);

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: unlocked ? glowTex : goldGlowTex,
        color: unlocked ? 0x45e8ff : 0xff6b6b,
        transparent: true,
        opacity: 0.75,
      })
    );
    sprite.scale.set(2.8, 2.8, 1);
    spire.add(sprite);

    scene.add(wpGroup);
    const wpObj = { ...lm, y: wy, mesh: wpGroup, spire, sprite, unlocked };
    waypoints.push(wpObj);
    interactables.push({
      type: 'waypoint',
      id: lm.id,
      name: lm.name,
      x: lm.x,
      y: wy + 1,
      z: lm.z,
      radius: 3.8,
      ref: wpObj,
    });
  }

  // === TREASURE CHESTS (Rương Báu) ===
  const chestDefs = [
    { id: 'chest_1', name: 'Rương Thường', x: 14, z: 5, gems: 40, rarity: 'common' },
    { id: 'chest_2', name: 'Rương Tinh Xảo', x: -10, z: -20, gems: 60, rarity: 'exquisite' },
    { id: 'chest_3', name: 'Rương Quý Giá', x: 42, z: -4, gems: 80, rarity: 'precious' },
    { id: 'chest_4', name: 'Rương Siêu Cấp', x: -38, z: -48, gems: 120, rarity: 'luxurious' },
    { id: 'chest_5', name: 'Rương Tinh Xảo', x: -32, z: 12, gems: 60, rarity: 'exquisite' },
    { id: 'chest_6', name: 'Rương Thường', x: 26, z: 28, gems: 40, rarity: 'common' },
    { id: 'chest_7', name: 'Rương Quý Giá', x: 18, z: -38, gems: 80, rarity: 'precious' },
  ];

  for (const def of chestDefs) {
    const opened = savedState.openedChests.includes(def.id);
    const cy = getTerrainHeight(def.x, def.z);
    const cg = new THREE.Group();
    cg.position.set(def.x, cy, def.z);
    const colorMap = { common: 0x9c6e46, exquisite: 0x7d4c3e, precious: 0x2f5f7d, luxurious: 0xd9a83b };
    const bodyMat = new THREE.MeshToonMaterial({ color: colorMap[def.rarity], gradientMap: toonGrad });
    const baseBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 0.95), bodyMat);
    baseBox.position.y = 0.36;
    baseBox.castShadow = true;
    cg.add(baseBox);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.72, -0.47);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.32, 0.98), goldMat);
    lid.position.set(0, 0.16, 0.47);
    lidPivot.add(lid);
    if (opened) lidPivot.rotation.x = -1.1;
    cg.add(lidPivot);

    const aura = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: goldGlowTex, transparent: true, opacity: opened ? 0 : 0.72 })
    );
    aura.position.y = 0.85;
    aura.scale.set(2.3, 2.3, 1);
    cg.add(aura);

    scene.add(cg);
    const chestObj = { ...def, y: cy, opened, group: cg, lidPivot, aura };
    chests.push(chestObj);
    interactables.push({
      type: 'chest',
      id: def.id,
      name: def.name,
      x: def.x,
      y: cy + 0.5,
      z: def.z,
      radius: 3.4,
      ref: chestObj,
    });
  }

  // === WIND CRYSTALS (Tinh Thạch Gió floating orbs) ===
  const oculusSpots = [
    { id: 'oc_1', x: 0, z: 3, height: 8.6 },
    { id: 'oc_2', x: -20, z: -6, height: 5.5 },
    { id: 'oc_3', x: 24, z: 4, height: 6.2 },
    { id: 'oc_4', x: 46, z: -12, height: 15.8 },
    { id: 'oc_5', x: 0, z: -22, height: 11.4 },
    { id: 'oc_6', x: -38, z: -56, height: 10.5 },
    { id: 'oc_7', x: -42, z: 24, height: 7.2 },
    { id: 'oc_8', x: 18, z: 30, height: 6.0 },
  ];

  for (const spot of oculusSpots) {
    if (savedState.collectedOculi.includes(spot.id)) continue;
    const baseY = Math.max(WATER_LEVEL + 1.5, getTerrainHeight(spot.x, spot.z));
    const og = new THREE.Group();
    og.position.set(spot.x, baseY + spot.height, spot.z);

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65, 1),
      new THREE.MeshBasicMaterial({ color: 0x7effdc })
    );
    og.add(core);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.08, 6, 18),
      new THREE.MeshBasicMaterial({ color: 0xc2ffef, transparent: true, opacity: 0.8 })
    );
    og.add(ring);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.9 }));
    sp.scale.set(3.4, 3.4, 1);
    og.add(sp);

    scene.add(og);
    oculi.push({ ...spot, y: baseY + spot.height, baseY: baseY + spot.height, group: og, ring, collected: false });
  }

  // === WIND UPDRAFT RINGS (Luồng Gió Bay Lượn) ===
  const updraftSpots = [
    { x: 26, z: -10, power: 16 },
    { x: -12, z: -12, power: 14 },
    { x: 0, z: 9, power: 13 },
  ];
  for (const u of updraftSpots) {
    const uy = getTerrainHeight(u.x, u.z);
    const ug = new THREE.Group();
    ug.position.set(u.x, uy + 0.4, u.z);
    for (let r = 0; r < 3; r++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.3, 0.09, 6, 22),
        new THREE.MeshBasicMaterial({ color: 0x8efce1, transparent: true, opacity: 0.55 - r * 0.14 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = r * 2.1;
      ug.add(ring);
    }

    // Soft Fresnel wind column: translucent, additive and much lighter than
    // a solid particle effect. Its shader is animated without rebuilding mesh data.
    const windMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x9bffe5) },
        uOpacity: { value: 0.48 },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewPosition;
        varying vec2 vUvWind;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewPosition = -mvPosition.xyz;
          vUvWind = uv;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewPosition;
        varying vec2 vUvWind;
        void main() {
          vec3 n = normalize(vNormalView);
          vec3 v = normalize(vViewPosition);
          float fresnel = pow(1.0 - abs(dot(n, v)), 2.15);
          float pulse = 0.72 + 0.28 * sin(vUvWind.y * 20.0 - uTime * 1.7);
          float edge = smoothstep(0.0, 0.12, vUvWind.y) * (1.0 - smoothstep(0.86, 1.0, vUvWind.y));
          float alpha = (0.10 + fresnel * 0.46) * pulse * edge * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    const windColumn = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 0.62, 10.5, 24, 1, true), windMaterial);
    windColumn.position.y = 5.25;
    windColumn.renderOrder = 3;
    ug.add(windColumn);
    animated.windPillars.push(windMaterial);

    scene.add(ug);
    updrafts.push({ ...u, y: uy, group: ug });
  }

  // === STYLIZED ANIME TREES & ROCKS ===
  const treeFoliageColors = [0x4ba84f, 0x5ec258, 0x3b8f4d, 0x76c957];
  const pineColor = new THREE.Color(0x2f7546);
  const trunkMat = new THREE.MeshToonMaterial({ color: 0x7a5233, gradientMap: toonGrad });

  const treeCoords = [];
  for (let i = 0; i < 115; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 14 + Math.random() * 68;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    const ty = getTerrainHeight(tx, tz);
    if (ty < WATER_LEVEL + 0.9 || ty > 16) continue;
    // Keep landmarks clear
    if (Math.hypot(tx, tz - 18) < 9) continue;
    if (Math.hypot(tx, tz + 22) < 12) continue;
    if (Math.hypot(tx - 46, tz + 12) < 11) continue;
    if (Math.hypot(tx + 38, tz + 56) < 14) continue;
    if (Math.abs(tx) < 5 && tz > -20 && tz < 25) continue;
    if (treeCoords.some((c) => Math.hypot(c[0] - tx, c[1] - tz) < 4.5)) continue;
    treeCoords.push([tx, tz]);

    const tg = new THREE.Group();
    tg.position.set(tx, ty - 0.15, tz);
    const scale = 0.8 + Math.random() * 0.75;
    tg.scale.setScalar(scale);

    if (Math.random() > 0.35) {
      // Fluffy oak/anime broadleaf tree
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 3.2, 7), trunkMat);
      trunk.position.y = 1.6;
      trunk.castShadow = true;
      tg.add(trunk);

      const fMat = new THREE.MeshToonMaterial({
        color: treeFoliageColors[Math.floor(Math.random() * treeFoliageColors.length)],
        gradientMap: toonGrad,
      });
      const canopyPositions = [[0, 4.1, 0, 2.0], [1.1, 3.5, 0.5, 1.35], [-1.0, 3.6, -0.4, 1.4], [0.2, 5.1, -0.2, 1.25]];
      for (const [cx, cy, cz, cr] of canopyPositions) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 1), fMat);
        puff.position.set(cx, cy, cz);
        puff.castShadow = true;
        tg.add(puff);
      }
    } else {
      // Alpine pine tree
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 2.6, 6), trunkMat);
      trunk.position.y = 1.3;
      tg.add(trunk);
      const pMat = new THREE.MeshToonMaterial({ color: pineColor, gradientMap: toonGrad });
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.1 - tier * 0.45, 2.8, 7), pMat);
        cone.position.y = 2.9 + tier * 1.65;
        cone.castShadow = true;
        tg.add(cone);
      }
    }
    scene.add(tg);
  }

  // Scattered scenic boulders
  for (let i = 0; i < 42; i++) {
    const bx = (Math.random() - 0.5) * 140;
    const bz = (Math.random() - 0.5) * 140;
    const by = getTerrainHeight(bx, bz);
    if (by < WATER_LEVEL + 0.2) continue;
    if (Math.hypot(bx, bz - 18) < 8 || Math.hypot(bx, bz + 22) < 10) continue;
    const r = 0.65 + Math.random() * 1.4;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), darkStoneMat);
    rock.position.set(bx, by + r * 0.25, bz);
    rock.scale.set(1.2, 0.72, 1.0);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }

  // === DRIFTING DANDELION / PETAL PARTICLES ===
  const pCount = 240;
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 120;
    pPos[i * 3 + 1] = 1.5 + Math.random() * 20;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 120;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.45,
    color: 0xeafff6,
    map: glowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const dandelions = new THREE.Points(pGeo, pMat);
  scene.add(dandelions);
  animated.dandelions = dandelions;

  return {
    interactables,
    oculi,
    chests,
    waypoints,
    updrafts,
    animated,
    skyMat,
    waterMat,
    glowTex,
    goldGlowTex,
  };
}

export function updateTimeOfDay(hour, skyMat, sunLight, hemiLight, scene, animated) {
  const norm = ((hour % 24) + 24) % 24;
  // Angle around sky
  const sunAngle = ((norm - 6) / 12) * Math.PI;
  const sx = Math.cos(sunAngle) * 120;
  const sy = Math.sin(sunAngle) * 95;
  const sz = -75;
  animated.sunMesh.position.set(sx, Math.max(-40, sy), sz);
  animated.moonMesh.position.set(-sx, Math.max(-40, -sy), -sz);

  if (norm >= 7.5 && norm <= 16.5) {
    // Crisp bright anime daytime
    skyMat.uniforms.topColor.value.setHex(0x3a84e0);
    skyMat.uniforms.midColor.value.setHex(0x8ec9ff);
    skyMat.uniforms.bottomColor.value.setHex(0xedf7ff);
    sunLight.color.setHex(0xfff6dc);
    sunLight.intensity = 1.65;
    hemiLight.color.setHex(0xbbe1ff);
    hemiLight.groundColor.setHex(0x6ba654);
    hemiLight.intensity = 0.92;
    scene.fog.color.setHex(0xcbe8ff);
    animated.sunMesh.visible = true;
    animated.moonMesh.visible = false;
  } else if ((norm > 16.5 && norm < 19.8) || (norm >= 5 && norm < 7.5)) {
    // Golden sunset / dawn
    skyMat.uniforms.topColor.value.setHex(0x4b5ca8);
    skyMat.uniforms.midColor.value.setHex(0xe88a68);
    skyMat.uniforms.bottomColor.value.setHex(0xffd79e);
    sunLight.color.setHex(0xffb56b);
    sunLight.intensity = 1.35;
    hemiLight.color.setHex(0xffcc9e);
    hemiLight.groundColor.setHex(0x665645);
    hemiLight.intensity = 0.72;
    scene.fog.color.setHex(0xf2bd99);
    animated.sunMesh.visible = true;
    animated.moonMesh.visible = false;
  } else {
    // Starry indigo night
    skyMat.uniforms.topColor.value.setHex(0x0c1738);
    skyMat.uniforms.midColor.value.setHex(0x1f3566);
    skyMat.uniforms.bottomColor.value.setHex(0x3a5280);
    sunLight.color.setHex(0x9ec0ff);
    sunLight.intensity = 0.72;
    hemiLight.color.setHex(0x526e9e);
    hemiLight.groundColor.setHex(0x28382c);
    hemiLight.intensity = 0.58;
    scene.fog.color.setHex(0x24385e);
    animated.sunMesh.visible = false;
    animated.moonMesh.visible = true;
  }
  sunLight.position.set(
    norm >= 5 && norm < 19.8 ? sx * 0.5 : -sx * 0.5,
    Math.max(25, Math.abs(sy) * 0.7),
    sz * 0.5
  );
}
