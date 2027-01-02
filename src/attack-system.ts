import * as T from 'three';

const { sin, cos, PI } = Math;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ==================== ATTACK SYSTEM ====================

export interface AttackParams {
  type: 'slash' | 'pierce' | 'burst' | 'heavy';
  power: number;
  range: number;
  duration: number;
  hitCount: number;
  hitDelay: number;
}

const slashMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
const trailGeo = new T.CylinderGeometry(0.018, 0.018, 1.4, 6);
const bladeGeo = new T.CylinderGeometry(0.012, 0.012, 1.1, 8);

export class AttackSystem {
  group: T.Group;
  timer = 0;
  state: 'idle' | 'slash' | 'burst' | 'heavy' = 'idle';
  private baseY = 0;
  private shakeTimer = 0;

  constructor(scene: T.Scene) {
    this.group = new T.Group();
    scene.add(this.group);
  }

  performAttack(params: AttackParams, origin?: T.Vector3, colorHex = 0xffffff) {
    this.state = params.type === 'burst' ? 'burst' : params.type === 'heavy' ? 'heavy' : 'slash';
    this.timer = 0;

    if (origin) {
      this.group.position.copy(origin);
      this.baseY = origin.y;
    }

    const mat = colorHex === 0xffffff ? slashMat : new T.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });

    // 1. Main Slash Trail
    const trailCount = params.type === 'burst' ? 12 : Math.min(12, Math.max(4, params.hitCount * 2));
    for (let i = 0; i < trailCount; i++) {
      const trail = new T.Mesh(trailGeo, mat);
      trail.rotation.x = PI / 2;
      trail.rotation.z = rnd(-1.2, 1.2);
      trail.position.set(rnd(-2, 2), rnd(0.5, 2.5), rnd(-2, 2));
      trail.userData = { life: 0.3, maxLife: 0.3, vy: -4, orbit: false };
      this.group.add(trail);
    }

    // 2. Burst Explosion (nổ chín mạng)
    if (params.type === 'burst') {
      const count = Math.min(9, Math.max(1, params.hitCount || 9));
      for (let i = 0; i < count; i++) {
        const angle = (i * PI * 2) / count;
        const blade = new T.Mesh(
          bladeGeo,
          new T.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 }),
        );
        blade.rotation.x = PI / 2;
        blade.position.set(cos(angle) * 2.2, 0.8 + i * 0.12, sin(angle) * 2.2);
        blade.userData = { life: 0.55, maxLife: 0.55, vy: 0.4, angle, orbit: true };
        this.group.add(blade);
      }
    }

    // 3. Heavy Impact Shake
    if (params.type === 'heavy') {
      this.shakeTimer = 0.18;
    }
  }

  update(dt: number) {
    this.timer += dt;
    if (this.timer > 1.2) this.state = 'idle';

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.group.position.y = this.baseY + (this.shakeTimer > 0 ? 0.3 * (this.shakeTimer / 0.18) : 0);
    }

    // Iterate backwards so removing expired children from this.group is safe
    for (let i = this.group.children.length - 1; i >= 0; i--) {
      const child = this.group.children[i] as T.Mesh;
      const data = child.userData;
      if (data.life === undefined) continue;

      data.life -= dt;
      if (data.orbit) {
        data.angle += dt * 8;
        child.position.x = cos(data.angle) * 2.2;
        child.position.z = sin(data.angle) * 2.2;
        child.position.y += data.vy * dt;
        child.rotation.z += dt * 10;
      } else {
        child.position.y += data.vy * dt;
      }

      if (child.material instanceof T.MeshBasicMaterial && data.maxLife) {
        child.material.opacity = Math.max(0, data.life / data.maxLife);
      }

      if (data.life <= 0) {
        this.group.remove(child);
        if (child.material instanceof T.MeshBasicMaterial && child.material !== slashMat) {
          child.material.dispose();
        }
      }
    }
  }
}
