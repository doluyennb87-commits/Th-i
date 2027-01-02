import * as T from 'three';
import { Character } from './character';

const { sin, cos } = Math;

interface Enemy {
  mesh: T.Mesh<T.IcosahedronGeometry, T.MeshStandardMaterial>;
  hp: number;
  maxHp: number;
  speed: number;
  offset: number;
}

const enemies: Enemy[] = [];
const damageTexts: { sprite: T.Sprite; life: number; vy: number }[] = [];
const explosions: { sprite: T.Sprite; life: number; maxLife: number }[] = [];

const glowCanvas = document.createElement('canvas');
glowCanvas.width = 64;
glowCanvas.height = 64;
const gCtx = glowCanvas.getContext('2d')!;
const grad = gCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
grad.addColorStop(0, 'rgba(255,255,255,1)');
grad.addColorStop(0.4, 'rgba(255,200,100,0.6)');
grad.addColorStop(1, 'rgba(255,120,0,0)');
gCtx.fillStyle = grad;
gCtx.fillRect(0, 0, 64, 64);
const glowTex = new T.CanvasTexture(glowCanvas);

function createGlow(
  scene: T.Scene,
  x: number,
  y: number,
  z: number,
  size: number,
  color: number,
  opacity: number,
) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTex,
      color,
      transparent: true,
      opacity,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  sprite.position.set(x, y, z);
  sprite.scale.setScalar(size);
  scene.add(sprite);
  return sprite;
}

export function spawnEnemies(scene: T.Scene, count: number, radius: number, centerX = 0, centerY = 1, centerZ = 0) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const x = centerX + cos(angle) * radius;
    const z = centerZ + sin(angle) * radius;

    const geo = new T.IcosahedronGeometry(0.8, 1);
    const mat = new T.MeshStandardMaterial({
      color: 0x8b0000,
      emissive: 0x330000,
      roughness: 0.78,
    });

    const enemyMesh = new T.Mesh(geo, mat);
    enemyMesh.position.set(x, centerY, z);
    enemyMesh.castShadow = true;
    scene.add(enemyMesh);

    enemies.push({
      mesh: enemyMesh,
      hp: 100,
      maxHp: 100,
      speed: 0.5 + Math.random() * 0.5,
      offset: Math.random() * 100,
    });
  }
}

export function attack(scene: T.Scene, player: Character | T.Vector3) {
  const playerPos = player instanceof Character ? player.group.position : player;
  const attackRange = 3.5;

  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    const dist = playerPos.distanceTo(enemy.mesh.position);
    if (dist < attackRange) {
      takeDamage(scene, enemy, 25);
      createHitEffect(scene, enemy.mesh.position);

      const dir = enemy.mesh.position.clone().sub(playerPos).normalize();
      enemy.mesh.position.addScaledVector(dir, 0.8);
    }
  }
}

function takeDamage(scene: T.Scene, enemy: Enemy, amount: number) {
  enemy.hp -= amount;
  showDamageNumber(scene, enemy.mesh.position, amount);

  const origColor = enemy.mesh.material.color.getHex();
  enemy.mesh.material.color.setHex(0xffffff);
  setTimeout(() => {
    if (enemy.mesh && enemies.includes(enemy)) {
      enemy.mesh.material.color.setHex(origColor);
    }
  }, 100);

  if (enemy.hp <= 0) {
    killEnemy(scene, enemy);
  }
}

function killEnemy(scene: T.Scene, enemy: Enemy) {
  for (let i = 0; i < 12; i++) {
    const s = createGlow(
      scene,
      enemy.mesh.position.x + (Math.random() - 0.5) * 1.2,
      enemy.mesh.position.y + (Math.random() - 0.5) * 1.2,
      enemy.mesh.position.z + (Math.random() - 0.5) * 1.2,
      1.5 + Math.random() * 2,
      0xffaa00,
      0.9,
    );
    explosions.push({ sprite: s, life: 0.55, maxLife: 0.55 });
  }
  scene.remove(enemy.mesh);
  const idx = enemies.indexOf(enemy);
  if (idx > -1) enemies.splice(idx, 1);
}

function createHitEffect(scene: T.Scene, pos: T.Vector3) {
  const flash = createGlow(scene, pos.x, pos.y + 1, pos.z, 2.5, 0xffff00, 1.0);
  explosions.push({ sprite: flash, life: 0.16, maxLife: 0.16 });
}

function showDamageNumber(scene: T.Scene, pos: T.Vector3, dmg: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 42px Arial';
  ctx.fillStyle = '#ff4444';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.textAlign = 'center';
  ctx.strokeText(dmg.toString(), 64, 45);
  ctx.fillText(dmg.toString(), 64, 45);

  const texture = new T.CanvasTexture(canvas);
  const mat = new T.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new T.Sprite(mat);
  sprite.position.copy(pos);
  sprite.position.y += 1.8;
  sprite.scale.set(1.5, 0.75, 1);
  scene.add(sprite);

  damageTexts.push({ sprite, life: 1.0, vy: 2.5 });
}

export function updateCombat(scene: T.Scene, delta: number, time: number, baseY = 1) {
  enemies.forEach((e) => {
    const dir = e.mesh.position.clone().setY(0).negate().normalize();
    e.mesh.position.addScaledVector(dir, e.speed * delta);
    e.mesh.rotation.y += delta * 2;
    e.mesh.position.y = baseY + sin(time * 3 + e.offset) * 0.2;
  });

  for (let i = damageTexts.length - 1; i >= 0; i--) {
    const dt = damageTexts[i];
    dt.life -= delta;
    dt.sprite.position.y += dt.vy * delta;
    dt.vy -= 6 * delta;
    dt.sprite.material.opacity = Math.max(0, dt.life);

    if (dt.life <= 0) {
      scene.remove(dt.sprite);
      damageTexts.splice(i, 1);
    }
  }

  for (let i = explosions.length - 1; i >= 0; i--) {
    const ex = explosions[i];
    ex.life -= delta;
    ex.sprite.material.opacity = Math.max(0, ex.life / ex.maxLife);
    if (ex.life <= 0) {
      scene.remove(ex.sprite);
      explosions.splice(i, 1);
    }
  }
}
