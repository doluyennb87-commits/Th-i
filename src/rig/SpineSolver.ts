import * as THREE from 'three';
import { SPINE_BONE_NAMES, SpineRig, type SpineBoneName } from './SpineRig';

export type SpineMotionPreset = 'Idle Breathing' | 'Walk' | 'Run' | 'Strafe/Dodge' | 'Look At Target';

export interface SpineSolverSettings {
  counterRotationStrength: number;
  phaseDelay: number;
  springStiffness: number;
  springDamping: number;
  waveAmplitude: number;
  timeScale: number;
  targetPoseBlend: number;
}

export interface SpineMotionInput {
  mode: SpineMotionPreset;
  gaitPhase: number;
  speed: number;
  movementAmount: number;
  turnRate: number;
  strafe: number;
  lookTarget: THREE.Vector3 | null;
  lookBlend: number;
}

export const DEFAULT_SPINE_SETTINGS: SpineSolverSettings = {
  counterRotationStrength: 0.82,
  phaseDelay: 0.34,
  springStiffness: 112,
  springDamping: 16,
  waveAmplitude: 0.105,
  timeScale: 1,
  targetPoseBlend: 0.72,
};

const BONE_COUNT = SPINE_BONE_NAMES.length;
const AXES = 3;
const DEG = Math.PI / 180;
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/**
 * Fixed-step spring solver for a seven-bone spine. update() clamps frame time,
 * accumulates fixed 1/60s steps and uses semi-implicit Euler integration.
 * All working arrays and Three.js scratch values are allocated in the ctor.
 */
export class SpineSolver {
  readonly rig: SpineRig;
  readonly settings: SpineSolverSettings;
  readonly fixedDelta = 1 / 60;
  readonly angles = new Float32Array(BONE_COUNT * AXES);
  readonly velocities = new Float32Array(BONE_COUNT * AXES);
  readonly accelerations = new Float32Array(BONE_COUNT * AXES);
  /** Restoring angular torque with unit-inertia normalization, for debug drawing. */
  readonly springTorques = new Float32Array(BONE_COUNT * AXES);
  readonly targets = new Float32Array(BONE_COUNT * AXES);
  readonly manualPose = new Float32Array(BONE_COUNT * AXES);
  readonly manualPoseEnabled = new Uint8Array(BONE_COUNT);

  private readonly baseEuler = new Float32Array(BONE_COUNT * AXES);
  private readonly accumulator = { value: 0 };
  private readonly lookLocal = new THREE.Vector3();
  private readonly rootOrigin = new THREE.Vector3();
  private elapsed = 0;
  private blendCurrent = 0;

  constructor(rig: SpineRig, settings: SpineSolverSettings = { ...DEFAULT_SPINE_SETTINGS }) {
    this.rig = rig;
    this.settings = settings;
    for (let i = 0; i < BONE_COUNT; i += 1) {
      const bone = rig.boneList[i];
      const offset = i * AXES;
      this.baseEuler[offset] = bone.rotation.x;
      this.baseEuler[offset + 1] = bone.rotation.y;
      this.baseEuler[offset + 2] = bone.rotation.z;
    }
  }

  setTargetPose(name: SpineBoneName, pitch: number, yaw: number, roll: number): void {
    const index = SPINE_BONE_NAMES.indexOf(name);
    if (index < 0) return;
    const offset = index * AXES;
    this.manualPose[offset] = pitch;
    this.manualPose[offset + 1] = yaw;
    this.manualPose[offset + 2] = roll;
    this.manualPoseEnabled[index] = 1;
  }

  clearTargetPose(name?: SpineBoneName): void {
    if (name) {
      const index = SPINE_BONE_NAMES.indexOf(name);
      if (index >= 0) this.manualPoseEnabled[index] = 0;
      return;
    }
    this.manualPoseEnabled.fill(0);
  }

  resetDynamics(): void {
    this.angles.fill(0);
    this.velocities.fill(0);
    this.accelerations.fill(0);
    this.springTorques.fill(0);
    this.targets.fill(0);
    this.accumulator.value = 0;
    this.blendCurrent = 0;
    this.rig.restorePose();
  }

