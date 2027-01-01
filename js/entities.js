// Original cel-shaded fantasy character proxies, glider, weapons, elemental blobs and ancient guardian
import { ELEMENTS } from './data.js';
import { createFaceTexture } from './textures.js';
import { getTerrainHeight } from './world.js';
import { SpineRig } from '../src/rig/SpineRig.ts';
import { SpineSolver, DEFAULT_SPINE_SETTINGS } from '../src/rig/SpineSolver.ts';
import { BoneDebugHelper } from '../src/rig/BoneDebugHelper.ts';

export function buildCharacterRig(THREE, charData, toonGrad, spineSettings = { ...DEFAULT_SPINE_SETTINGS }) {
  const root = new THREE.Group();
  const spineRig = new SpineRig();
  // Align pelvis bone with hip height so legs and upper-body spine connect seamlessly
  spineRig.root.position.y = 0.85;
  root.add(spineRig.root);
  const elem = ELEMENTS[charData.element];

  const skinMat = new THREE.MeshToonMaterial({ color: charData.skinColor, gradientMap: toonGrad });
  const hairMat = new THREE.MeshToonMaterial({ color: charData.hairColor, gradientMap: toonGrad });
  const outfit1 = new THREE.MeshToonMaterial({ color: charData.outfitPrimary, gradientMap: toonGrad });
  const outfit2 = new THREE.MeshToonMaterial({ color: charData.outfitSecondary, gradientMap: toonGrad });
  const accent = new THREE.MeshToonMaterial({
    color: charData.accentColor,
    emissive: charData.accentColor,
    emissiveIntensity: 0.25,
    gradientMap: toonGrad,
  });
  const bootMat = new THREE.MeshToonMaterial({ color: 0x2c2426, gradientMap: toonGrad });
  const eyeTex = createFaceTexture(THREE, elem.color);
  const faceMat = new THREE.MeshToonMaterial({ map: eyeTex, gradientMap: toonGrad });

  // Torso / Tunic (anchored to chest bone, extending down toward pelvis)
  const torso = new THREE.Group();
  torso.name = 'SpineDrivenTorso';
  torso.position.y = -0.38;
  spineRig.bones.chest.add(torso);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.56, 8), outfit1);
  chest.position.y = 0.28;
  chest.castShadow = true;
  torso.add(chest);

  // Pelvis-driven sash & flowing skirt so hip counter-rotation moves the skirt naturally
  const pelvisGroup = new THREE.Group();
  spineRig.bones.pelvis.add(pelvisGroup);

  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.26, 0.16, 8), outfit2);
  sash.position.y = 0.08;
  pelvisGroup.add(sash);

  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.52, 9), outfit2);
  skirt.position.y = -0.14;
  skirt.castShadow = true;
  pelvisGroup.add(skirt);

  // Glowing Wind Sigil gem on back!
  const vision = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshBasicMaterial({ color: elem.hex })
  );
  vision.position.set(0.18, 0.02, -0.24);
  torso.add(vision);

  // Flowing Scarf / Cape
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.52, -0.18);
  const cape = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.85),
    new THREE.MeshToonMaterial({ color: charData.accentColor, side: THREE.DoubleSide, gradientMap: toonGrad })
  );
  cape.position.y = -0.42;
  cape.rotation.x = 0.18;
  capePivot.add(cape);
  torso.add(capePivot);

  // Head
  const head = new THREE.Group();
  head.name = 'SpineDrivenHead';
  head.position.y = 0.12;
  spineRig.bones.head.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), skinMat);
  skull.castShadow = true;
  head.add(skull);

  // Face decal facing forward (+Z)
  const facePlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.34),
    faceMat
  );
  facePlate.position.set(0, -0.01, 0.245);
  head.add(facePlate);

  // Stylized Anime Hair Crown
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.295, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCap.position.y = 0.04;
  hairCap.rotation.x = -0.18;
  hairCap.castShadow = true;
  head.add(hairCap);

  // Front bangs
  for (let b = -2; b <= 2; b++) {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 5), hairMat);
    bang.position.set(b * 0.085, 0.12, 0.24);
    bang.rotation.x = Math.PI + 0.22;
    bang.rotation.z = b * 0.12;
    head.add(bang);
  }

  // Distinct hair style
  if (charData.hairStyle === 'ponytail') {
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.68, 7), hairMat);
    tail.position.set(0, -0.1, -0.34);
    tail.rotation.x = -2.6;
    head.add(tail);
  } else if (charData.hairStyle === 'twintails') {
    for (const sx of [-1, 1]) {
      const twin = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.56, 7), hairMat);
      twin.position.set(sx * 0.29, -0.05, -0.16);
      twin.rotation.x = -2.7;
      twin.rotation.z = sx * -0.25;
      head.add(twin);
    }
  } else if (charData.hairStyle === 'spiky') {
    for (let s = 0; s < 5; s++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 5), hairMat);
      const ang = (s / 5) * Math.PI * 2;
      spike.position.set(Math.cos(ang) * 0.18, 0.26, Math.sin(ang) * 0.18);
      spike.rotation.z = -Math.cos(ang) * 0.65;
      spike.rotation.x = Math.sin(ang) * 0.65;
      head.add(spike);
    }
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.31, 0.48, 0);
  const laMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.36, 4, 8), outfit1);
  laMesh.position.y = -0.2;
  laMesh.castShadow = true;
  leftArm.add(laMesh);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.31, 0.48, 0);
  const raMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.36, 4, 8), outfit1);
  raMesh.position.y = -0.2;
  raMesh.castShadow = true;
  rightArm.add(raMesh);
  torso.add(rightArm);

  // Weapon attached to right hand
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0, -0.44, 0.12);
  weaponGroup.rotation.x = Math.PI * 0.42;
  const bladeMat = new THREE.MeshToonMaterial({
    color: charData.rarity === 5 ? 0xffe49e : 0xdce6f2,
    emissive: elem.hex,
    emissiveIntensity: 0.2,
    gradientMap: toonGrad,
  });

  if (charData.weaponType === 'claymore') {
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 6), accent);
    weaponGroup.add(hilt);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.12), accent);
    guard.position.y = 0.2;
    weaponGroup.add(guard);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.48, 0.05), bladeMat);
    blade.position.y = 0.96;
    blade.castShadow = true;
    weaponGroup.add(blade);
  } else if (charData.weaponType === 'catalyst') {
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 1),
      new THREE.MeshBasicMaterial({ color: elem.hex })
    );
    orb.position.set(0, 0.32, 0.18);
    weaponGroup.add(orb);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.025, 6, 14),
      new THREE.MeshBasicMaterial({ color: 0xffe59e })
    );
    ring.position.copy(orb.position);
    weaponGroup.add(ring);
  } else {
    // Sword
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.32, 6), accent);
    weaponGroup.add(hilt);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.09), accent);
    guard.position.y = 0.16;
    weaponGroup.add(guard);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.095, 1.15, 0.035), bladeMat);
    blade.position.y = 0.74;
    blade.castShadow = true;
    weaponGroup.add(blade);
  }
  rightArm.add(weaponGroup);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0.9, 0);
  const llMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.44, 4, 8), bootMat);
  llMesh.position.y = -0.34;
  llMesh.castShadow = true;
  leftLeg.add(llMesh);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0.9, 0);
  const rlMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.44, 4, 8), bootMat);
  rlMesh.position.y = -0.34;
  rlMesh.castShadow = true;
  rightLeg.add(rlMesh);
  root.add(rightLeg);

  // Iconic Wind Glider (Cánh Lượn!)
  const glider = new THREE.Group();
  glider.position.set(0, 0.56, -0.25);
  glider.visible = false;
  const gMat = new THREE.MeshToonMaterial({
    color: elem.hex,
    emissive: elem.hex,
    emissiveIntensity: 0.35,
    side: THREE.DoubleSide,
    gradientMap: toonGrad,
  });
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(0.85, 0.55, 1.55, 0.15);
  wingShape.lineTo(1.25, -0.38);
  wingShape.quadraticCurveTo(0.65, -0.18, 0, -0.36);
  wingShape.closePath();
  const wgGeo = new THREE.ShapeGeometry(wingShape);
  const wingR = new THREE.Mesh(wgGeo, gMat);
  glider.add(wingR);
  const wingL = new THREE.Mesh(wgGeo, gMat);
  wingL.scale.x = -1;
  glider.add(wingL);
  torso.add(glider);

  const spineSolver = new SpineSolver(spineRig, spineSettings);
  const debugHelper = new BoneDebugHelper(spineRig);
  spineRig.root.add(debugHelper.root);

  return {
    root,
    torso,
    spineRig,
    spineSolver,
    debugHelper,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    capePivot,
    glider,
    weaponGroup,
    vision,
  };
}

