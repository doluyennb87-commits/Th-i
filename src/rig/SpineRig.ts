import * as THREE from 'three';

export const SPINE_BONE_NAMES = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'chest',
  'neck',
  'head',
] as const;

export type SpineBoneName = (typeof SPINE_BONE_NAMES)[number];

export interface AxisLimit {
  min: number;
  max: number;
}

export interface SpineBoneLimits {
  pitch: AxisLimit;
  yaw: AxisLimit;
  roll: AxisLimit;
}

export interface BonePose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

const DEG = Math.PI / 180;

/**
 * A compact, humanoid upper-body hierarchy. All angular limits are radians and
 * intentionally conservative so procedural motion remains readable rather
 * than hyper-extending the proxy character.
 */
export const DEFAULT_SPINE_LIMITS: Record<SpineBoneName, SpineBoneLimits> = {
  pelvis:   { pitch: { min: -16 * DEG, max: 16 * DEG }, yaw: { min: -28 * DEG, max: 28 * DEG }, roll: { min: -12 * DEG, max: 12 * DEG } },
  spine_01: { pitch: { min: -12 * DEG, max: 12 * DEG }, yaw: { min: -16 * DEG, max: 16 * DEG }, roll: { min: -10 * DEG, max: 10 * DEG } },
  spine_02: { pitch: { min: -14 * DEG, max: 14 * DEG }, yaw: { min: -20 * DEG, max: 20 * DEG }, roll: { min: -12 * DEG, max: 12 * DEG } },
  spine_03: { pitch: { min: -16 * DEG, max: 16 * DEG }, yaw: { min: -24 * DEG, max: 24 * DEG }, roll: { min: -14 * DEG, max: 14 * DEG } },
  chest:    { pitch: { min: -18 * DEG, max: 18 * DEG }, yaw: { min: -30 * DEG, max: 30 * DEG }, roll: { min: -16 * DEG, max: 16 * DEG } },
  neck:     { pitch: { min: -24 * DEG, max: 24 * DEG }, yaw: { min: -42 * DEG, max: 42 * DEG }, roll: { min: -20 * DEG, max: 20 * DEG } },
  head:     { pitch: { min: -30 * DEG, max: 30 * DEG }, yaw: { min: -58 * DEG, max: 58 * DEG }, roll: { min: -24 * DEG, max: 24 * DEG } },
};

/**
 * Owns the spine Bone chain and its Skeleton. restPose and bindPose are
 * snapshots captured once at construction; restorePose() reuses those objects
 * and performs no per-frame allocations.
 */
export class SpineRig {
  readonly root: THREE.Group;
  readonly bones: Record<SpineBoneName, THREE.Bone>;
  readonly boneList: THREE.Bone[];
  readonly skeleton: THREE.Skeleton;
  readonly limits: Record<SpineBoneName, SpineBoneLimits>;
  readonly restPose: Map<SpineBoneName, BonePose>;
  readonly bindPose: Map<SpineBoneName, BonePose>;

  constructor(
    limits: Record<SpineBoneName, SpineBoneLimits> = DEFAULT_SPINE_LIMITS,
    existing?: {
      root: THREE.Group;
      bones: Record<SpineBoneName, THREE.Bone>;
      skeleton?: THREE.Skeleton;
    },
  ) {
    this.limits = limits;

    // Existing GLTF skeleton path: reuse the asset's exact bones and bind data.
    if (existing) {
      this.root = existing.root;
      this.bones = existing.bones;
      this.boneList = SPINE_BONE_NAMES.map((name) => existing.bones[name]);
      this.root.updateMatrixWorld(true);
      this.skeleton = existing.skeleton ?? new THREE.Skeleton(this.boneList);
      if (!existing.skeleton) this.skeleton.calculateInverses();
      this.restPose = this.capturePose();
      this.bindPose = this.capturePose();
      return;
    }

    this.root = new THREE.Group();
    this.root.name = 'SpineRigRoot';

    const bones = {} as Record<SpineBoneName, THREE.Bone>;
    for (const name of SPINE_BONE_NAMES) {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.rotation.order = 'YXZ';
      bones[name] = bone;
    }

    // The distances form a simple 1.7-unit torso. Parents are listed from hip
    // to head so each segment propagates motion to the segments above it.
    bones.spine_01.position.set(0, 0.27, 0);
    bones.spine_02.position.set(0, 0.30, 0);
    bones.spine_03.position.set(0, 0.31, 0);
    bones.chest.position.set(0, 0.30, 0);
    bones.neck.position.set(0, 0.30, 0);
    bones.head.position.set(0, 0.22, 0);

    bones.pelvis.add(bones.spine_01);
    bones.spine_01.add(bones.spine_02);
    bones.spine_02.add(bones.spine_03);
    bones.spine_03.add(bones.chest);
    bones.chest.add(bones.neck);
    bones.neck.add(bones.head);
    this.root.add(bones.pelvis);

    this.bones = bones;
    this.boneList = SPINE_BONE_NAMES.map((name) => bones[name]);
    this.root.updateMatrixWorld(true);

    this.skeleton = new THREE.Skeleton(this.boneList);
    this.skeleton.calculateInverses();

    this.restPose = this.capturePose();
    this.bindPose = this.capturePose();
  }

  /**
   * Attach the solver to a compatible GLTF rig without changing its bone
   * hierarchy or recalculating existing SkinnedMesh bind matrices. `boneNames`
   * maps canonical slots to names from the imported GLTF skeleton.
   */
  static fromGLTF(
    root: THREE.Group,
    skeleton: THREE.Skeleton,
    boneNames: Partial<Record<SpineBoneName, string>> = {},
    limits: Record<SpineBoneName, SpineBoneLimits> = DEFAULT_SPINE_LIMITS,
  ): SpineRig {
    const lookup = new Map<string, THREE.Bone>();
    for (const bone of skeleton.bones) lookup.set(bone.name, bone);

    const bones = {} as Record<SpineBoneName, THREE.Bone>;
    for (const name of SPINE_BONE_NAMES) {
      const sourceName = boneNames[name] ?? name;
      const bone = lookup.get(sourceName);
      if (!bone) throw new Error(`GLTF skeleton is missing required bone: ${sourceName} (${name})`);
      bones[name] = bone;
    }

    return new SpineRig(limits, { root, bones, skeleton });
  }

  capturePose(): Map<SpineBoneName, BonePose> {
    const pose = new Map<SpineBoneName, BonePose>();
    for (const name of SPINE_BONE_NAMES) {
      const bone = this.bones[name];
      pose.set(name, {
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
        scale: bone.scale.clone(),
      });
    }
    return pose;
  }

  restorePose(pose: Map<SpineBoneName, BonePose> = this.restPose): void {
    for (const name of SPINE_BONE_NAMES) {
      const saved = pose.get(name);
      if (!saved) continue;
      const bone = this.bones[name];
      bone.position.copy(saved.position);
      bone.quaternion.copy(saved.quaternion);
      bone.scale.copy(saved.scale);
    }
    this.root.updateMatrixWorld(true);
  }

  getBone(name: SpineBoneName): THREE.Bone {
    return this.bones[name];
  }
}