  update(frameDelta: number, input: SpineMotionInput): number {
    const safeFrameDelta = clamp(frameDelta, 0, 0.05);
    const timeScale = clamp(this.settings.timeScale, 0, 2.5);
    this.accumulator.value = Math.min(this.accumulator.value + safeFrameDelta * timeScale, this.fixedDelta * 4);

    let steps = 0;
    while (this.accumulator.value >= this.fixedDelta && steps < 4) {
      this.fixedUpdate(this.fixedDelta, input);
      this.accumulator.value -= this.fixedDelta;
      steps += 1;
    }
    return steps;
  }

  fixedUpdate(fixedDelta: number, input: SpineMotionInput): void {
    const dt = clamp(fixedDelta, 0, 0.05);
    if (dt <= 0) return;
    this.elapsed += dt;

    const moving = clamp(input.movementAmount, 0, 1);
    const runFactor = input.mode === 'Run' ? 1.45 : input.mode === 'Strafe/Dodge' ? 1.2 : 1;
    const phase = Number.isFinite(input.gaitPhase) ? input.gaitPhase : this.elapsed * 2.2;
    const strength = this.settings.counterRotationStrength;
    const delay = this.settings.phaseDelay;
    const wave = this.settings.waveAmplitude * runFactor;
    const turn = clamp(input.turnRate, -5.2, 5.2);
    const counter = clamp(turn * 0.075 * strength, -0.5, 0.5);
    const stride = Math.max(moving, input.mode === 'Idle Breathing' ? 0 : moving);
    const breathe = Math.sin(this.elapsed * 1.8) * 0.018;

    // Procedural FK targets. A phase delay per joint creates a wave from hips
    // towards the head; pelvis and chest counter-rotate during turns.
    for (let i = 0; i < BONE_COUNT; i += 1) {
      const offset = i * AXES;
      const jointPhase = phase - i * delay;
      const jointWave = Math.sin(jointPhase) * wave * stride;
      this.targets[offset] = 0;
      this.targets[offset + 1] = 0;
      this.targets[offset + 2] = 0;

      switch (i) {
        case 0: // pelvis
          this.targets[offset] = moving * 0.035 * runFactor;
          this.targets[offset + 1] = counter;
          this.targets[offset + 2] = -clamp(input.strafe, -1, 1) * 0.10 * moving;
          break;
        case 1:
          this.targets[offset] = jointWave * 0.28;
          this.targets[offset + 1] = -counter * 0.28 + jointWave * 0.10;
          this.targets[offset + 2] = -clamp(input.strafe, -1, 1) * 0.035 * moving;
          break;
        case 2:
          this.targets[offset] = jointWave * 0.42;
          this.targets[offset + 1] = -counter * 0.48 + jointWave * 0.13;
          this.targets[offset + 2] = -clamp(input.strafe, -1, 1) * 0.055 * moving;
          break;
        case 3:
          this.targets[offset] = jointWave * 0.55 + breathe * 0.35;
          this.targets[offset + 1] = -counter * 0.66 + jointWave * 0.18;
          this.targets[offset + 2] = -clamp(input.strafe, -1, 1) * 0.07 * moving;
          break;
        case 4: // chest / shoulder mass counter-rotates against the pelvis
          this.targets[offset] = moving * -0.045 * runFactor + jointWave * 0.3 + breathe;
          this.targets[offset + 1] = -counter * 0.82 + jointWave * 0.2;
          this.targets[offset + 2] = -clamp(input.strafe, -1, 1) * 0.085 * moving;
          break;
        case 5: // neck
          this.targets[offset] = jointWave * 0.18 + breathe * 0.3;
          this.targets[offset + 1] = -counter * 0.18 + jointWave * 0.25;
          this.targets[offset + 2] = -clamp(input.strafe, -1, 1) * 0.035 * moving;
          break;
        case 6: // head
          this.targets[offset] = jointWave * 0.1 + breathe * 0.12;
          this.targets[offset + 1] = -counter * 0.08 + jointWave * 0.14;
          this.targets[offset + 2] = -clamp(input.strafe, -1, 1) * 0.02 * moving;
          break;
      }
    }

    // Look-at target is converted into rig-local space using reusable vectors.
    let lookYaw = 0;
    let lookPitch = 0;
    const wantsLook = input.mode === 'Look At Target' && input.lookTarget !== null;
    const desiredBlend = wantsLook ? clamp(input.lookBlend, 0, 1) : 0;
    const blendRate = 1 - Math.exp(-dt * 7.5);
    this.blendCurrent += (desiredBlend - this.blendCurrent) * blendRate;
    if (wantsLook && input.lookTarget) {
      this.rig.root.updateWorldMatrix(true, false);
      this.lookLocal.copy(input.lookTarget);
      this.rig.root.worldToLocal(this.lookLocal);
      this.lookLocal.sub(this.rootOrigin.set(0, 1.58, 0));
      lookYaw = Math.atan2(this.lookLocal.x, Math.max(0.001, this.lookLocal.z));
      lookPitch = -Math.atan2(this.lookLocal.y, Math.max(0.001, Math.hypot(this.lookLocal.x, this.lookLocal.z)));
      lookYaw = clamp(lookYaw, -0.95, 0.95);
      lookPitch = clamp(lookPitch, -0.58, 0.58);

      const neck = 5 * AXES;
      const head = 6 * AXES;
      this.targets[neck] += lookPitch * 0.22 * this.blendCurrent;
      this.targets[neck + 1] += lookYaw * 0.28 * this.blendCurrent;
      this.targets[head] += lookPitch * 0.68 * this.blendCurrent;
      this.targets[head + 1] += lookYaw * 0.72 * this.blendCurrent;
      this.targets[4 * AXES + 1] += lookYaw * 0.08 * this.blendCurrent;
    }

    // Optional external pose (for animation clips / state blends) is blended
    // into the procedural target without replacing spring state.
    const manualBlend = clamp(this.settings.targetPoseBlend, 0, 1);
    for (let i = 0; i < BONE_COUNT; i += 1) {
      if (this.manualPoseEnabled[i] === 0) continue;
      const offset = i * AXES;
      this.targets[offset] += this.manualPose[offset] * manualBlend;
      this.targets[offset + 1] += this.manualPose[offset + 1] * manualBlend;
      this.targets[offset + 2] += this.manualPose[offset + 2] * manualBlend;
    }

    // Semi-implicit Euler: velocity first, then angle. Damping is applied per
    // segment and each axis is clamped to the anatomical limit in SpineRig.
    const stiffness = clamp(this.settings.springStiffness, 8, 320);
    const damping = clamp(this.settings.springDamping, 1, 42);
    for (let i = 0; i < BONE_COUNT; i += 1) {
      const bone = this.rig.boneList[i];
      const name = SPINE_BONE_NAMES[i] as SpineBoneName;
      const limits = this.rig.limits[name];
      const offset = i * AXES;
      for (let axis = 0; axis < AXES; axis += 1) {
        const idx = offset + axis;
        const current = this.angles[idx];
        const springTorque = stiffness * (this.targets[idx] - current) - damping * this.velocities[idx];
        this.springTorques[idx] = springTorque;
        const acceleration = springTorque; // normalized angular inertia = 1
        this.accelerations[idx] = acceleration;
        this.velocities[idx] += acceleration * dt;
        let nextAngle = current + this.velocities[idx] * dt;
        const minLimit = axis === 0 ? limits.pitch.min : axis === 1 ? limits.yaw.min : limits.roll.min;
        const maxLimit = axis === 0 ? limits.pitch.max : axis === 1 ? limits.yaw.max : limits.roll.max;
        if (nextAngle < minLimit || nextAngle > maxLimit) {
          nextAngle = clamp(nextAngle, minLimit, maxLimit);
          this.velocities[idx] *= -0.08;
        }
        this.angles[idx] = nextAngle;
      }
      bone.rotation.set(
        this.baseEuler[offset] + this.angles[offset],
        this.baseEuler[offset + 1] + this.angles[offset + 1],
        this.baseEuler[offset + 2] + this.angles[offset + 2],
        bone.rotation.order,
      );
    }
  }
}