export function spawnWorldEnemies(THREE, scene, toonGrad) {
  const defs = [
    // Meadow slimes (easy!)
    { kind: 'slime', element: 'hydro', name: 'Slime Thủy', x: 6, z: 2, hp: 2200, atk: 340, level: 12 },
    { kind: 'slime', element: 'pyro', name: 'Slime Hỏa', x: 13, z: 1, hp: 2400, atk: 380, level: 12 },
    { kind: 'slime', element: 'cryo', name: 'Slime Băng', x: -8, z: -17, hp: 2600, atk: 410, level: 14 },
    { kind: 'slime', element: 'electro', name: 'Slime Lôi', x: 24, z: 24, hp: 2900, atk: 440, level: 15 },
    { kind: 'slime', element: 'hydro', name: 'Slime Thủy', x: -30, z: 16, hp: 2500, atk: 380, level: 14 },
    // Original masked raider camp warriors
    { kind: 'raider', element: 'pyro', name: 'Chiến Binh Mặt Nạ', x: 17, z: 6, hp: 4200, atk: 540, level: 16 },
    { kind: 'raider', element: 'electro', name: 'Đao Khách Lôi Ảnh', x: 40, z: -6, hp: 5100, atk: 620, level: 18 },
    { kind: 'raider', element: 'cryo', name: 'Thủ Vệ Hàn Băng', x: 20, z: -36, hp: 5200, atk: 600, level: 18 },
    { kind: 'raider', element: 'pyro', name: 'Chiến Binh Mặt Nạ', x: -32, z: 10, hp: 4600, atk: 560, level: 16 },
    // Mini-boss guarding the northern Ancient Ruins!
    { kind: 'ruin', element: 'geo', name: 'Thủ Vệ Di Tích', x: -38, z: -56, hp: 16500, atk: 980, level: 25, isBoss: true },
  ];

  return defs.map((def, idx) => createEnemy(THREE, scene, toonGrad, def, idx));
}

