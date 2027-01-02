// Phong Lữ Hành — Main 3D Open-World Action RPG Engine
import * as THREE from 'three';
import {
  ELEMENTS,
  CHARACTERS,
  WEAPON_LOOT,
  WORLD_LANDMARKS,
  TIME_PRESETS,
  resolveReaction,
} from './data.js';
import { audio } from './audio.js';
import { createToonGradient } from './textures.js';
import {
  WATER_LEVEL,
  WORLD_RADIUS,
  getTerrainHeight,
  buildWorld,
  updateTimeOfDay,
} from './world.js';
import { buildCharacterRig, spawnWorldEnemies } from './entities.js';
import { DEFAULT_SPINE_SETTINGS } from '../src/rig/SpineSolver.ts';
import { DemoScene } from '../src/scene/DemoScene.ts';
import { Character as CelMistCharacter } from '../src/character.ts';
import { spawnEnemies as spawnPolygonEnemies, attack as polygonAttack, updateCombat as updatePolygonCombat } from '../src/combat.ts';
import { AttackSystem } from '../src/attack-system.ts';

const SAVE_KEY = 'phong_lu_hanh_save_v1';
const spineSettings = { ...DEFAULT_SPINE_SETTINGS };
let showSpineDebug = false;
let showSpineAxes = true;

function defaultSave() {
  return {
    primos: 1600,
    ar: 12,
    xp: 0,
    pity5: 0,
    pity4: 0,
    statueLevel: 1,
    maxStamina: 100,
    hour: 9.2,
    unlockedChars: CHARACTERS.filter((c) => c.unlockedDefault).map((c) => c.id),
    party: ['lumin', 'kaen', 'suiren', 'yuki'],
    openedChests: [],
    collectedOculi: [],
    unlockedWaypoints: ['wp_meadow'],
    weaponBonus: 0,
    constellations: {},
  };
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return { ...defaultSave(), ...JSON.parse(raw) };
  } catch {
    return defaultSave();
  }
}

const state = loadSave();
function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

// === DOM References ===
const canvas = document.getElementById('webgl-canvas');
const worldUI = document.getElementById('world-ui');
const titleScreen = document.getElementById('title-screen');
const hud = document.getElementById('hud');
const minimapCanvas = document.getElementById('minimap-canvas');
const mmCtx = minimapCanvas.getContext('2d');
const worldMapCanvas = document.getElementById('worldmap-canvas');
const wmCtx = worldMapCanvas.getContext('2d');
const staminaWrap = document.getElementById('stamina-wrap');
const staminaArc = document.getElementById('stamina-arc');
const interactPrompt = document.getElementById('interact-prompt');
const interactLabel = document.getElementById('interact-label');
const burstFlash = document.getElementById('burst-flash');
const burstBanner = document.getElementById('burst-banner');
const burstBannerElem = document.getElementById('burst-banner-elem');
const burstBannerName = document.getElementById('burst-banner-name');
const toastStack = document.getElementById('toast-stack');

// === Three.js Setup ===
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.documentElement.classList.add('webgl-ready');
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xcbe8ff, 0.0068);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.2, 340);

const hemiLight = new THREE.HemisphereLight(0xbbe1ff, 0x6ba654, 0.92);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff6dc, 1.65);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 160;
const d = 52;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0008;
scene.add(sunLight);

const toonGrad = createToonGradient(THREE, 4);
const world = buildWorld(THREE, scene, toonGrad, state);
updateTimeOfDay(state.hour, world.skyMat, sunLight, hemiLight, scene, world.animated);

const enemies = spawnWorldEnemies(THREE, scene, toonGrad);

// Create enemy world-space HP bar elements
const enemyBarEls = new Map();
for (const e of enemies) {
  const el = document.createElement('div');
  el.className = `enemy-bar${e.isBoss ? ' boss' : ''}`;
  el.innerHTML = `<div class="enemy-meta"><span class="aura-slot"></span><span>Lv.${e.level} ${e.isBoss ? e.name : ''}</span></div><div class="enemy-hp-bg"><div class="enemy-hp-fill"></div></div>`;
  worldUI.appendChild(el);
  enemyBarEls.set(e.id, {
    root: el,
    fill: el.querySelector('.enemy-hp-fill'),
    auraSlot: el.querySelector('.aura-slot'),
  });
}

// === Runtime Character State ===
const charRuntime = {};
for (const c of CHARACTERS) {
  charRuntime[c.id] = {
    hp: c.baseHp,
    maxHp: c.baseHp,
    energy: c.id === 'lumin' ? 100 : 55,
    skillCd: 0,
    burstCd: 0,
    rig: null,
  };
}

let activePartyIdx = 0;
let activeCharId = state.party[0];
let activeRig = null;

function mountCharacterRig(charId) {
  if (activeRig) {
    scene.remove(activeRig.root);
  }
  const c = CHARACTERS.find((x) => x.id === charId);
  if (!charRuntime[charId].rig) {
    charRuntime[charId].rig = buildCharacterRig(THREE, c, toonGrad, spineSettings);
  }
  activeRig = charRuntime[charId].rig;
  activeRig.root.position.set(player.x, player.y, player.z);
  activeRig.root.rotation.y = player.facing;
  scene.add(activeRig.root);
  activeRig.debugHelper.setEnabled(showSpineDebug);
  activeRig.debugHelper.setAxesVisible(showSpineAxes);
  renderer.shadowMap.needsUpdate = true;
  activeCharId = charId;
  refreshSkillIcons();
}

// === Player State ===
const spawnY = getTerrainHeight(0, 18);
const player = {
  x: 0,
  y: spawnY,
  z: 18,
  vx: 0,
  vy: 0,
  vz: 0,
  facing: Math.PI, // Facing north toward Phong Ấn Cổ!
  grounded: true,
  gliding: false,
  stamina: state.maxStamina,
  dashTimer: 0,
  attackTimer: 0,
  comboStep: 0,
  comboResetTimer: 0,
  animTime: 0,
  shield: 0,
  shieldTimer: 0,
  invulnTimer: 0,
  hitStop: 0,
};

const spineMotionInput = {
  mode: 'Idle Breathing',
  gaitPhase: 0,
  speed: 0,
  movementAmount: 0,
  turnRate: 0,
  strafe: 0,
  lookTarget: null,
  lookBlend: 0,
};
let previousRigFacing = player.facing;
const shadowPlayerStamp = new THREE.Vector3(player.x, player.y, player.z);
let shadowMoveTimer = 0;
const cameraTargetPosition = new THREE.Vector3();

mountCharacterRig(activeCharId);

// === Visual Effects Pool ===
const vfxList = [];
function spawnRingVFX(x, y, z, colorHex, maxRadius = 6, duration = 0.48, vertical = false) {
  const geo = new THREE.RingGeometry(0.35, 0.72, 26);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.x = vertical ? 0 : -Math.PI / 2;
  if (vertical) mesh.rotation.y = player.facing;
  scene.add(mesh);
  vfxList.push({ mesh, age: 0, duration, startScale: 0.4, endScale: maxRadius, type: 'ring' });
}

function spawnSlashArc(x, y, z, facing, colorHex, scale = 1.8) {
  const geo = new THREE.RingGeometry(scale * 0.6, scale, 18, 1, -Math.PI * 0.45, Math.PI * 0.9);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + 1.15, z);
  mesh.rotation.x = -Math.PI / 2 + (Math.random() - 0.5) * 0.35;
  mesh.rotation.z = -facing + Math.PI / 2;
  scene.add(mesh);
  vfxList.push({ mesh, age: 0, duration: 0.22, startScale: 0.75, endScale: 1.35, type: 'slash' });
}

function spawnBurstSparks(x, y, z, colorHex, count = 16, speed = 7.5) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16 + Math.random() * 0.14, 0),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 })
    );
    m.position.set(x, y, z);
    const ang = Math.random() * Math.PI * 2;
    const spd = (0.4 + Math.random() * 0.7) * speed;
    scene.add(m);
    vfxList.push({
      mesh: m,
      age: 0,
      duration: 0.45 + Math.random() * 0.35,
      vx: Math.cos(ang) * spd,
      vy: 2.5 + Math.random() * 5.2,
      vz: Math.sin(ang) * spd,
      type: 'spark',
    });
  }
}

// === Floating Text & Toasts ===
const tmpVec = new THREE.Vector3();
function spawnFloatingText(wx, wy, wz, text, color = '#fff', cls = '') {
  const el = document.createElement('div');
  el.className = `dmg-num ${cls}`;
  el.textContent = text;
  el.style.color = color;
  worldUI.appendChild(el);
  tmpVec.set(wx + (Math.random() - 0.5) * 0.7, wy, wz + (Math.random() - 0.5) * 0.7);
  tmpVec.project(camera);
  const sx = (tmpVec.x * 0.5 + 0.5) * window.innerWidth;
  const sy = (-tmpVec.y * 0.5 + 0.5) * window.innerHeight;
  el.style.left = `${sx}px`;
  el.style.top = `${sy}px`;
  setTimeout(() => el.remove(), cls === 'reaction' ? 1100 : 880);
}

function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  toastStack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.3s';
    setTimeout(() => el.remove(), 320);
  }, 3200);
}

function addAdventureXp(amount) {
  state.xp += amount;
  const needed = 200 + state.ar * 45;
  if (state.xp >= needed) {
    state.xp -= needed;
    state.ar++;
    state.primos += 100;
    showToast(`🎉 Thăng Hạng Mạo Hiểm AR ${state.ar}! (+100 Nguyên Thạch)`);
    audio.playChestOpen();
  }
  persist();
}

