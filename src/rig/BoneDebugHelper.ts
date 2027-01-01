import * as THREE from 'three';
import { SPINE_BONE_NAMES, type SpineBoneName } from './SpineRig';
import type { SpineRig } from './SpineRig';
import type { SpineSolver } from './SpineSolver';

interface BoneMarker {
  bone: THREE.Bone;
  sphere: THREE.Mesh;
  axes: THREE.AxesHelper;
  localPosition: THREE.Vector3;
}

/** Reusable visual diagnostics for joints, local axes, links and spring vectors. */
export class BoneDebugHelper {
  readonly root = new THREE.Group();
  readonly markers: BoneMarker[] = [];
  private readonly rig: SpineRig;
  private readonly linkPositions: Float32Array;
  private readonly velocityPositions: Float32Array;
  private readonly springTorquePositions: Float32Array;
  private readonly linkAttribute: THREE.BufferAttribute;
  private readonly velocityAttribute: THREE.BufferAttribute;
  private readonly springTorqueAttribute: THREE.BufferAttribute;
  private readonly linkLine: THREE.LineSegments;
  private readonly velocityLines: THREE.LineSegments;
  private readonly springTorqueLines: THREE.LineSegments;
  private readonly worldPoint = new THREE.Vector3();
  private readonly worldTip = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly worldQuaternion = new THREE.Quaternion();
  private readonly jointPositions: THREE.Vector3[] = []; 
  private showAxes = true;

  constructor(rig: SpineRig) {
    this.rig = rig;
    this.root.name = 'SpineBoneDebugHelper';
    this.root.visible = false;

    for (let i = 0; i < SPINE_BONE_NAMES.length; i += 1) {
      const name = SPINE_BONE_NAMES[i] as SpineBoneName;
      const bone = rig.bones[name];
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(i === 0 || i === 4 || i === 6 ? 0.075 : 0.052, 10, 8),
        new THREE.MeshBasicMaterial({ color: i === 4 ? 0xffd36c : 0x79e7d2, depthTest: false }),
      );
      sphere.name = `${name}_joint_debug`;
      sphere.renderOrder = 20;
      bone.add(sphere);

      const axes = new THREE.AxesHelper(i === 4 || i === 6 ? 0.42 : 0.28);
      axes.name = `${name}_axes_debug`;
      axes.renderOrder = 19;
      bone.add(axes);
      this.markers.push({ bone, sphere, axes, localPosition: new THREE.Vector3() });
      this.jointPositions.push(new THREE.Vector3());
    }

    this.linkPositions = new Float32Array((SPINE_BONE_NAMES.length - 1) * 2 * 3);
    this.velocityPositions = new Float32Array(SPINE_BONE_NAMES.length * 2 * 3);
    this.springTorquePositions = new Float32Array(SPINE_BONE_NAMES.length * 2 * 3);
    this.linkAttribute = new THREE.BufferAttribute(this.linkPositions, 3);
    this.velocityAttribute = new THREE.BufferAttribute(this.velocityPositions, 3);
    this.springTorqueAttribute = new THREE.BufferAttribute(this.springTorquePositions, 3);

    const linkGeometry = new THREE.BufferGeometry();
    linkGeometry.setAttribute('position', this.linkAttribute);
    this.linkLine = new THREE.LineSegments(linkGeometry, new THREE.LineBasicMaterial({ color: 0xf4e4bd, depthTest: false }));
    this.linkLine.renderOrder = 18;
    this.root.add(this.linkLine);

    const velocityGeometry = new THREE.BufferGeometry();
    velocityGeometry.setAttribute('position', this.velocityAttribute);
    this.velocityLines = new THREE.LineSegments(velocityGeometry, new THREE.LineBasicMaterial({ color: 0x4cd6ff, depthTest: false }));
    this.velocityLines.renderOrder = 21;
    this.root.add(this.velocityLines);

    const springTorqueGeometry = new THREE.BufferGeometry();
    springTorqueGeometry.setAttribute('position', this.springTorqueAttribute);
    this.springTorqueLines = new THREE.LineSegments(springTorqueGeometry, new THREE.LineBasicMaterial({ color: 0xff9a6d, depthTest: false }));
    this.springTorqueLines.renderOrder = 22;
    this.root.add(this.springTorqueLines);
  }

  setEnabled(enabled: boolean): void {
    this.root.visible = enabled;
    for (const marker of this.markers) {
      marker.sphere.visible = enabled;
      marker.axes.visible = this.showAxes && enabled;
    }
  }

  setAxesVisible(visible: boolean): void {
    this.showAxes = visible;
    for (const marker of this.markers) marker.axes.visible = visible && this.root.visible;
  }

  update(solver: SpineSolver): void {
    if (!this.root.visible) return;
    this.rig.root.updateWorldMatrix(true, true);
    this.root.updateWorldMatrix(true, false);

    // Bone joints and link segments are written in helper-local coordinates.
    for (let i = 0; i < this.markers.length; i += 1) {
      const joint = this.jointPositions[i];
      joint.setFromMatrixPosition(this.markers[i].bone.matrixWorld);
      this.root.worldToLocal(joint);
    }

    let cursor = 0;
    for (let i = 0; i < this.jointPositions.length - 1; i += 1) {
      const a = this.jointPositions[i];
      const b = this.jointPositions[i + 1];
      this.linkPositions[cursor++] = a.x;
      this.linkPositions[cursor++] = a.y;
      this.linkPositions[cursor++] = a.z;
      this.linkPositions[cursor++] = b.x;
      this.linkPositions[cursor++] = b.y;
      this.linkPositions[cursor++] = b.z;
    }
    this.linkAttribute.needsUpdate = true;

    cursor = 0;
    for (let i = 0; i < this.markers.length; i += 1) {
      const joint = this.jointPositions[i];
      const bone = this.markers[i].bone;
      bone.getWorldPosition(this.worldPoint);
      bone.getWorldQuaternion(this.worldQuaternion);
      this.direction.set(1, 0, 0).applyQuaternion(this.worldQuaternion);
      this.worldTip.copy(this.worldPoint).addScaledVector(this.direction, solver.velocities[i * 3] * 0.16 + 0.015);
      this.root.worldToLocal(this.worldTip);
      this.velocityPositions[cursor++] = joint.x;
      this.velocityPositions[cursor++] = joint.y;
      this.velocityPositions[cursor++] = joint.z;
      this.velocityPositions[cursor++] = this.worldTip.x;
      this.velocityPositions[cursor++] = this.worldTip.y;
      this.velocityPositions[cursor++] = this.worldTip.z;
    }
    this.velocityAttribute.needsUpdate = true;

    cursor = 0;
    for (let i = 0; i < this.markers.length; i += 1) {
      const joint = this.jointPositions[i];
      const bone = this.markers[i].bone;
      bone.getWorldPosition(this.worldPoint);
      bone.getWorldQuaternion(this.worldQuaternion);
      this.direction.set(1, 0, 0).applyQuaternion(this.worldQuaternion);
      this.worldTip.copy(this.worldPoint).addScaledVector(this.direction, solver.springTorques[i * 3] * 0.0012);
      this.root.worldToLocal(this.worldTip);
      this.springTorquePositions[cursor++] = joint.x;
      this.springTorquePositions[cursor++] = joint.y;
      this.springTorquePositions[cursor++] = joint.z;
      this.springTorquePositions[cursor++] = this.worldTip.x;
      this.springTorquePositions[cursor++] = this.worldTip.y;
      this.springTorquePositions[cursor++] = this.worldTip.z;
    }
    this.springTorqueAttribute.needsUpdate = true;
  }
}
