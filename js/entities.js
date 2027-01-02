// Original cel-shaded 3D SkinnedMesh Genshin-style character rig, glider, weapons, elemental blobs and ancient guardian
import { ELEMENTS } from './data.js';
import { getTerrainHeight } from './world.js';
import { SpineRig, DEFAULT_SPINE_LIMITS } from '../src/rig/SpineRig.ts';
import { SpineSolver, DEFAULT_SPINE_SETTINGS } from '../src/rig/SpineSolver.ts';
import { BoneDebugHelper } from '../src/rig/BoneDebugHelper.ts';
import { Hero } from '../src/hero.ts';

export function buildCharacterRig(THREE, charData, toonGrad, spineSettings = { ...DEFAULT_SPINE_SETTINGS }) {
  const elemKey = (charData.element || 'anemo').toLowerCase();
  const hero = new Hero(
    null,
    {
      name: charData.name || 'Traveler',
      element: elemKey,
      height: 1.72,
      mass: 1.0,
      speedWalk: 4.5,
      speedRun: 8.5,
      attackPower: 120,
      hairColor: charData.hairColor,
      outfitPrimary: charData.outfitPrimary,
      outfitSecondary: charData.outfitSecondary,
      accentColor: charData.accentColor,
    },
    0,
    0,
    0,
  );

  // Bind the 7-bone SpineRig & SpineSolver directly to the continuous SkinnedMesh character skeleton
  const spineRig = new SpineRig(DEFAULT_SPINE_LIMITS, {
    root: hero.group,
    bones: {
      pelvis: hero.bones.pelvis,
      spine_01: hero.bones.spine_01,
      spine_02: hero.bones.spine_02,
      spine_03: hero.bones.spine_03,
      chest: hero.bones.chest,
      neck: hero.bones.neck,
      head: hero.bones.head,
    },
    skeleton: hero.skeleton,
  });

  const spineSolver = new SpineSolver(spineRig, spineSettings);
  const debugHelper = new BoneDebugHelper(spineRig);
  hero.group.add(debugHelper.root);

  return {
    root: hero.group,
    torso: hero.bones.chest,
    spineRig,
    spineSolver,
    debugHelper,
    head: hero.bones.head,
    leftArm: hero.bones.upperArm_L,
    rightArm: hero.bones.upperArm_R,
    leftLeg: hero.bones.thigh_L,
    rightLeg: hero.bones.thigh_R,
    capePivot: hero.bones.cape,
    glider: hero.gliderGroup,
    weaponGroup: hero.weaponGroup,
    vision: hero.bones.pelvis,
    hero,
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