// === Camera & Input ===
let gameStarted = false;
let modalOpen = false;
let camYaw = 0; // 0 looks toward -Z (Phong Ấn Cổ!)
let camPitch = 0.28;
let camDist = 9.2;
let camShake = 0;
let isDragging = false;
let dragMoved = false;
let lastPointerX = 0;
let lastPointerY = 0;
let touchMoveVec = { x: 0, y: 0 };

const keys = {};

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (!gameStarted) {
    if (k === 'enter' || k === ' ') startGame();
    return;
  }
  if (k === 'escape') {
    closeAllModals();
    return;
  }
  if (modalOpen) return;
  if (k === ' ') {
    e.preventDefault();
    handleJumpOrGlide();
  } else if (k === 'e') {
    castElementalSkill();
  } else if (k === 'q') {
    castElementalBurst();
  } else if (k === 'j') {
    performAttack();
  } else if (k === 'f') {
    tryInteract();
  } else if (k === 'shift') {
    performDash();
  } else if (['1', '2', '3', '4'].includes(k)) {
    switchPartySlot(parseInt(k, 10) - 1);
  } else if (k === 'g') {
    openWishModal();
  } else if (k === 'c') {
    openPartyModal();
  } else if (k === 'm') {
    openMapModal();
  } else if (k === 't') {
    openClockModal();
  } else if (k === 'v') {
    openRigLab();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});

canvas.addEventListener('pointerdown', (e) => {
  if (!gameStarted || modalOpen) return;
  audio.unlock();
  isDragging = true;
  dragMoved = false;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
});

window.addEventListener('pointermove', (e) => {
  if (!isDragging || !gameStarted || modalOpen) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  if (Math.hypot(dx, dy) > 2) dragMoved = true;
  camYaw -= dx * 0.0055;
  camPitch = Math.max(-0.08, Math.min(1.05, camPitch + dy * 0.0045));
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
});

window.addEventListener('pointerup', (e) => {
  if (!isDragging) return;
  isDragging = false;
  if (!dragMoved && e.button === 0 && gameStarted && !modalOpen && e.target === canvas) {
    performAttack();
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  if (!gameStarted || modalOpen) return;
  camDist = Math.max(4.5, Math.min(17.5, camDist + e.deltaY * 0.008));
}, { passive: true });

// Mobile Touch Joystick
const joyZone = document.getElementById('joystick-zone');
const joyKnob = document.getElementById('joystick-knob');
let joyTouchId = null;
joyZone?.addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  joyTouchId = t.identifier;
  updateJoy(t);
}, { passive: true });
joyZone?.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyTouchId) updateJoy(t);
  }
}, { passive: true });
joyZone?.addEventListener('touchend', () => {
  joyTouchId = null;
  touchMoveVec = { x: 0, y: 0 };
  joyKnob.style.transform = 'translate(-50%, -50%)';
});
function updateJoy(t) {
  const rect = joyZone.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = 42;
  const dx = Math.max(-maxR, Math.min(maxR, t.clientX - cx));
  const dy = Math.max(-maxR, Math.min(maxR, t.clientY - cy));
  joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  touchMoveVec.x = dx / maxR;
  touchMoveVec.y = dy / maxR;
}
document.getElementById('touch-jump')?.addEventListener('click', () => handleJumpOrGlide());
document.getElementById('touch-dash')?.addEventListener('click', () => performDash());

// === Actions: Jump, Glide, Dash, Switch ===
function handleJumpOrGlide() {
  audio.unlock();
  if (player.grounded) {
    player.vy = 10.6;
    player.grounded = false;
    player.gliding = false;
    audio.playJump();
    spawnRingVFX(player.x, player.y + 0.12, player.z, 0xffffff, 2.0, 0.28);
  } else if (player.stamina > 8) {
    player.gliding = !player.gliding;
    if (player.gliding) {
      player.vy = Math.max(player.vy, -1.5);
      audio.playGlideOpen();
    }
  }
}

function performDash() {
  if (player.stamina < 16 || player.dashTimer > 0) return;
  player.stamina = Math.max(0, player.stamina - 18);
  player.dashTimer = 0.24;
  player.invulnTimer = 0.35;
  player.vx = Math.sin(player.facing) * 20;
  player.vz = Math.cos(player.facing) * 20;
  spawnRingVFX(player.x, player.y + 0.7, player.z, ELEMENTS[getActiveChar().element].hex, 2.2, 0.24, true);
  audio.playJump();
}

function getActiveChar() {
  return CHARACTERS.find((c) => c.id === activeCharId) || CHARACTERS[0];
}

function switchPartySlot(idx) {
  if (idx < 0 || idx >= state.party.length) return;
  const nextId = state.party[idx];
  if (!nextId || nextId === activeCharId) return;
  activePartyIdx = idx;
  mountCharacterRig(nextId);
  const elem = ELEMENTS[getActiveChar().element];
  spawnRingVFX(player.x, player.y + 0.35, player.z, elem.hex, 3.2, 0.34);
  audio.playSwitch();
  renderPartyPanel();
}

// === Combat & Elemental Reaction Engine ===
function performAttack() {
  if (player.attackTimer > 0) return;
  const c = getActiveChar();
  const elem = ELEMENTS[c.element];
  player.comboStep = (player.comboStep % 3) + 1;
  player.comboResetTimer = 1.1;
  player.attackTimer = c.weaponType === 'claymore' ? 0.36 : 0.26;
  player.gliding = false;

  // Step forward slightly during slash
  player.x += Math.sin(player.facing) * 0.4;
  player.z += Math.cos(player.facing) * 0.4;

  audio.playSlash(player.comboStep);
  spawnSlashArc(player.x, player.y, player.z, player.facing, elem.hex, c.weaponType === 'claymore' ? 2.7 : 2.1);
  if (charRuntime[c.id]?.rig?.hero) {
    charRuntime[c.id].rig.hero.performAttack({
      type: player.comboStep === 3 ? 'heavy' : 'slash',
      power: c.baseAtk,
      range: 4.2,
      duration: 0.35,
      hitCount: player.comboStep === 3 ? 3 : 1,
      hitDelay: 0.05,
    });
  }

  const range = c.weaponType === 'catalyst' ? 9.5 : 4.2;
  const atkMult = player.comboStep === 3 ? 1.55 : player.comboStep === 2 ? 1.15 : 1.0;
  const baseDmg = (c.baseAtk + state.weaponBonus * 4 + (state.constellations[c.id] || 0) * 35) * atkMult;
  const isInfused = c.weaponType === 'catalyst' || player.comboStep === 3;

  let hitAny = false;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.x - player.x;
    const dz = e.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= range + e.radius) {
      damageEnemy(e, baseDmg, isInfused ? c.element : null, dist);
      hitAny = true;
    }
  }
  if (hitAny) {
    player.hitStop = 0.032;
    chargeEnergy(c.id, 10);
  }
}

function castElementalSkill() {
  const c = getActiveChar();
  const rt = charRuntime[c.id];
  if (rt.skillCd > 0) return;
  rt.skillCd = c.skillCd;
  const elem = ELEMENTS[c.element];
  audio.playSkill(c.element);
  camShake = 0.22;

  spawnRingVFX(player.x, player.y + 0.35, player.z, elem.hex, 7.2, 0.48);
  spawnBurstSparks(player.x, player.y + 1.2, player.z, elem.hex, 22, 8.5);
  attackSystem.performAttack(
    { type: 'burst', power: c.baseAtk * 2, range: 7.2, duration: 0.6, hitCount: 9, hitDelay: 0.05 },
    new THREE.Vector3(player.x, player.y, player.z),
    elem.hex,
  );
  if (charRuntime[c.id]?.rig?.hero) {
    charRuntime[c.id].rig.hero.performAttack({
      type: 'burst',
      power: c.baseAtk * 2,
      range: 7.2,
      duration: 0.6,
      hitCount: 9,
      hitDelay: 0.05,
    });
  }
  spawnFloatingText(player.x, player.y + 2.6, player.z, c.skillName, elem.light, 'reaction');

  // Special utility effects
  if (c.element === 'hydro') {
    healParty(Math.round(c.baseHp * 0.16));
  } else if (c.element === 'geo') {
    player.shield = 2800;
    player.shieldTimer = 9;
    showToast('🛡️ Đã dựng Ngọc Thuẫn Nham!');
  }

  const dmg = (c.baseAtk + state.weaponBonus * 4) * 3.1;
  let hits = 0;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dist = Math.hypot(e.x - player.x, e.z - player.z);
    if (dist <= 7.8 + e.radius) {
      damageEnemy(e, dmg, c.element, dist, true);
      hits++;
      if (c.element === 'anemo' && dist > 1.5) {
        // Gentle pull
        e.x -= (e.x - player.x) * 0.28;
        e.z -= (e.z - player.z) * 0.28;
      }
    }
  }
  chargeEnergy(c.id, c.skillEnergy + hits * 6);
}

