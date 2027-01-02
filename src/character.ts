import * as T from 'three';

const { sin, cos } = Math;

export const sharedMood = { value: 0 };

// Material Cel-Shading tùy biến giống phong cách Genshin
const celMaterial = new T.ShaderMaterial({
  uniforms: {
    mood: sharedMood,
    colorBase: { value: new T.Color(0xffffff) },
    colorShadow: { value: new T.Color(0x4a5568) },
    lightDir: { value: new T.Vector3(-1, 1, -1).normalize() },
  },
  vertexShader: `
    varying vec3 vNormal;
    varying vec3 vViewPosition;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vViewPosition = -mvPosition.xyz;
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: `
    uniform vec3 colorBase;
    uniform vec3 colorShadow;
    uniform vec3 lightDir;
    uniform float mood; // 0: Day, 1: Sunset, 2: Night

    varying vec3 vNormal;
    varying vec3 vViewPosition;

    void main() {
      float dotNL = max(dot(vNormal, lightDir), 0.0);

      // Toon shading steps (giảm bậc ánh sáng để tạo nét vẽ tay)
      float shade = smoothstep(0.4, 0.6, dotNL);
      vec3 finalColor = mix(colorShadow, colorBase, shade);

      // Rim lighting effect (Viền sáng đặc trưng anime/genshin)
      float rim = 1.0 - max(dot(normalize(vViewPosition), vNormal), 0.0);
      rim = pow(rim, 3.0);

      // Màu viền thay đổi theo tâm trạng/thời gian
      vec3 rimColor = mix(vec3(1.0, 0.9, 0.7), vec3(0.5, 0.8, 1.0), mood / 2.0);
      finalColor += rimColor * rim * 0.6;

      gl_FragColor = vec4(finalColor, 1.0);
    }
  `,
  side: T.DoubleSide,
});

export class Character {
  group: T.Group;
  bodyParts: Record<string, T.Mesh> = {};
  particles!: T.Points;
  particlePositions!: Float32Array;
  velocity: T.Vector3;
  targetPos: T.Vector3;
  baseHeadY = 0.9 * 1.8;

  constructor(scene: T.Scene, x: number, y: number, z: number, name: string) {
    this.group = new T.Group();
    this.group.position.set(x, y, z);
    this.velocity = new T.Vector3();
    this.targetPos = new T.Vector3(x, y, z);

    this.buildBody(name);
    this.initParticles();

    scene.add(this.group);
  }

  buildBody(name: string) {
    const scale = 1.8;
    const headGeo = new T.SphereGeometry(0.25 * scale, 16, 16);
    const torsoGeo = new T.CylinderGeometry(0.2 * scale, 0.3 * scale, 0.8 * scale, 8);
    const limbGeo = new T.CapsuleGeometry(0.12 * scale, 0.6 * scale, 4, 8);

    // Ánh xạ màu sắc đơn giản dựa trên tên nhân vật
    let primaryColor = 0x3b82f6;
    if (name.includes('Hu Tao')) primaryColor = 0xff6b6b;
    if (name.includes('Zhongli')) primaryColor = 0xd4af37;
    if (name.includes('Keqing')) primaryColor = 0xe0e0ff;

    const mat = celMaterial.clone();
    mat.uniforms.colorBase.value.setHex(primaryColor);
    const shadowColor = new T.Color(primaryColor).multiplyScalar(0.4);
    mat.uniforms.colorShadow.value.copy(shadowColor);

    // Đầu
    const head = new T.Mesh(headGeo, mat);
    head.position.y = 0.9 * scale;
    this.baseHeadY = head.position.y;
    this.bodyParts.head = head;
    this.group.add(head);

    // Thân
    const torso = new T.Mesh(torsoGeo, mat);
    torso.position.y = 0.4 * scale;
    this.bodyParts.torso = torso;
    this.group.add(torso);

    // Tay chân
    const positions = [
      { x: -0.25, y: 0.4, z: 0, rotZ: 0.2, isLeg: false },
      { x: 0.25, y: 0.4, z: 0, rotZ: -0.2, isLeg: false },
      { x: -0.15, y: -0.1, z: 0, rotZ: 0, isLeg: true },
      { x: 0.15, y: -0.1, z: 0, rotZ: 0, isLeg: true },
    ];

    positions.forEach((p, i) => {
      const limb = new T.Mesh(limbGeo, mat);
      limb.position.set(p.x * scale, p.y * scale, p.z);
      limb.rotation.z = p.rotZ;
      if (p.isLeg) limb.rotation.x = Math.PI / 2;
      this.bodyParts[`limb_${i}`] = limb;
      this.group.add(limb);
    });
  }

  initParticles() {
    const count = 60; // Số hạt sương quanh người
    const geometry = new T.BufferGeometry();
    this.particlePositions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      this.particlePositions[i * 3] = (Math.random() - 0.5) * 0.6;
      this.particlePositions[i * 3 + 1] = Math.random() * 1.8;
      this.particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
    }

    geometry.setAttribute('position', new T.BufferAttribute(this.particlePositions, 3));

    const material = new T.PointsMaterial({
      color: 0xffffff,
      size: 0.06,
      transparent: true,
      opacity: 0.5,
      blending: T.AdditiveBlending,
      depthWrite: false,
    });

    this.particles = new T.Points(geometry, material);
    this.group.add(this.particles);
  }

  update(time: number, delta: number, mood = 0) {
    sharedMood.value = mood;

    // Animation Idle: Hơi thở & Lắc lư nhẹ
    const breath = sin(time * 2) * 0.02;
    const sway = cos(time * 1.5) * 0.01;

    if (this.bodyParts.torso) {
      this.bodyParts.torso.scale.y = 1 + breath;
      this.bodyParts.torso.rotation.z = sway;
    }
    if (this.bodyParts.head) {
      this.bodyParts.head.position.y = this.baseHeadY + breath * 0.5;
      this.bodyParts.head.rotation.y = sin(time * 0.5) * 0.15;
    }

    // Cập nhật hiệu ứng Sương sống (Breath/Mist)
    const posAttr = this.particles.geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      let y = posAttr.getY(i);
      y += delta * 0.6;

      if (y > 2.2) {
        y = 0.1;
        posAttr.setX(i, (Math.random() - 0.5) * 0.5);
        posAttr.setZ(i, (Math.random() - 0.5) * 0.5);
      }

      posAttr.setY(i, y);
      posAttr.setX(i, posAttr.getX(i) + sin(time * 3 + i) * 0.003);
      posAttr.setZ(i, posAttr.getZ(i) + cos(time * 2.5 + i) * 0.003);
    }
    posAttr.needsUpdate = true;

    (this.particles.material as T.PointsMaterial).opacity = mood === 2 ? 0.7 : 0.4;
  }

  moveTo(x: number, z: number) {
    this.targetPos.set(x, this.group.position.y, z);
  }
}