function createEnemy(THREE, scene, toonGrad, def, idx) {
  const elem = ELEMENTS[def.element];
  const group = new THREE.Group();
  const baseY = getTerrainHeight(def.x, def.z);
  group.position.set(def.x, baseY, def.z);

  const bodyMat = new THREE.MeshToonMaterial({
    color: elem.hex,
    emissive: elem.hex,
    emissiveIntensity: 0.16,
    gradientMap: toonGrad,
  });

  if (def.kind === 'slime') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 16, 12),
      bodyMat
    );
    dome.scale.set(1.15, 0.85, 1.15);
    dome.position.y = 0.68;
    dome.castShadow = true;
    group.add(dome);
    // Cute angry eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff8b5 });
    for (const sx of [-0.32, 0.32]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), eyeMat);
      e.position.set(sx, 0.78, 0.88);
      group.add(e);
    }
    const crown = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({ color: elem.light })
    );
    crown.position.y = 1.55;
    group.add(crown);
  } else if (def.kind === 'raider') {
    const furMat = new THREE.MeshToonMaterial({ color: 0x3a2d28, gradientMap: toonGrad });
    const maskMat = new THREE.MeshToonMaterial({ color: 0xede6d6, gradientMap: toonGrad });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.72, 4, 8), furMat);
    torso.position.y = 1.05;
    torso.castShadow = true;
    group.add(torso);
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), maskMat);
    mask.position.set(0, 1.82, 0.08);
    group.add(mask);
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.42, 5), bodyMat);
    hornL.position.set(-0.24, 2.15, 0);
    hornL.rotation.z = 0.55;
    group.add(hornL);
    const hornR = hornL.clone();
    hornR.position.x = 0.24;
    hornR.rotation.z = -0.55;
    group.add(hornR);
    const club = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 1.5, 6), bodyMat);
    club.position.set(0.55, 1.15, 0.35);
    club.rotation.x = 0.75;
    group.add(club);
  } else {
    // Ruin Guardian boss
    const bronze = new THREE.MeshToonMaterial({ color: 0x6c5942, gradientMap: toonGrad });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffb338 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 1.6), bronze);
    body.position.y = 2.8;
    body.castShadow = true;
    group.add(body);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 12), coreMat);
    core.position.set(0, 3.0, 0.78);
    group.add(core);
    for (const sx of [-1.5, 1.5]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.3, 0.68), bronze);
      arm.position.set(sx, 2.6, 0.2);
      arm.castShadow = true;
      group.add(arm);
    }
    for (const sx of [-0.75, 0.75]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.52, 1.8, 7), bronze);
      leg.position.set(sx, 0.9, 0);
      leg.castShadow = true;
      group.add(leg);
    }
  }

  scene.add(group);
  return {
    id: `enemy_${idx}`,
    ...def,
    maxHp: def.hp,
    homeX: def.x,
    homeZ: def.z,
    x: def.x,
    y: baseY,
    z: def.z,
    vx: 0,
    vz: 0,
    group,
    aura: null,
    auraTimer: 0,
    freezeTimer: 0,
    hitFlash: 0,
    atkCooldown: 1.5 + Math.random(),
    respawnTimer: 0,
    alive: true,
    bobOffset: Math.random() * Math.PI * 2,
    radius: def.isBoss ? 1.8 : 0.95,
  };
}