function castElementalBurst() {
  const c = getActiveChar();
  const rt = charRuntime[c.id];
  if (rt.energy < c.burstCost || rt.burstCd > 0) return;
  rt.energy = 0;
  rt.burstCd = c.burstCd;
  const elem = ELEMENTS[c.element];

  audio.playBurst(c.element);
  player.invulnTimer = 1.6;
  camShake = 0.55;

  // Dramatic Burst flash & banner
  burstFlash.style.background = `radial-gradient(circle, ${elem.light}, ${elem.color})`;
  burstFlash.classList.add('active');
  burstBannerElem.textContent = `NGUYÊN TỐ ${elem.name}`;
  burstBannerName.textContent = c.burstName;
  burstBanner.classList.add('active');
  setTimeout(() => {
    burstFlash.classList.remove('active');
    burstBanner.classList.remove('active');
  }, 1100);

  // Massive rings & particle eruption
  spawnRingVFX(player.x, player.y + 0.5, player.z, elem.hex, 14.5, 0.75);
  setTimeout(() => spawnRingVFX(player.x, player.y + 1.2, player.z, 0xffffff, 12.0, 0.55), 140);
  spawnBurstSparks(player.x, player.y + 1.5, player.z, elem.hex, 42, 12.5);

  if (c.element === 'hydro') {
    healParty(Math.round(c.baseHp * 0.38));
  }

  const dmg = (c.baseAtk + state.weaponBonus * 4 + (state.constellations[c.id] || 0) * 55) * 6.4;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dist = Math.hypot(e.x - player.x, e.z - player.z);
    if (dist <= 15 + e.radius) {
      damageEnemy(e, dmg, c.element, dist, true);
    }
  }
}

function chargeEnergy(activeId, amount) {
  for (const id of state.party) {
    const rt = charRuntime[id];
    if (!rt) continue;
    rt.energy = Math.min(100, rt.energy + (id === activeId ? amount : amount * 0.45));
  }
}

function healParty(amount) {
  for (const id of state.party) {
    const rt = charRuntime[id];
    if (rt) rt.hp = Math.min(rt.maxHp, rt.hp + amount);
  }
  spawnFloatingText(player.x, player.y + 2.3, player.z, `+${amount}`, '#7bff8a', 'crit');
}

function damageEnemy(e, baseDmg, element, dist, knock = false) {
  let dmg = baseDmg * (0.9 + Math.random() * 0.24);
  const isCrit = Math.random() < 0.26;
  if (isCrit) dmg *= 1.62;

  let color = '#ffffff';
  if (element) {
    const elemInfo = ELEMENTS[element];
    color = elemInfo.color;
    const rx = resolveReaction(e.aura, element);
    if (rx) {
      dmg *= rx.mult;
      audio.playReaction();
      spawnFloatingText(e.x, e.y + (e.isBoss ? 5.2 : 2.9), e.z, `${rx.name}!`, rx.color, 'reaction');
      spawnBurstSparks(e.x, e.y + 1.4, e.z, new THREE.Color(rx.color).getHex(), 12, 6);
      if (rx.freeze) {
        e.freezeTimer = rx.freeze;
      }
      if (rx.shield) {
        player.shield = 2000;
        player.shieldTimer = 7;
      }
      if (rx.aoe) {
        spawnRingVFX(e.x, e.y + 0.4, e.z, new THREE.Color(rx.color).getHex(), 5.5, 0.35);
        for (const other of enemies) {
          if (other !== e && other.alive && Math.hypot(other.x - e.x, other.z - e.z) < 5.5) {
            other.hp -= Math.round(dmg * 0.45);
            if (rx.swirlElement) {
              other.aura = rx.swirlElement;
              other.auraTimer = 6;
            }
            if (other.hp <= 0) killEnemy(other);
          }
        }
      }
      if (rx.consume) {
        e.aura = null;
        e.auraTimer = 0;
      }
    } else if (e.element !== element || !e.aura) {
      e.aura = element;
      e.auraTimer = 7.5;
    }
  }

  const finalDmg = Math.max(1, Math.round(dmg));
  e.hp -= finalDmg;
  e.hitFlash = 0.16;
  audio.playHit(isCrit);
  spawnFloatingText(e.x, e.y + (e.isBoss ? 4.4 : 2.2), e.z, String(finalDmg), isCrit ? '#ffe169' : color, isCrit ? 'crit' : '');

  if (knock && !e.isBoss && dist > 0.1) {
    const nx = (e.x - player.x) / dist;
    const nz = (e.z - player.z) / dist;
    e.vx += nx * 6.5;
    e.vz += nz * 6.5;
  }

  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (!e.alive) return;
  e.alive = false;
  e.hp = 0;
  e.respawnTimer = 28;
  e.group.visible = false;
  spawnBurstSparks(e.x, e.y + 1.2, e.z, ELEMENTS[e.element].hex, 26, 9);
  const reward = e.isBoss ? 120 : e.kind === 'raider' ? 25 : 15;
  state.primos += reward;
  addAdventureXp(e.isBoss ? 160 : 40);
  chargeEnergy(activeCharId, e.isBoss ? 50 : 22);
  showToast(`+${reward} ✦ Nguyên Thạch (${e.name})`);
  persist();
}

// === Interactions ===
let activeInteract = null;
function findNearestInteractable() {
  let best = null;
  let bestDist = Infinity;
  for (const item of world.interactables) {
    if (item.type === 'chest' && item.ref.opened) continue;
    const d = Math.hypot(player.x - item.x, player.z - item.z);
    if (d < item.radius && d < bestDist) {
      bestDist = d;
      best = item;
    }
  }
  return best;
}

function tryInteract() {
  if (!activeInteract) return;
  audio.unlock();
  const it = activeInteract;
  if (it.type === 'chest' && !it.ref.opened) {
    it.ref.opened = true;
    it.ref.aura.material.opacity = 0;
    state.openedChests.push(it.id);
    state.primos += it.ref.gems;
    addAdventureXp(65);
    healParty(1200);
    audio.playChestOpen();
    spawnBurstSparks(it.x, it.y + 0.8, it.z, 0xffe066, 28, 8);
    showToast(`🎁 Mở ${it.name}! +${it.ref.gems} Nguyên Thạch`);
    persist();
  } else if (it.type === 'waypoint') {
    if (!it.ref.unlocked) {
      it.ref.unlocked = true;
      it.ref.spire.material.color.setHex(0x45e8ff);
      it.ref.sprite.material.color.setHex(0x45e8ff);
      state.unlockedWaypoints.push(it.id);
      state.primos += 20;
      addAdventureXp(50);
      audio.playWindCrystal();
      spawnRingVFX(it.x, it.y + 0.2, it.z, 0x45e8ff, 5.5, 0.55);
      showToast(`✦ Đã mở khóa ${it.name} (+20 Nguyên Thạch)`);
      persist();
    } else {
      openMapModal();
    }
  } else if (it.type === 'statue') {
    healParty(99999);
    player.stamina = state.maxStamina;
    const collected = state.collectedOculi.length;
    const neededLv = state.statueLevel * 2;
    if (collected >= neededLv && state.statueLevel < 4) {
      state.statueLevel++;
      state.maxStamina += 25;
      player.stamina = state.maxStamina;
      state.primos += 100;
      audio.playChestOpen();
      showToast(`🌟 Trụ Cổ Phong Ấn Lv.${state.statueLevel}! Thể lực tối đa +25, +100 ✦`);
      persist();
    } else {
      audio.playWindCrystal();
      spawnRingVFX(it.x, it.y + 0.3, it.z, 0x61ffd2, 6.5, 0.6);
      showToast(`💚 Đã hồi đầy HP & Thể lực! (Tinh Thạch Gió: ${collected}/8)`);
    }
  } else if (it.type === 'cook') {
    healParty(4500);
    audio.playChestOpen();
    spawnBurstSparks(it.x, it.y + 0.8, it.z, 0xffaa44, 14, 4.5);
    showToast('🍗 Gà Nấu Hoa Ngọt! Cả đội hồi 4.500 HP');
  }
}
interactPrompt.addEventListener('click', tryInteract);

