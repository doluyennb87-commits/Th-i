import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SpineRig } from '../rig/SpineRig';
import { SpineSolver, type SpineMotionInput, type SpineMotionPreset, type SpineSolverSettings } from '../rig/SpineSolver';
import { BoneDebugHelper } from '../rig/BoneDebugHelper';

/** A self-contained interactive Three.js scene for inspecting the spine solver. */
export class DemoScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  readonly rig = new SpineRig();
  readonly solver: SpineSolver;
  readonly debug: BoneDebugHelper;
  readonly skinnedMesh: THREE.SkinnedMesh;
  readonly targetMarker: THREE.Mesh;

  private readonly container: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.55);
  private readonly dragPoint = new THREE.Vector3();
  private readonly motion: SpineMotionInput;
  private readonly clock = new THREE.Clock();
  private readonly resizeObserver: ResizeObserver;
  private animationFrame = 0;
  private isRunning = true;
  private active = true;
  private paused = false;
  private stepRequested = false;
  private draggingTarget = false;
  private elapsed = 0;
  private preset: SpineMotionPreset = 'Idle Breathing';
  private readonly bodyParts: THREE.Object3D[] = [];

  constructor(container: HTMLElement, settings: SpineSolverSettings) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.className = 'rig-demo-canvas';
    this.container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x182638);
    this.scene.fog = new THREE.Fog(0x182638, 12, 34);
    this.camera.position.set(3.3, 2.6, 5.2);
    this.camera.lookAt(0, 1.05, 0);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.target.set(0, 1.05, 0);
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 10;

    this.scene.add(new THREE.HemisphereLight(0xd7efff, 0x4a594d, 1.35));
    const keyLight = new THREE.DirectionalLight(0xffedc9, 2.4);
    keyLight.position.set(3.5, 7, 4);
    this.scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x7ccfff, 1.15);
    rimLight.position.set(-4, 3, -3);
    this.scene.add(rimLight);

    const grid = new THREE.GridHelper(18, 36, 0x6d8b9d, 0x354b5a);
    grid.position.y = -0.015;
    this.scene.add(grid);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(9, 64),
      new THREE.MeshStandardMaterial({ color: 0x263d3e, roughness: 0.94, metalness: 0.02 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.03;
    this.scene.add(ground);

    this.solver = new SpineSolver(this.rig, settings);
    this.scene.add(this.rig.root);
    this.skinnedMesh = this.createSkinnedTorso();
    this.rig.root.add(this.skinnedMesh);
    this.skinnedMesh.bind(this.rig.skeleton);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.235, 20, 16),
      new THREE.MeshToonMaterial({ color: 0xf0c9a9 }),
    );
    head.position.set(0, 0.26, 0);
    this.rig.bones.head.add(head);
    this.bodyParts.push(head);

    const shoulderMat = new THREE.MeshToonMaterial({ color: 0x376f82 });
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.48, 5, 10), shoulderMat);
      arm.position.set(side * 0.38, 0.05, 0);
      arm.rotation.z = -side * 0.14;
      this.rig.bones.chest.add(arm);
      this.bodyParts.push(arm);
    }

    const pelvisProxy = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.25, 0.34, 5, 10),
      new THREE.MeshToonMaterial({ color: 0x73566f }),
    );
    pelvisProxy.position.y = 0.08;
    this.rig.bones.pelvis.add(pelvisProxy);
    this.bodyParts.push(pelvisProxy);

    this.debug = new BoneDebugHelper(this.rig);
    this.rig.root.add(this.debug.root);

    const targetMaterial = new THREE.MeshBasicMaterial({ color: 0xffcf6d, depthTest: false });
    this.targetMarker = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), targetMaterial);
    this.targetMarker.position.set(1.25, 1.55, 2.0);
    this.scene.add(this.targetMarker);
    const targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.018, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xffcf6d, transparent: true, opacity: 0.7 }),
    );
    targetRing.rotation.x = Math.PI / 2;
    this.targetMarker.add(targetRing);

    this.motion = {
      mode: this.preset,
      gaitPhase: 0,
      speed: 0,
      movementAmount: 0,
      turnRate: 0,
      strafe: 0,
      lookTarget: this.targetMarker.position,
      lookBlend: 0.9,
    };

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerUp);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.start();
  }

  private createSkinnedTorso(): THREE.SkinnedMesh {
    const geometry = new THREE.CylinderGeometry(0.275, 0.355, 1.42, 18, 32, false);
    geometry.translate(0, 0.93, 0);
    const position = geometry.getAttribute('position');
    const skinIndices = new Uint16Array(position.count * 4);
    const skinWeights = new Float32Array(position.count * 4);
    const jointHeights = [0, 0.27, 0.57, 0.88, 1.18, 1.48, 1.70];

    for (let vertex = 0; vertex < position.count; vertex += 1) {
      const y = position.getY(vertex);
      let first = 0;
      let second = 1;
      let firstDistance = Number.POSITIVE_INFINITY;
      let secondDistance = Number.POSITIVE_INFINITY;
      for (let joint = 0; joint < jointHeights.length; joint += 1) {
        const distance = Math.abs(y - jointHeights[joint]);
        if (distance < firstDistance) {
          second = first;
          secondDistance = firstDistance;
          first = joint;
          firstDistance = distance;
        } else if (distance < secondDistance) {
          second = joint;
          secondDistance = distance;
        }
      }
      const total = Math.max(0.0001, firstDistance + secondDistance);
      const firstWeight = 1 - firstDistance / total;
      const offset = vertex * 4;
      skinIndices[offset] = first;
      skinIndices[offset + 1] = second;
      skinWeights[offset] = firstWeight;
      skinWeights[offset + 1] = 1 - firstWeight;
    }

    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    geometry.computeVertexNormals();
    const material = new THREE.MeshToonMaterial({
      color: 0x4b9d9b,
      emissive: 0x0e3436,
      emissiveIntensity: 0.18,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = 'SpineSkinnedTorso';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  setPreset(preset: SpineMotionPreset): void {
    this.preset = preset;
    this.motion.mode = preset;
    if (preset === 'Idle Breathing') {
      this.motion.speed = 0;
      this.motion.movementAmount = 0;
      this.motion.turnRate = 0;
      this.motion.strafe = 0;
    } else if (preset === 'Walk') {
      this.motion.speed = 2.5;
      this.motion.movementAmount = 0.62;
      this.motion.turnRate = 0.3;
      this.motion.strafe = 0.08;
    } else if (preset === 'Run') {
      this.motion.speed = 6.8;
      this.motion.movementAmount = 1;
      this.motion.turnRate = 0.55;
      this.motion.strafe = 0.04;
    } else if (preset === 'Strafe/Dodge') {
      this.motion.speed = 4.8;
      this.motion.movementAmount = 0.9;
      this.motion.turnRate = 2.7;
      this.motion.strafe = 1;
    } else {
      this.motion.speed = 0;
      this.motion.movementAmount = 0;
      this.motion.turnRate = 0;
      this.motion.strafe = 0;
    }
    this.targetMarker.visible = preset === 'Look At Target';
  }

  setShowMesh(show: boolean): void {
    this.skinnedMesh.visible = show;
    for (const part of this.bodyParts) part.visible = show;
  }

  setShowDebugBones(show: boolean): void {
    this.debug.setEnabled(show);
  }

  setShowAxes(show: boolean): void {
    this.debug.setAxesVisible(show);
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.resize();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.stepRequested = false;
  }

  stepFrame(): void {
    if (this.paused) this.stepRequested = true;
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private start(): void {
    const tick = (): void => {
      if (!this.isRunning) return;
      this.animationFrame = requestAnimationFrame(tick);
      if (!this.active) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      if (!this.paused || this.stepRequested) {
        if (this.paused) {
          this.solver.fixedUpdate(this.solver.fixedDelta, this.motion);
          this.stepRequested = false;
        } else {
          this.elapsed += dt;
          this.motion.gaitPhase = this.elapsed * (this.preset === 'Run' ? 10.5 : this.preset === 'Walk' ? 6.5 : 4.3);
          this.solver.update(dt, this.motion);
        }
        this.debug.update(this.solver);
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    this.animationFrame = requestAnimationFrame(tick);
  }

  private updatePointer(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (this.preset !== 'Look At Target') return;
    this.updatePointer(event);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.targetMarker, false)[0];
    if (!hit) return;
    this.draggingTarget = true;
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.draggingTarget) return;
    this.updatePointer(event);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint)) {
      this.targetMarker.position.copy(this.dragPoint);
      this.targetMarker.position.y = 1.55;
    }
  };

  private onPointerUp = (): void => {
    this.draggingTarget = false;
    this.controls.enabled = true;
  };

  dispose(): void {
    this.isRunning = false;
    cancelAnimationFrame(this.animationFrame);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.dispose();
    this.container.removeChild(this.renderer.domElement);
  }
}