// === Wish / Gacha System ===
function performWish(count) {
  const cost = count * 160;
  if (state.primos < cost) {
    showToast('Không đủ Nguyên Thạch! Hãy mở rương, đánh quái hoặc tìm Tinh Thạch Gió.');
    return;
  }
  state.primos -= cost;
  const results = [];
  let maxRarity = 3;

  const fiveStarPool = CHARACTERS.filter((c) => c.rarity === 5 && c.id !== 'lumin');
  const fourStarChars = CHARACTERS.filter((c) => c.rarity === 4);
  const fourStarWeapons = WEAPON_LOOT.filter((w) => w.rarity === 4);
  const threeStarWeapons = WEAPON_LOOT.filter((w) => w.rarity === 3);

  for (let i = 0; i < count; i++) {
    state.pity5++;
    state.pity4++;
    let rarity = 3;
    const roll = Math.random();
    if (state.pity5 >= 25 || roll < 0.065) {
      rarity = 5;
      state.pity5 = 0;
      state.pity4 = 0;
    } else if (state.pity4 >= 10 || roll < 0.24) {
      rarity = 4;
      state.pity4 = 0;
    }

    if (rarity > maxRarity) maxRarity = rarity;

    if (rarity === 5) {
      const char = fiveStarPool[Math.floor(Math.random() * fiveStarPool.length)];
      const isNew = !state.unlockedChars.includes(char.id);
      if (isNew) {
        state.unlockedChars.push(char.id);
      } else {
        state.constellations[char.id] = (state.constellations[char.id] || 0) + 1;
      }
      results.push({ rarity: 5, name: char.name, sub: isNew ? `Nhân vật mới • ${ELEMENTS[char.element].name}` : `Cung Mệnh +1`, element: char.element });
    } else if (rarity === 4) {
      if (Math.random() < 0.55) {
        const char = fourStarChars[Math.floor(Math.random() * fourStarChars.length)];
        const isNew = !state.unlockedChars.includes(char.id);
        if (isNew) state.unlockedChars.push(char.id);
        else state.constellations[char.id] = (state.constellations[char.id] || 0) + 1;
        results.push({ rarity: 4, name: char.name, sub: isNew ? 'Nhân vật mới' : 'Cung Mệnh +1', element: char.element });
      } else {
        const wp = fourStarWeapons[Math.floor(Math.random() * fourStarWeapons.length)];
        state.weaponBonus += Math.round(wp.atkBonus * 0.25);
        results.push({ rarity: 4, name: wp.name, sub: `${wp.type} • ATK +${wp.atkBonus}` });
      }
    } else {
      const wp = threeStarWeapons[Math.floor(Math.random() * threeStarWeapons.length)];
      state.weaponBonus += 2;
      results.push({ rarity: 3, name: wp.name, sub: wp.type });
    }
  }
  persist();
  updateWishStatsUI();

  // Play meteor cutscene
  const anim = document.getElementById('wish-anim');
  const meteor = document.getElementById('wish-meteor');
  const resBox = document.getElementById('wish-results');
  const grid = document.getElementById('wish-cards-grid');
  const heading = document.getElementById('wish-results-heading');

  resBox.classList.add('hidden');
  meteor.className = 'wish-meteor';
  void meteor.offsetWidth;
  anim.classList.remove('hidden');
  meteor.classList.add(`shoot-${maxRarity}`);
  audio.playWishMeteor(maxRarity);

  setTimeout(() => {
    heading.textContent = maxRarity === 5 ? '🌟 Ánh Sao Vàng 5★ Giáng Lâm!' : maxRarity === 4 ? '✨ Kết Quả Cầu Nguyện (4★)' : 'Kết Quả Cầu Nguyện';
    grid.innerHTML = results
      .map(
        (r, i) => `
      <div class="wish-result-card r${r.rarity}" style="animation-delay:${i * 0.055}s">
        <div class="wish-stars">${'★'.repeat(r.rarity)}</div>
        <div class="wish-item-name">${r.name}</div>
        <div class="wish-item-sub">${r.sub}</div>
      </div>`
      )
      .join('');
    resBox.classList.remove('hidden');
  }, 1150);
}

// === Modals & UI Rendering ===
function openModal(id) {
  closeAllModals();
  modalOpen = true;
  document.getElementById(id).classList.remove('hidden');
}
function closeAllModals() {
  modalOpen = false;
  document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
  if (rigDemo) rigDemo.setActive(false);
}
document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', closeAllModals);
});

function updateWishStatsUI() {
  document.getElementById('wish-primo-count').textContent = state.primos;
  document.getElementById('wish-pity-5').textContent = state.pity5;
  document.getElementById('wish-pity-4').textContent = state.pity4;
  document.getElementById('primo-count').textContent = state.primos;
}

function openWishModal() {
  updateWishStatsUI();
  const feat = document.getElementById('wish-featured-row');
  feat.innerHTML = CHARACTERS.filter((c) => c.rarity === 5 && c.id !== 'lumin')
    .map((c) => `<span class="feat-pill" style="color:${ELEMENTS[c.element].light}">★5 ${c.name}</span>`)
    .join('');
  openModal('modal-wish');
}

document.getElementById('btn-pull-1').addEventListener('click', () => performWish(1));
document.getElementById('btn-pull-10').addEventListener('click', () => performWish(10));
document.getElementById('btn-wish-close-results').addEventListener('click', () => {
  document.getElementById('wish-anim').classList.add('hidden');
  renderPartyPanel();
});

let selectedRosterId = activeCharId;
function openPartyModal() {
  selectedRosterId = activeCharId;
  renderRosterModal();
  openModal('modal-party');
}

function renderRosterModal() {
  const list = document.getElementById('roster-list');
  list.innerHTML = CHARACTERS.map((c) => {
    const unlocked = state.unlockedChars.includes(c.id);
    const inParty = state.party.includes(c.id);
    const elem = ELEMENTS[c.element];
    return `
      <div class="roster-card ${selectedRosterId === c.id ? 'selected' : ''} ${!unlocked ? 'locked' : ''} ${inParty ? 'in-party' : ''}" data-char="${c.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong style="font-size:13.5px">${c.name}</strong>
          <span style="color:${elem.color};font-weight:800">${elem.symbol}</span>
        </div>
        <div style="font-size:11px;color:#b88a2e">${'★'.repeat(c.rarity)}</div>
        <div style="font-size:11px;color:#5b5548">${unlocked ? c.title : 'Chưa mở khóa'}</div>
      </div>`;
  }).join('');

  list.querySelectorAll('.roster-card').forEach((card) => {
    card.addEventListener('click', () => {
      selectedRosterId = card.dataset.char;
      renderRosterModal();
    });
  });

  const c = CHARACTERS.find((x) => x.id === selectedRosterId) || CHARACTERS[0];
  const unlocked = state.unlockedChars.includes(c.id);
  const inParty = state.party.includes(c.id);
  const elem = ELEMENTS[c.element];
  const con = state.constellations[c.id] || 0;
  const detail = document.getElementById('roster-detail');
  detail.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <h3 style="font-size:20px">${c.name}</h3>
      <span style="background:${elem.color};color:#10141c;font-weight:800;font-size:11px;padding:2px 9px;border-radius:99px">${elem.name}</span>
    </div>
    <p style="font-size:12.5px;color:#5b5548;margin-top:2px">${c.title} • ${'★'.repeat(c.rarity)} • Cung mệnh ${con}</p>
    <div class="detail-stats">
      <div class="detail-stat-box"><small>HP</small><strong>${c.baseHp}</strong></div>
      <div class="detail-stat-box"><small>ATK</small><strong>${c.baseAtk + state.weaponBonus * 4}</strong></div>
      <div class="detail-stat-box"><small>DEF</small><strong>${c.baseDef}</strong></div>
    </div>
    <div class="detail-skill"><b>E • ${c.skillName}:</b><br/>${c.skillDesc}</div>
    <div class="detail-skill"><b>Q • ${c.burstName}:</b><br/>${c.burstDesc}</div>
    <button class="btn-deploy" id="btn-deploy-char" ${!unlocked || inParty ? 'disabled' : ''} style="opacity:${!unlocked || inParty ? 0.5 : 1}">
      ${!unlocked ? 'Cần Cầu Nguyện để mở khóa' : inParty ? 'Đang trong đội hình' : `Đưa vào đội hình (thay vị trí ${activePartyIdx + 1})`}
    </button>
  `;

  document.getElementById('btn-deploy-char')?.addEventListener('click', () => {
    if (!unlocked || inParty) return;
    state.party[activePartyIdx] = c.id;
    mountCharacterRig(c.id);
    persist();
    renderPartyPanel();
    renderRosterModal();
    showToast(`Đã đưa ${c.name} vào đội hình!`);
  });
}

function openMapModal() {
  drawWorldMap();
  const tpList = document.getElementById('tp-list');
  tpList.innerHTML = WORLD_LANDMARKS.filter((l) => l.type === 'waypoint')
    .map((wp) => {
      const ok = state.unlockedWaypoints.includes(wp.id);
      return `<button class="tp-btn" data-wp="${wp.id}" ${!ok ? 'disabled' : ''}>${ok ? '✦ ' : '🔒 '}${wp.name}</button>`;
    })
    .join('');
  tpList.querySelectorAll('.tp-btn').forEach((btn) => {
    btn.addEventListener('click', () => teleportTo(btn.dataset.wp));
  });
  openModal('modal-map');
}

function teleportTo(wpId) {
  const lm = WORLD_LANDMARKS.find((l) => l.id === wpId);
  if (!lm) return;
  player.x = lm.x;
  player.z = lm.z + 2.5;
  player.y = getTerrainHeight(player.x, player.z) + 0.5;
  player.vy = 0;
  player.gliding = false;
  closeAllModals();
  spawnRingVFX(player.x, player.y + 0.4, player.z, 0x45e8ff, 5.2, 0.55);
  audio.playWindCrystal();
  showToast(`✦ Đã dịch chuyển đến ${lm.name}`);
}

function openClockModal() {
  const grid = document.getElementById('time-grid');
  grid.innerHTML = TIME_PRESETS.map(
    (p) => `<button class="time-btn" data-hour="${p.hour}">${p.label}<br/><small style="color:#6d6455">${String(Math.floor(p.hour)).padStart(2, '0')}:00</small></button>`
  ).join('');
  grid.querySelectorAll('.time-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.hour = parseFloat(b.dataset.hour);
      updateTimeOfDay(state.hour, world.skyMat, sunLight, hemiLight, scene, world.animated);
      renderer.shadowMap.needsUpdate = true;
      persist();
      closeAllModals();
      showToast(`Đã chuyển thời gian sang ${b.textContent.trim().split('\n')[0]}`);
    });
  });
  openModal('modal-clock');
}

// Map Rendering
function worldToMap(wx, wz, sizeW, sizeH) {
  const span = 175;
  return {
    mx: ((wx + span / 2) / span) * sizeW,
    my: ((wz + span / 2) / span) * sizeH,
  };
}

function drawWorldMap() {
  const w = worldMapCanvas.width;
  const h = worldMapCanvas.height;
  wmCtx.clearRect(0, 0, w, h);

  // Sample terrain colors smoothly
  const step = 4;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const wx = (x / w) * 175 - 87.5;
      const wz = (y / h) * 175 - 87.5;
      const th = getTerrainHeight(wx, wz);
      if (th < WATER_LEVEL - 0.6) wmCtx.fillStyle = '#33a3bd';
      else if (th < WATER_LEVEL) wmCtx.fillStyle = '#53c8d9';
      else if (th < WATER_LEVEL + 0.55) wmCtx.fillStyle = '#dfd0a2';
      else if (th > 16) wmCtx.fillStyle = '#9b968a';
      else if (th > 7) wmCtx.fillStyle = '#89bf65';
      else wmCtx.fillStyle = '#6dab55';
      wmCtx.fillRect(x, y, step, step);
    }
  }

  // Labels & Icons
  const drawDot = (wx, wz, color, r = 5, label = null, ox = null, oy = 4, align = 'left') => {
    const { mx, my } = worldToMap(wx, wz, w, h);
    wmCtx.fillStyle = color;
    wmCtx.beginPath();
    wmCtx.arc(mx, my, r, 0, Math.PI * 2);
    wmCtx.fill();
    wmCtx.strokeStyle = 'rgba(0,0,0,0.65)';
    wmCtx.lineWidth = 1.4;
    wmCtx.stroke();
    if (label) {
      const lx = mx + (ox !== null ? ox : r + 5);
      const ly = my + oy;
      wmCtx.font = 'bold 11px "Be Vietnam Pro", sans-serif';
      wmCtx.textAlign = align;
      wmCtx.fillStyle = '#fffaf0';
      wmCtx.strokeStyle = 'rgba(0,0,0,0.88)';
      wmCtx.lineWidth = 3.2;
      wmCtx.strokeText(label, lx, ly);
      wmCtx.fillText(label, lx, ly);
      wmCtx.textAlign = 'left';
    }
  };

  for (const ch of world.chests) {
    if (!ch.opened) drawDot(ch.x, ch.z, '#f2a93b', 4);
  }
  for (const oc of world.oculi) {
    if (!oc.collected) drawDot(oc.x, oc.z, '#7effdc', 4);
  }
  for (const wp of world.waypoints) {
    if (wp.id === 'wp_ruins') {
      drawDot(wp.x, wp.z, wp.unlocked ? '#45e8ff' : '#ff5a5a', 6, wp.name, 0, -11, 'center');
    } else if (wp.id === 'wp_windmill') {
      drawDot(wp.x, wp.z, wp.unlocked ? '#45e8ff' : '#ff5a5a', 6, wp.name, -9, 4, 'right');
    } else {
      drawDot(wp.x, wp.z, wp.unlocked ? '#45e8ff' : '#ff5a5a', 6, wp.name);
    }
  }
  drawDot(0, -22, '#34d4a8', 7, 'Thần Tượng', 11, 4, 'left');
  const boss = enemies.find((e) => e.isBoss && e.alive);
  if (boss) drawDot(boss.x + 1.5, boss.z + 2.5, '#ff3f3f', 7, 'Boss', 11, 14, 'left');

  const p = worldToMap(player.x, player.z, w, h);
  wmCtx.fillStyle = '#ffe059';
  wmCtx.beginPath();
  wmCtx.arc(p.mx, p.my, 7, 0, Math.PI * 2);
  wmCtx.fill();
  wmCtx.strokeStyle = '#1b1d24';
  wmCtx.lineWidth = 2;
  wmCtx.stroke();
}

function drawMinimap() {
  const s = minimapCanvas.width;
  const half = s / 2;
  mmCtx.clearRect(0, 0, s, s);
  mmCtx.save();
  mmCtx.beginPath();
  mmCtx.arc(half, half, half - 1, 0, Math.PI * 2);
  mmCtx.clip();

  mmCtx.fillStyle = '#5f9e52';
  mmCtx.fillRect(0, 0, s, s);

  const scale = 1.65;
  const cell = 8;
  for (let py = 0; py < s; py += cell) {
    for (let px = 0; px < s; px += cell) {
      const wx = player.x + (px - half) / scale;
      const wz = player.z + (py - half) / scale;
      const th = getTerrainHeight(wx, wz);
      if (th < WATER_LEVEL) mmCtx.fillStyle = '#3cb7cc';
      else if (th > 8) mmCtx.fillStyle = '#89bf65';
      else continue;
      mmCtx.fillRect(px, py, cell, cell);
    }
  }

  const plot = (wx, wz, color, r = 3) => {
    const mx = half + (wx - player.x) * scale;
    const my = half + (wz - player.z) * scale;
    if (Math.hypot(mx - half, my - half) > half - 4) return;
    mmCtx.fillStyle = color;
    mmCtx.beginPath();
    mmCtx.arc(mx, my, r, 0, Math.PI * 2);
    mmCtx.fill();
  };

  for (const ch of world.chests) if (!ch.opened) plot(ch.x, ch.z, '#f5b042', 3);
  for (const oc of world.oculi) if (!oc.collected) plot(oc.x, oc.z, '#7effdc', 3.2);
  for (const wp of world.waypoints) plot(wp.x, wp.z, wp.unlocked ? '#45e8ff' : '#ff5a5a', 3.5);
  plot(0, -22, '#34d4a8', 4.5);
  for (const e of enemies) if (e.alive) plot(e.x, e.z, e.isBoss ? '#ff2b2b' : '#ff6b52', e.isBoss ? 4.5 : 2.6);

  // Player directional arrow
  mmCtx.save();
  mmCtx.translate(half, half);
  mmCtx.rotate(-player.facing + Math.PI);
  mmCtx.fillStyle = '#ffe56b';
  mmCtx.beginPath();
  mmCtx.moveTo(0, -7);
  mmCtx.lineTo(5, 6);
  mmCtx.lineTo(0, 3);
  mmCtx.lineTo(-5, 6);
  mmCtx.closePath();
  mmCtx.fill();
  mmCtx.strokeStyle = '#1b1d24';
  mmCtx.lineWidth = 1.2;
  mmCtx.stroke();
  mmCtx.restore();

  mmCtx.restore();
}

// === HUD Sync ===
function refreshSkillIcons() {
  const c = getActiveChar();
  const elem = ELEMENTS[c.element];
  document.getElementById('skill-e-glyph').textContent = elem.symbol;
  document.getElementById('skill-q-glyph').textContent = elem.symbol;
  document.getElementById('btn-skill-q').style.setProperty('--elem-color', elem.color);
  document.getElementById('active-char-name').textContent = c.name;
}

function renderPartyPanel() {
  const panel = document.getElementById('party-panel');
  panel.innerHTML = state.party
    .map((id, i) => {
      const c = CHARACTERS.find((x) => x.id === id);
      if (!c) return '';
      const rt = charRuntime[id];
      const elem = ELEMENTS[c.element];
      const pct = Math.max(0, Math.min(100, (rt.hp / rt.maxHp) * 100));
      const ready = rt.energy >= c.burstCost && rt.burstCd <= 0;
      return `
        <div class="party-card ${id === activeCharId ? 'active' : ''}" data-slot="${i}">
          <div class="party-burst-orb ${ready ? 'ready' : ''}" style="--elem-color:${elem.color};color:${elem.light}">${elem.symbol}</div>
          <div class="party-info">
            <div class="party-name-row">
              <span>${c.name}</span>
              <span class="party-key">${i + 1}</span>
            </div>
            <div class="party-hp-bar"><span style="width:${pct}%;background:${pct < 30 ? 'var(--hp-low)' : pct < 60 ? 'var(--hp-warn)' : 'var(--hp-green)'}"></span></div>
          </div>
        </div>`;
    })
    .join('');

  panel.querySelectorAll('.party-card').forEach((card) => {
    card.addEventListener('click', () => switchPartySlot(parseInt(card.dataset.slot, 10)));
  });
}

function updateHUD() {
  const c = getActiveChar();
  const rt = charRuntime[c.id];
  const pct = Math.max(0, Math.min(100, (rt.hp / rt.maxHp) * 100));
  document.getElementById('player-hp-fill').style.width = `${pct}%`;
  document.getElementById('player-hp-fill').style.background =
    pct < 30 ? 'linear-gradient(90deg,#d93f3f,#ff6e6e)' : pct < 60 ? 'linear-gradient(90deg,#d99329,#f5c258)' : 'linear-gradient(90deg,#5ec443,#8ce365)';
  document.getElementById('player-hp-text').textContent = `${Math.round(rt.hp)} / ${rt.maxHp}`;
  document.getElementById('active-char-lvl').textContent = 15 + state.ar;
  document.getElementById('ar-value').textContent = state.ar;
  document.getElementById('primo-count').textContent = state.primos;
  document.getElementById('time-label').textContent = `${String(Math.floor(state.hour)).padStart(2, '0')}:00`;
  document.getElementById('shield-badge').classList.toggle('hidden', player.shield <= 0);

  // Quest text update
  document.getElementById('quest-progress').textContent = `Rương: ${state.openedChests.length}/${world.chests.length} • Tinh Thạch Gió: ${state.collectedOculi.length}/8`;
  const boss = enemies.find((e) => e.isBoss);
  if (state.openedChests.length < 2) {
    document.getElementById('quest-text').textContent = 'Mở Rương Báu & khám phá Thần Tượng';
  } else if (boss && boss.alive) {
    document.getElementById('quest-text').textContent = 'Đánh bại Thủ Vệ Di Tích phía Bắc';
  } else {
    document.getElementById('quest-text').textContent = 'Tự do phiêu lưu & thu thập Tinh Thạch Gió!';
  }

  // Skill cooldowns
  const btnE = document.getElementById('btn-skill-e');
  const cdE = document.getElementById('cd-e-num');
  const ovE = document.getElementById('cd-e-overlay');
  const eOnCd = rt.skillCd > 0;
  btnE.classList.toggle('on-cd', eOnCd);
  if (eOnCd) {
    cdE.textContent = rt.skillCd.toFixed(1);
    ovE.style.opacity = '1';
  } else {
    cdE.textContent = '';
    ovE.style.opacity = '0';
  }

  const fillQ = document.getElementById('burst-energy-fill');
  const btnQ = document.getElementById('btn-skill-q');
  const cdQ = document.getElementById('cd-q-num');
  fillQ.style.width = `${Math.min(100, rt.energy)}%`;
  const qOnCd = rt.burstCd > 0;
  const qReady = rt.energy >= c.burstCost && !qOnCd;
  btnQ.classList.toggle('ready', qReady);
  btnQ.classList.toggle('on-cd', qOnCd);
  cdQ.textContent = qOnCd ? rt.burstCd.toFixed(1) : '';

  // Stamina wheel
  const sRatio = player.stamina / state.maxStamina;
  staminaArc.style.strokeDashoffset = String(150.8 * (1 - sRatio));
  staminaArc.classList.toggle('low', sRatio < 0.25);
  staminaWrap.classList.toggle('visible', sRatio < 0.99 || player.gliding);

  // Interact prompt
  activeInteract = findNearestInteractable();
  if (activeInteract) {
    interactPrompt.classList.remove('hidden');
    interactLabel.textContent =
      activeInteract.type === 'chest'
        ? `Mở ${activeInteract.name}`
        : activeInteract.type === 'waypoint'
        ? activeInteract.ref.unlocked
          ? `Bản đồ: ${activeInteract.name}`
          : `Mở khóa ${activeInteract.name}`
        : activeInteract.name;
  } else {
    interactPrompt.classList.add('hidden');
  }

  // Periodic light refresh for party HP bars
  renderPartyPanel();
}

// Button bindings
document.getElementById('btn-wish').addEventListener('click', openWishModal);
document.getElementById('btn-party').addEventListener('click', openPartyModal);
document.getElementById('btn-map').addEventListener('click', openMapModal);
document.getElementById('btn-open-map').addEventListener('click', openMapModal);
document.getElementById('btn-clock').addEventListener('click', openClockModal);
document.getElementById('btn-title-help').addEventListener('click', () => openModal('modal-help'));
document.getElementById('btn-skill-e').addEventListener('click', castElementalSkill);
document.getElementById('btn-skill-q').addEventListener('click', castElementalBurst);
document.getElementById('btn-atk').addEventListener('click', performAttack);
document.getElementById('btn-audio').addEventListener('click', () => {
  audio.unlock();
  const m = audio.toggleMute();
  showToast(m ? '🔇 Đã tắt âm thanh' : '🔊 Đã bật âm thanh');
});
document.getElementById('btn-reset-save').addEventListener('click', () => {
  localStorage.removeItem(SAVE_KEY);
  location.reload();
});

function startGame() {
  if (gameStarted) return;
  gameStarted = true;
  audio.unlock();
  if (world.animated.titleIslands) world.animated.titleIslands.visible = false;
  camera.position.set(player.x + Math.sin(camYaw) * camDist, player.y + 3.5, player.z + Math.cos(camYaw) * camDist);
  camera.lookAt(player.x, player.y + 1.75, player.z);
  renderer.shadowMap.needsUpdate = true;
  titleScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  renderPartyPanel();
  showToast('Chào mừng đến đồng cỏ Phong Khởi! Mở rương & hiến tế Tinh Thạch Gió.');
}
document.getElementById('btn-start').addEventListener('click', startGame);

// === Spine Rig Lab ===
let rigDemo = null;
let rigPaused = false;
function openRigLab() {
  openModal('modal-rig-lab');
  if (!rigDemo) {
    rigDemo = new DemoScene(document.getElementById('rig-demo-canvas'), spineSettings);
    rigDemo.setPreset(document.getElementById('rig-preset').value);
    rigDemo.setShowMesh(document.getElementById('rig-show-mesh').checked);
    rigDemo.setShowDebugBones(document.getElementById('rig-show-debug').checked);
    rigDemo.setShowAxes(document.getElementById('rig-show-axes').checked);
  }
  rigDemo.setActive(true);
  rigDemo.resize();
}
document.getElementById('btn-title-rig').addEventListener('click', openRigLab);
document.getElementById('btn-rig-lab').addEventListener('click', openRigLab);
document.getElementById('rig-preset').addEventListener('change', (event) => {
  rigDemo?.setPreset(event.target.value);
});

const rigRangeBindings = [
  ['rig-counter', 'counterRotationStrength', 'rig-counter-value', 2],
  ['rig-phase', 'phaseDelay', 'rig-phase-value', 2],
  ['rig-stiffness', 'springStiffness', 'rig-stiffness-value', 0],
  ['rig-damping', 'springDamping', 'rig-damping-value', 1],
  ['rig-wave', 'waveAmplitude', 'rig-wave-value', 3],
  ['rig-time', 'timeScale', 'rig-time-value', 2],
];
for (const [inputId, settingKey, outputId, digits] of rigRangeBindings) {
  const input = document.getElementById(inputId);
  const output = document.getElementById(outputId);
  input.addEventListener('input', () => {
    const value = Number(input.value);
    spineSettings[settingKey] = value;
    output.value = value.toFixed(digits);
    output.textContent = value.toFixed(digits);
  });
}
document.getElementById('rig-show-mesh').addEventListener('change', (event) => {
  rigDemo?.setShowMesh(event.target.checked);
});
document.getElementById('rig-show-debug').addEventListener('change', (event) => {
  showSpineDebug = event.target.checked;
  activeRig?.debugHelper.setEnabled(showSpineDebug);
  rigDemo?.setShowDebugBones(showSpineDebug);
});
document.getElementById('rig-show-axes').addEventListener('change', (event) => {
  showSpineAxes = event.target.checked;
  activeRig?.debugHelper.setAxesVisible(showSpineAxes);
  rigDemo?.setShowAxes(showSpineAxes);
});
document.getElementById('rig-pause').addEventListener('click', () => {
  rigPaused = !rigPaused;
  rigDemo?.setPaused(rigPaused);
  document.getElementById('rig-pause').textContent = rigPaused ? 'Resume' : 'Pause';
});
document.getElementById('rig-step').addEventListener('click', () => rigDemo?.stepFrame());

// Resize handler
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// === Main Game Loop ===
let lastTime = performance.now();
let uiAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // Hit-stop micro freeze for crunchy combat feel
  let dt = rawDt;
  if (player.hitStop > 0) {
    player.hitStop -= rawDt;
    dt *= 0.25;
  }

  // World ambiance animations
  if (world.animated.windmillBlades) {
    world.animated.windmillBlades.rotation.z -= rawDt * 0.65;
  }
  if (world.animated.statueOrb) {
    world.animated.statueOrb.rotation.y += rawDt * 1.1;
    world.animated.statueOrb.position.y = 6.4 + Math.sin(now * 0.002) * 0.25;
  }
  if (world.animated.water) {
    world.animated.water.position.y = WATER_LEVEL + Math.sin(now * 0.0014) * 0.08;
  }
  if (world.animated.windPillars) {
    for (const material of world.animated.windPillars) material.uniforms.uTime.value = now * 0.001;
  }
  for (const cl of world.animated.clouds) {
    cl.userData.angle += rawDt * 0.008 * cl.userData.speed;
    cl.position.x = Math.cos(cl.userData.angle) * cl.userData.rad;
    cl.position.z = Math.sin(cl.userData.angle) * cl.userData.rad;
  }
  if (world.animated.dandelions) {
    world.animated.dandelions.rotation.y += rawDt * 0.025;
    world.animated.dandelions.position.y = Math.sin(now * 0.0008) * 0.6;
  }
  for (const f of world.animated.fireParticles) {
    f.scale.set(1, 0.85 + Math.sin(now * 0.02) * 0.22, 1);
  }
  for (const ch of world.chests) {
    if (ch.opened && ch.lidPivot.rotation.x > -1.1) {
      ch.lidPivot.rotation.x = Math.max(-1.1, ch.lidPivot.rotation.x - rawDt * 3.5);
    }
  }
  for (const wp of world.waypoints) {
    wp.spire.rotation.y += rawDt * 1.2;
  }
  for (const oc of world.oculi) {
    if (oc.collected) continue;
    oc.group.position.y = oc.baseY + Math.sin(now * 0.003 + oc.x) * 0.35;
    oc.group.rotation.y += rawDt * 1.4;
    oc.ring.rotation.x = Math.sin(now * 0.002) * 0.8;
    // Collect check!
    if (gameStarted && Math.hypot(player.x - oc.x, player.z - oc.z) < 2.2 && Math.abs(player.y + 1.2 - oc.group.position.y) < 2.6) {
      oc.collected = true;
      oc.group.visible = false;
      state.collectedOculi.push(oc.id);
      state.primos += 50;
      addAdventureXp(80);
      audio.playWindCrystal();
      spawnBurstSparks(oc.x, oc.group.position.y, oc.z, 0x7effdc, 24, 7.5);
      showToast(`✦ Thu thập Tinh Thạch Gió! (${state.collectedOculi.length}/8) +50 Nguyên Thạch`);
      persist();
    }
  }
  for (const u of world.updrafts) {
    u.group.rotation.y += rawDt * 2.2;
    if (gameStarted && Math.hypot(player.x - u.x, player.z - u.z) < 2.9 && player.y < u.y + 18) {
      player.vy = Math.max(player.vy, u.power * 0.65);
      player.grounded = false;
      player.gliding = true;
    }
  }

  // Cooldowns & timers
  for (const id of Object.keys(charRuntime)) {
    const rt = charRuntime[id];
    if (rt.skillCd > 0) rt.skillCd = Math.max(0, rt.skillCd - rawDt);
    if (rt.burstCd > 0) rt.burstCd = Math.max(0, rt.burstCd - rawDt);
  }
  if (player.attackTimer > 0) player.attackTimer -= rawDt;
  if (player.dashTimer > 0) player.dashTimer -= rawDt;
  if (player.invulnTimer > 0) player.invulnTimer -= rawDt;
  if (player.shieldTimer > 0) {
    player.shieldTimer -= rawDt;
    if (player.shieldTimer <= 0) player.shield = 0;
  }
  if (player.comboResetTimer > 0) {
    player.comboResetTimer -= rawDt;
    if (player.comboResetTimer <= 0) player.comboStep = 0;
  }

  // Player Movement (when started & no modal open)
  let moving = false;
  if (gameStarted && !modalOpen) {
    let moveX = touchMoveVec.x;
    let moveZ = touchMoveVec.y;
    if (keys['w'] || keys['arrowup']) moveZ -= 1;
    if (keys['s'] || keys['arrowdown']) moveZ += 1;
    if (keys['a'] || keys['arrowleft']) moveX -= 1;
    if (keys['d'] || keys['arrowright']) moveX += 1;

    const len = Math.hypot(moveX, moveZ);
    const sprinting = keys['shift'] && len > 0.1 && player.stamina > 1 && player.grounded;
    const baseSpeed = 8.4 * getActiveChar().speed;
    const speed = player.gliding ? baseSpeed * 1.1 : sprinting ? baseSpeed * 1.62 : baseSpeed;

    if (len > 0.08 && player.dashTimer <= 0) {
      moving = true;
      moveX /= len;
      moveZ /= len;
      // Move relative to camera yaw
      const sin = Math.sin(camYaw);
      const cos = Math.cos(camYaw);
      const wx = moveX * cos + moveZ * sin;
      const wz = -moveX * sin + moveZ * cos;
      player.vx = wx * speed;
      player.vz = wz * speed;
      const targetFacing = Math.atan2(wx, wz);
      let diff = targetFacing - player.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.facing += diff * Math.min(1, rawDt * 12);
    } else if (player.dashTimer <= 0) {
      player.vx *= Math.pow(0.001, rawDt);
      player.vz *= Math.pow(0.001, rawDt);
    }

    // Stamina management
    if (sprinting) {
      player.stamina = Math.max(0, player.stamina - rawDt * 20);
    } else if (player.gliding) {
      player.stamina = Math.max(0, player.stamina - rawDt * 7.5);
      if (player.stamina <= 0) player.gliding = false;
    } else if (player.grounded) {
      player.stamina = Math.min(state.maxStamina, player.stamina + rawDt * 28);
    }

    // Gravity & Wind Glider physics
    if (player.gliding) {
      player.vy = Math.max(player.vy - 6.0 * dt, -2.2);
    } else {
      player.vy -= 26.5 * dt;
    }

    player.x += player.vx * dt;
    player.z += player.vz * dt;
    player.y += player.vy * dt;

    // World boundary clamp
    const distOrigin = Math.hypot(player.x, player.z);
    if (distOrigin > WORLD_RADIUS - 8) {
      const ang = Math.atan2(player.z, player.x);
      player.x = Math.cos(ang) * (WORLD_RADIUS - 8);
      player.z = Math.sin(ang) * (WORLD_RADIUS - 8);
    }

    // Ground & Bridge collision
    let groundY = getTerrainHeight(player.x, player.z);
    // Stone bridge surface at (-20.5, -6)
    if (Math.abs(player.x + 20.5) < 9.5 && Math.abs(player.z + 6) < 2.8) {
      groundY = Math.max(groundY, WATER_LEVEL + 2.45);
    }
    // Keep player above deep water gently (shallow wade/swim recovery)
    if (groundY < WATER_LEVEL - 0.5) {
      groundY = WATER_LEVEL - 0.5;
    }

    if (player.y <= groundY) {
      player.y = groundY;
      player.vy = 0;
      player.grounded = true;
      player.gliding = false;
    } else if (player.y - groundY > 0.45) {
      player.grounded = false;
    }
  }

  // Animate active character rig
  if (activeRig) {
    activeRig.root.position.set(player.x, player.y, player.z);
    activeRig.root.rotation.y = player.facing;
    activeRig.glider.visible = player.gliding;

    if (moving && player.grounded) {
      player.animTime += rawDt * (keys['shift'] ? 14 : 9.5);
      const swing = Math.sin(player.animTime) * 0.65;
      activeRig.leftLeg.rotation.x = swing;
      activeRig.rightLeg.rotation.x = -swing;
      activeRig.leftArm.rotation.x = -swing * 0.7;
      activeRig.rightArm.rotation.x = player.attackTimer > 0 ? -1.4 : swing * 0.6;
      activeRig.capePivot.rotation.x = 0.55 + Math.sin(player.animTime * 2) * 0.14;
    } else if (player.gliding) {
      activeRig.leftLeg.rotation.x = 0.25;
      activeRig.rightLeg.rotation.x = 0.45;
      activeRig.leftArm.rotation.x = -2.3;
      activeRig.rightArm.rotation.x = -2.3;
      activeRig.capePivot.rotation.x = 0.95 + Math.sin(now * 0.01) * 0.08;
    } else {
      activeRig.leftLeg.rotation.x *= 0.85;
      activeRig.rightLeg.rotation.x *= 0.85;
      activeRig.leftArm.rotation.x *= 0.85;
      activeRig.rightArm.rotation.x = player.attackTimer > 0 ? -1.55 + Math.sin(now * 0.04) * 0.4 : activeRig.rightArm.rotation.x * 0.85;
      activeRig.capePivot.rotation.x = 0.16 + Math.sin(now * 0.0025) * 0.06;
    }

    // Track nearest enemy with spine/neck/head lookTarget
    let nearestEnemy = null;
    let nearestDist = 11;
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - player.x, e.z - player.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestEnemy = e;
      }
    }
    if (nearestEnemy) {
      if (!spineMotionInput.lookTarget) spineMotionInput.lookTarget = new THREE.Vector3();
      spineMotionInput.lookTarget.set(nearestEnemy.x, nearestEnemy.y + 1.2, nearestEnemy.z);
      spineMotionInput.lookBlend = 0.72;
    } else {
      spineMotionInput.lookTarget = null;
      spineMotionInput.lookBlend = 0;
    }

    const facingDelta = Math.atan2(Math.sin(player.facing - previousRigFacing), Math.cos(player.facing - previousRigFacing));
    previousRigFacing = player.facing;
    spineMotionInput.mode = player.dashTimer > 0 ? 'Strafe/Dodge' : moving && keys['shift'] ? 'Run' : moving ? 'Walk' : 'Idle Breathing';
    spineMotionInput.gaitPhase = player.animTime;
    spineMotionInput.speed = Math.hypot(player.vx, player.vz);
    spineMotionInput.movementAmount = Math.min(1, spineMotionInput.speed / 8.5);
    spineMotionInput.turnRate = rawDt > 0 ? Math.max(-5.2, Math.min(5.2, facingDelta / rawDt)) : 0;
    spineMotionInput.strafe = (keys['d'] ? 1 : 0) - (keys['a'] ? 1 : 0);
    activeRig.spineSolver.update(rawDt, spineMotionInput);
    activeRig.debugHelper.update(activeRig.spineSolver);

    if (activeRig.hero) {
      const hb = activeRig.hero.bones;
      if (moving && player.grounded) {
        const s = Math.sin(player.animTime);
        hb.calf_L.rotation.x = Math.max(0, -s * 0.75);
        hb.calf_R.rotation.x = Math.max(0, s * 0.75);
        hb.forearm_L.rotation.x = -0.35 - Math.max(0, -s * 0.35);
        hb.forearm_R.rotation.x = player.attackTimer > 0 ? -0.5 : -0.35 - Math.max(0, s * 0.35);
        hb.skirtBack.rotation.x = 0.24 + Math.abs(s) * 0.14;
        hb.hairTail.rotation.x = 0.32 + Math.sin(player.animTime * 2) * 0.12;
      } else {
        hb.calf_L.rotation.x *= 0.85;
        hb.calf_R.rotation.x *= 0.85;
        hb.forearm_L.rotation.x *= 0.85;
        hb.forearm_R.rotation.x *= 0.85;
        hb.skirtBack.rotation.x *= 0.85;
        hb.hairTail.rotation.x = 0.08 + Math.sin(now * 0.0022) * 0.04;
      }
      activeRig.hero.updateParticles(rawDt, now * 0.001);
    }
  }

  // Cached shadow map: refresh only after meaningful player displacement.
  const shadowDx = player.x - shadowPlayerStamp.x;
  const shadowDy = player.y - shadowPlayerStamp.y;
  const shadowDz = player.z - shadowPlayerStamp.z;
  if (shadowDx * shadowDx + shadowDy * shadowDy + shadowDz * shadowDz > 0.035 * 0.035) {
    shadowMoveTimer += rawDt;
    if (shadowMoveTimer >= 0.055) {
      renderer.shadowMap.needsUpdate = true;
      shadowPlayerStamp.set(player.x, player.y, player.z);
      shadowMoveTimer = 0;
    }
  } else {
    shadowMoveTimer = 0;
  }

  // Enemy AI & Floating HP Bars
  for (const e of enemies) {
    const bar = enemyBarEls.get(e.id);
    if (!e.alive) {
      bar.root.style.opacity = '0';
      e.respawnTimer -= rawDt;
      if (e.respawnTimer <= 0) {
        e.alive = true;
        e.hp = e.maxHp;
        e.x = e.homeX;
        e.z = e.homeZ;
        e.aura = null;
        e.freezeTimer = 0;
        e.group.visible = true;
      }
      continue;
    }

    if (e.auraTimer > 0) {
      e.auraTimer -= rawDt;
      if (e.auraTimer <= 0) e.aura = null;
    }
    if (e.freezeTimer > 0) e.freezeTimer -= rawDt;
    if (e.hitFlash > 0) e.hitFlash -= rawDt;

    e.x += e.vx * dt;
    e.z += e.vz * dt;
    e.vx *= Math.pow(0.01, dt);
    e.vz *= Math.pow(0.01, dt);

    const dx = player.x - e.x;
    const dz = player.z - e.z;
    const dist = Math.hypot(dx, dz);

    if (gameStarted && e.freezeTimer <= 0 && dist < 17 && !modalOpen) {
      e.group.rotation.y = Math.atan2(dx, dz);
      const stopR = e.isBoss ? 3.8 : 2.3;
      if (dist > stopR) {
        const spd = e.isBoss ? 2.5 : e.kind === 'slime' ? 2.9 : 3.6;
        e.x += (dx / dist) * spd * dt;
        e.z += (dz / dist) * spd * dt;
      } else {
        e.atkCooldown -= rawDt;
        if (e.atkCooldown <= 0) {
          e.atkCooldown = e.isBoss ? 2.6 : 2.1;
          spawnRingVFX(e.x, e.y + 0.25, e.z, ELEMENTS[e.element].hex, e.isBoss ? 4.8 : 2.8, 0.36);
          if (player.invulnTimer <= 0) {
            let dmg = e.atk;
            if (player.shield > 0) {
              const absorbed = Math.min(player.shield, dmg);
              player.shield -= absorbed;
              dmg -= absorbed;
            }
            if (dmg > 0) {
              const rt = charRuntime[activeCharId];
              rt.hp = Math.max(0, rt.hp - dmg);
              spawnFloatingText(player.x, player.y + 2.2, player.z, `-${dmg}`, '#ff6b6b');
              if (rt.hp <= 0) {
                rt.hp = Math.round(rt.maxHp * 0.65);
                teleportTo('wp_meadow');
                showToast('Thần Tượng đã đưa bạn về nơi an toàn và hồi phục HP!');
              }
            }
          }
        }
      }
    }

    e.y = getTerrainHeight(e.x, e.z);
    const bounce = e.kind === 'slime' && e.freezeTimer <= 0 ? Math.abs(Math.sin(now * 0.005 + e.bobOffset)) * 0.32 : 0;
    e.group.position.set(e.x, e.y + bounce, e.z);

    // Project HP bar
    tmpVec.set(e.x, e.y + (e.isBoss ? 4.9 : 2.45), e.z);
    tmpVec.project(camera);
    const visible = tmpVec.z < 1 && dist < 36 && gameStarted;
    bar.root.style.opacity = visible ? '1' : '0';
    if (visible) {
      bar.root.style.left = `${(tmpVec.x * 0.5 + 0.5) * window.innerWidth}px`;
      bar.root.style.top = `${(-tmpVec.y * 0.5 + 0.5) * window.innerHeight}px`;
      bar.fill.style.width = `${Math.max(0, (e.hp / e.maxHp) * 100)}%`;
      bar.root.classList.toggle('frozen', e.freezeTimer > 0);
      if (e.aura) {
        const ae = ELEMENTS[e.aura];
        bar.auraSlot.innerHTML = `<span class="aura-dot" style="background:${ae.color}">${ae.symbol}</span>`;
      } else {
        bar.auraSlot.innerHTML = '';
      }
    }
  }

  // Update VFX
  for (let i = vfxList.length - 1; i >= 0; i--) {
    const v = vfxList[i];
    v.age += rawDt;
    const t = v.age / v.duration;
    if (t >= 1) {
      scene.remove(v.mesh);
      v.mesh.geometry.dispose();
      v.mesh.material.dispose();
      vfxList.splice(i, 1);
      continue;
    }
    if (v.type === 'ring' || v.type === 'slash') {
      const s = v.startScale + (v.endScale - v.startScale) * t;
      v.mesh.scale.setScalar(s);
      v.mesh.material.opacity = (1 - t) * 0.92;
    } else if (v.type === 'spark') {
      v.mesh.position.x += v.vx * rawDt;
      v.mesh.position.y += v.vy * rawDt;
      v.mesh.position.z += v.vz * rawDt;
      v.vy -= 14 * rawDt;
      v.mesh.material.opacity = 1 - t;
      v.mesh.scale.setScalar(1 - t * 0.65);
    }
  }

  // Camera follow (cinematic orbit on title screen, smooth third-person in-game)
  if (!gameStarted) {
    const orbitA = now * 0.000055;
    camera.position.set(Math.sin(orbitA) * 5.5, 42 + Math.sin(now * 0.00032) * 1.0, 31 + Math.cos(orbitA) * 2.5);
    camera.lookAt(Math.sin(orbitA) * 1.4, 15, -78);
  } else {
    const targetX = player.x;
    const targetY = player.y + 1.85;
    const targetZ = player.z;
    const horiz = Math.cos(camPitch) * camDist;
    const vert = Math.sin(camPitch) * camDist + 1.2;
    let cx = targetX + Math.sin(camYaw) * horiz;
    let cz = targetZ + Math.cos(camYaw) * horiz;
    let cy = Math.max(getTerrainHeight(cx, cz) + 1.4, targetY + vert);
    if (camShake > 0) {
      camShake = Math.max(0, camShake - rawDt * 2.2);
      cx += (Math.random() - 0.5) * camShake;
      cy += (Math.random() - 0.5) * camShake;
    }
    cameraTargetPosition.set(cx, cy, cz);
    camera.position.lerp(cameraTargetPosition, Math.min(1, rawDt * 11));
    camera.lookAt(targetX, targetY, targetZ);
  }

  renderer.render(scene, camera);

  // Throttled UI update (~12fps for smooth bars & minimap without wasting CPU)
  uiAccum += rawDt;
  if (gameStarted && uiAccum > 0.08) {
    uiAccum = 0;
    updateHUD();
    drawMinimap();
  }
}

refreshSkillIcons();
renderPartyPanel();

// Spawn 3 Cel-Shaded Mist Guardians (one per Scenic Map)
const celCompanions = [
  new CelMistCharacter(scene, 4.5, getTerrainHeight(4.5, 16) + 0.6, 16, 'Zhongli'),
  new CelMistCharacter(scene, -34, getTerrainHeight(-34, -52) + 0.6, -52, 'Hu Tao'),
  new CelMistCharacter(scene, -39, getTerrainHeight(-39, 22) + 0.6, 22, 'Keqing'),
];

const attackSystem = new AttackSystem(scene);
spawnPolygonEnemies(scene, 15, 20, 0, getTerrainHeight(0, 12) + 1.0, 12);

addEventListener('keydown', (e) => {
  if (!e.repeat && e.code === 'Space' && gameStarted) {
    polygonAttack(scene, new THREE.Vector3(player.x, player.y + 0.8, player.z));
  }
});

let _lastHookTime = performance.now();
const _origAnimHook = () => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - _lastHookTime) * 0.001);
  _lastHookTime = now;
  const moodIdx = state.hour >= 19 || state.hour < 6 ? 2 : state.hour >= 16 ? 1 : 0;
  const t = now * 0.001;
  for (const c of celCompanions) c.update(t, dt, moodIdx);
  updatePolygonCombat(scene, dt, t, getTerrainHeight(0, 12) + 1.0);
  attackSystem.update(dt);
  if (player.attackTimer > 0.16) {
    polygonAttack(scene, new THREE.Vector3(player.x, player.y + 0.8, player.z));
  }
  requestAnimationFrame(_origAnimHook);
};
requestAnimationFrame(_origAnimHook);

requestAnimationFrame(animate);


// === 3 Scenic Map Switcher ===
const SCENIC_MAPS = [
  { name: 'Map 1 · Đảo Phong Khởi', x: 0, z: 18, hour: 9.2 },
  { name: 'Map 2 · Di Tích Hoàng Hôn', x: -38, z: -56, hour: 17.7 },
  { name: 'Map 3 · Hồ Lam Ngọc Đêm Sao', x: -42, z: 24, hour: 22.5 },
];
const scenicBtns = document.querySelectorAll('#scenic-map-bar .scenic-btn');
scenicBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const idx = Number(btn.getAttribute('data-map'));
    const m = SCENIC_MAPS[idx];
    if (!m) return;
    scenicBtns.forEach((b, i) => b.classList.toggle('active', i === idx));
    player.x = m.x;
    player.z = m.z;
    player.y = getTerrainHeight(m.x, m.z) + 0.5;
    player.vx = player.vy = player.vz = 0;
    player.gliding = false;
    state.hour = m.hour;
    updateTimeOfDay(THREE, scene, sunLight, hemiLight, state.hour, worldRefs);
    persist();
    if (typeof showToast === 'function') showToast(`Đã chuyển đến ${m.name}`);
  });
});
