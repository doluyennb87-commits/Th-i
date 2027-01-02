import * as T from 'three';

const { sin, cos, abs, max, min, PI } = Math;
const clamp = (v: number, lo: number, hi: number) => max(lo, min(hi, v));

// ============================================================
// CONFIGURATION & TYPES
// ============================================================

export type Element = 'pyro' | 'hydro' | 'anemo' | 'electro' | 'geo' | 'cryo' | 'dendro';

export interface HeroStats {
  name: string;
  element: Element;
  height: number;
  mass: number;
  speedWalk: number;
  speedRun: number;
  attackPower: number;
  hairColor?: number;
  hairStyle?: 'ponytail' | 'twintails' | 'long' | 'short';
  outfitPrimary?: number;
  outfitSecondary?: number;
  accentColor?: number;
}

export interface AttackParams {
  type: 'slash' | 'pierce' | 'burst' | 'heavy';
  power: number;
  range: number;
  duration: number;
  hitCount: number; // Số đòn đánh (1-9 cho nổ chín mạng)
  hitDelay: number; // Khoảng cách giữa các đòn
}

export const ELEMENT_COLORS: Record<Element, { base: number; secondary: number; glow: number; hair: number; slash: number }> = {
  pyro:    { base: 0xd9383a, secondary: 0x261c21, glow: 0xff8a3d, hair: 0x3b2322, slash: 0xff4500 },
  hydro:   { base: 0x2e7de1, secondary: 0x1a2847, glow: 0x45e8ff, hair: 0xd8e8ff, slash: 0x00bfff },
  anemo:   { base: 0x36b588, secondary: 0x1e2d38, glow: 0x57ffd6, hair: 0xf0dfae, slash: 0x7fffd4 },
  electro: { base: 0x7b4ec9, secondary: 0x211936, glow: 0xd99bff, hair: 0xc9b3eb, slash: 0xda70d6 },
  geo:     { base: 0xc88a2e, secondary: 0x2b221a, glow: 0xffd066, hair: 0x4a3322, slash: 0xffd700 },
  cryo:    { base: 0x7cb8e8, secondary: 0x1e2b42, glow: 0xaef4ff, hair: 0xe8f3ff, slash: 0xe0ffff },
  dendro:  { base: 0x4ea854, secondary: 0x1b2e22, glow: 0x9bff66, hair: 0xf2f7e6, slash: 0x00ff7f },
};

// Bone indices in Skeleton
const BONE_NAMES = [
  'pelvis',      // 0
  'spine_01',    // 1
  'spine_02',    // 2
  'chest',       // 3
  'neck',        // 4
  'head',        // 5
  'thigh_L',     // 6
  'calf_L',      // 7
  'foot_L',      // 8
  'thigh_R',     // 9
  'calf_R',      // 10
  'foot_R',      // 11
  'upperArm_L',  // 12
  'forearm_L',   // 13
  'upperArm_R',  // 14
  'forearm_R',   // 15
  'skirtBack',   // 16
  'hairTail',    // 17
  'cape',        // 18
  'spine_03',    // 19
] as const;

type BoneName = (typeof BONE_NAMES)[number];

// ============================================================
// GENSHIN TOON GRADIENT & PROCEDURAL ANIME FACE TEXTURE
// ============================================================

function createGenshinGradient(): T.DataTexture {
  // 4-band crisp anime cel shading ramp
  const data = new Uint8Array([
    118, 114, 134, 255,
    172, 168, 186, 255,
    228, 226, 234, 255,
    255, 255, 255, 255,
  ]);
  const tex = new T.DataTexture(data, 4, 1, T.RGBAFormat);
  tex.minFilter = T.NearestFilter;
  tex.magFilter = T.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

const SHARED_GRADIENT = createGenshinGradient();

function createAnimeFaceTexture(eyeHex: number): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Base warm anime skin
  ctx.fillStyle = '#fde0c8';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle nose shadow & cheek blush
  const blushGradL = ctx.createRadialGradient(168, 300, 4, 168, 300, 42);
  blushGradL.addColorStop(0, 'rgba(255, 130, 140, 0.36)');
  blushGradL.addColorStop(1, 'rgba(255, 130, 140, 0)');
  ctx.fillStyle = blushGradL;
  ctx.fillRect(120, 250, 96, 96);

  const blushGradR = ctx.createRadialGradient(344, 300, 4, 344, 300, 42);
  blushGradR.addColorStop(0, 'rgba(255, 130, 140, 0.36)');
  blushGradR.addColorStop(1, 'rgba(255, 130, 140, 0)');
  ctx.fillStyle = blushGradR;
  ctx.fillRect(296, 250, 96, 96);

  const eyeCol = new T.Color(eyeHex);
  const irisTop = `rgb(${Math.round(eyeCol.r * 130)}, ${Math.round(eyeCol.g * 130)}, ${Math.round(eyeCol.b * 130)})`;
  const irisBot = `rgb(${Math.round(min(255, eyeCol.r * 255 + 40))}, ${Math.round(min(255, eyeCol.g * 255 + 40))}, ${Math.round(min(255, eyeCol.b * 255 + 40))})`;

  for (const cx of [186, 326]) {
    const cy = 248;
    // Sclera
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 34, 38, 0, 0, PI * 2);
    ctx.fill();

    // Iris gradient
    const ig = ctx.createLinearGradient(cx, cy - 30, cx, cy + 32);
    ig.addColorStop(0, irisTop);
    ig.addColorStop(1, irisBot);
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 22, 30, 0, 0, PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#181424';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, 10, 14, 0, 0, PI * 2);
    ctx.fill();

    // Anime catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 8, cy - 11, 7.5, 0, PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 9, cy + 10, 3.8, 0, PI * 2);
    ctx.fill();

    // Upper thick curved eyelash
    ctx.strokeStyle = '#251a22';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy + 4, 36, PI * 1.12, PI * 1.88);
    ctx.stroke();

    // Eyebrow
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy - 52);
    ctx.quadraticCurveTo(cx, cy - 60, cx + 28, cy - 50);
    ctx.stroke();
  }

  // Soft nose & gentle anime smile
  ctx.fillStyle = 'rgba(205, 130, 115, 0.55)';
  ctx.beginPath();
  ctx.arc(256, 294, 3.5, 0, PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#b85c5c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 330, 14, 0.18 * PI, 0.82 * PI);
  ctx.stroke();

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

// ============================================================
// GENSHIN CEL-SHADING & INVERTED-HULL OUTLINE MATERIALS
// ============================================================

function createGenshinToonMaterial(opts: {
  color?: number;
  vertexColors?: boolean;
  map?: T.Texture;
  emissive?: number;
  emissiveIntensity?: number;
  rimStrength?: number;
}) {
  const mat = new T.MeshToonMaterial({
    color: opts.color ?? 0xffffff,
    vertexColors: opts.vertexColors ?? false,
    map: opts.map ?? null,
    gradientMap: SHARED_GRADIENT,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    side: T.DoubleSide,
  });

  const rimStrength = opts.rimStrength ?? 0.55;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.fragmentShader =
      'uniform float uRimStrength;\n' +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 viewD = normalize(vViewPosition);
        float rim = 1.0 - max(dot(viewD, normal), 0.0);
        rim = smoothstep(0.55, 0.95, rim);
        gl_FragColor.rgb += vec3(1.0, 0.93, 0.82) * rim * uRimStrength;
        #include <dithering_fragment>
        `,
      );
  };
  return mat;
}

function createOutlineMaterial(thickness = 0.012): T.MeshBasicMaterial {
  const mat = new T.MeshBasicMaterial({
    color: 0x1c1424,
    side: T.BackSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutline = { value: thickness };
    shader.vertexShader =
      'uniform float uOutline;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed += normalize(objectNormal) * uOutline;`,
      );
  };
  return mat;
}

// ============================================================
// CONTINUOUS SKINNED HUMANOID GEOMETRY BUILDER
// ============================================================

interface LoftRing {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  color: T.Color;
  weights: [number, number][]; // [boneIdx, weight]
}

function appendLoft(
  rings: LoftRing[],
  segU: number,
  positions: number[],
  uvs: number[],
  colors: number[],
  skinIndices: number[],
  skinWeights: number[],
  indices: number[],
  capBottom = false,
  capTop = false,
) {
  const baseVert = positions.length / 3;
  const ringCount = rings.length;

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const vCoord = r / max(1, ringCount - 1);

    // Normalize up to 4 bone weights
    const wPairs = ring.weights.slice(0, 4);
    while (wPairs.length < 4) wPairs.push([0, 0]);
    const wSum = wPairs.reduce((s, p) => s + p[1], 0) || 1;

    for (let u = 0; u <= segU; u++) {
      const ang = (u / segU) * PI * 2;
      const x = ring.cx + cos(ang) * ring.rx;
      const y = ring.cy;
      const z = ring.cz + sin(ang) * ring.rz;

      positions.push(x, y, z);
      uvs.push(u / segU, vCoord);
      colors.push(ring.color.r, ring.color.g, ring.color.b);
      skinIndices.push(wPairs[0][0], wPairs[1][0], wPairs[2][0], wPairs[3][0]);
      skinWeights.push(
        wPairs[0][1] / wSum,
        wPairs[1][1] / wSum,
        wPairs[2][1] / wSum,
        wPairs[3][1] / wSum,
      );
    }
  }

  const stride = segU + 1;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let u = 0; u < segU; u++) {
      const a = baseVert + r * stride + u;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const pushCap = (ringIdx: number, flip: boolean) => {
    const ring = rings[ringIdx];
    const centerIdx = positions.length / 3;
    const wPairs = ring.weights.slice(0, 4);
    while (wPairs.length < 4) wPairs.push([0, 0]);
    const wSum = wPairs.reduce((s, p) => s + p[1], 0) || 1;

    positions.push(ring.cx, ring.cy, ring.cz);
    uvs.push(0.5, 0.5);
    colors.push(ring.color.r, ring.color.g, ring.color.b);
    skinIndices.push(wPairs[0][0], wPairs[1][0], wPairs[2][0], wPairs[3][0]);
    skinWeights.push(
      wPairs[0][1] / wSum,
      wPairs[1][1] / wSum,
      wPairs[2][1] / wSum,
      wPairs[3][1] / wSum,
    );

    const ringStart = baseVert + ringIdx * stride;
    for (let u = 0; u < segU; u++) {
      const i0 = ringStart + u;
      const i1 = i0 + 1;
      if (flip) indices.push(centerIdx, i0, i1);
      else indices.push(centerIdx, i1, i0);
    }
  };

  if (capBottom) pushCap(0, true);
  if (capTop) pushCap(ringCount - 1, false);
}

function buildSkinnedBodyGeometry(
  h: number,
  primaryHex: number,
  secondaryHex: number,
  accentHex: number,
): T.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];

  const cSkin = new T.Color(0xfde0c8);
  const cPrim = new T.Color(primaryHex);
  const cSec = new T.Color(secondaryHex);
  const cAcc = new T.Color(accentHex);
  const cBoot = new T.Color(0x251e28);

  const s = h / 1.7; // Normalized scale to 1.70m anime proportions

  // 1. Continuous Torso -> Waist -> Chest -> Neck (smooth anatomical silhouette)
  const torsoRings: LoftRing[] = [
    { cx: 0, cy: 0.78 * s, cz: 0, rx: 0.145 * s, rz: 0.105 * s, color: cSec,  weights: [[0, 1]] },
    { cx: 0, cy: 0.86 * s, cz: 0, rx: 0.140 * s, rz: 0.100 * s, color: cSec,  weights: [[0, 0.8], [1, 0.2]] },
    { cx: 0, cy: 0.96 * s, cz: 0, rx: 0.105 * s, rz: 0.080 * s, color: cAcc,  weights: [[1, 0.7], [0, 0.3]] }, // Slim waist + sash
    { cx: 0, cy: 1.08 * s, cz: 0, rx: 0.128 * s, rz: 0.095 * s, color: cPrim, weights: [[2, 0.7], [1, 0.3]] },
    { cx: 0, cy: 1.21 * s, cz: 0.01 * s, rx: 0.155 * s, rz: 0.112 * s, color: cPrim, weights: [[3, 0.8], [2, 0.2]] }, // Ribcage
    { cx: 0, cy: 1.32 * s, cz: 0, rx: 0.165 * s, rz: 0.102 * s, color: cPrim, weights: [[3, 0.95], [4, 0.05]] }, // Shoulders/Collar
    { cx: 0, cy: 1.38 * s, cz: 0, rx: 0.085 * s, rz: 0.075 * s, color: cAcc,  weights: [[3, 0.5], [4, 0.5]] }, // Collar trim
    { cx: 0, cy: 1.43 * s, cz: 0, rx: 0.052 * s, rz: 0.052 * s, color: cSkin, weights: [[4, 0.8], [5, 0.2]] }, // Neck base
    { cx: 0, cy: 1.50 * s, cz: 0, rx: 0.048 * s, rz: 0.048 * s, color: cSkin, weights: [[5, 0.85], [4, 0.15]] }, // Neck top
  ];
  appendLoft(torsoRings, 16, positions, uvs, colors, skinIndices, skinWeights, indices, true, true);

  // 2. Continuous Flared Genshin Coat / Skirt (from waist to mid-calf)
  const skirtRings: LoftRing[] = [
    { cx: 0, cy: 0.97 * s, cz: -0.005 * s, rx: 0.112 * s, rz: 0.088 * s, color: cAcc,  weights: [[1, 0.5], [0, 0.5]] },
    { cx: 0, cy: 0.85 * s, cz: -0.01 * s,  rx: 0.165 * s, rz: 0.125 * s, color: cPrim, weights: [[0, 0.85], [16, 0.15]] },
    { cx: 0, cy: 0.68 * s, cz: -0.025 * s, rx: 0.225 * s, rz: 0.165 * s, color: cSec,  weights: [[0, 0.4], [16, 0.4], [6, 0.1], [9, 0.1]] },
    { cx: 0, cy: 0.52 * s, cz: -0.04 * s,  rx: 0.265 * s, rz: 0.195 * s, color: cPrim, weights: [[16, 0.65], [6, 0.175], [9, 0.175]] },
  ];
  appendLoft(skirtRings, 18, positions, uvs, colors, skinIndices, skinWeights, indices, false, false);

  // 3. Continuous Left & Right Legs (Thigh -> Knee -> Calf -> Boot -> Foot)
  for (const side of [-1, 1]) {
    const thighIdx = side < 0 ? 6 : 9;
    const calfIdx = side < 0 ? 7 : 10;
    const footIdx = side < 0 ? 8 : 11;
    const hx = side * 0.095 * s;

    const legRings: LoftRing[] = [
      { cx: hx, cy: 0.83 * s, cz: 0, rx: 0.072 * s, rz: 0.072 * s, color: cSec,  weights: [[0, 0.5], [thighIdx, 0.5]] },
      { cx: hx, cy: 0.66 * s, cz: 0, rx: 0.066 * s, rz: 0.066 * s, color: cSkin, weights: [[thighIdx, 1]] },
      { cx: hx, cy: 0.48 * s, cz: 0.005 * s, rx: 0.052 * s, rz: 0.052 * s, color: cSkin, weights: [[thighIdx, 0.5], [calfIdx, 0.5]] }, // Knee
      { cx: hx, cy: 0.34 * s, cz: -0.005 * s, rx: 0.056 * s, rz: 0.058 * s, color: cBoot, weights: [[calfIdx, 1]] }, // Boot cuff
      { cx: hx, cy: 0.16 * s, cz: -0.005 * s, rx: 0.044 * s, rz: 0.046 * s, color: cBoot, weights: [[calfIdx, 0.85], [footIdx, 0.15]] },
      { cx: hx, cy: 0.06 * s, cz: 0.025 * s,  rx: 0.048 * s, rz: 0.078 * s, color: cBoot, weights: [[footIdx, 0.9], [calfIdx, 0.1]] },
      { cx: hx, cy: 0.00 * s, cz: 0.035 * s,  rx: 0.050 * s, rz: 0.088 * s, color: cBoot, weights: [[footIdx, 1]] },
    ];
    appendLoft(legRings, 12, positions, uvs, colors, skinIndices, skinWeights, indices, true, true);
  }

  // 4. Continuous Left & Right Arms (Shoulder -> Elbow -> Forearm -> Sleeve Cuff -> Hand)
  for (const side of [-1, 1]) {
    const upIdx = side < 0 ? 12 : 14;
    const lowIdx = side < 0 ? 13 : 15;
    const sx = side * 0.175 * s;

    const armRings: LoftRing[] = [
      { cx: sx,              cy: 1.32 * s, cz: 0, rx: 0.052 * s, rz: 0.052 * s, color: cPrim, weights: [[3, 0.45], [upIdx, 0.55]] },
      { cx: sx + side * 0.03 * s, cy: 1.19 * s, cz: 0, rx: 0.044 * s, rz: 0.044 * s, color: cSkin, weights: [[upIdx, 1]] },
      { cx: sx + side * 0.05 * s, cy: 1.07 * s, cz: 0, rx: 0.040 * s, rz: 0.040 * s, color: cSkin, weights: [[upIdx, 0.5], [lowIdx, 0.5]] }, // Elbow
      { cx: sx + side * 0.06 * s, cy: 0.94 * s, cz: 0.01 * s, rx: 0.046 * s, rz: 0.046 * s, color: cPrim, weights: [[lowIdx, 1]] }, // Sleeve
      { cx: sx + side * 0.065 * s, cy: 0.84 * s, cz: 0.015 * s, rx: 0.036 * s, rz: 0.036 * s, color: cAcc, weights: [[lowIdx, 1]] }, // Glove cuff
      { cx: sx + side * 0.065 * s, cy: 0.77 * s, cz: 0.02 * s,  rx: 0.032 * s, rz: 0.034 * s, color: cSkin, weights: [[lowIdx, 1]] }, // Hand
    ];
    appendLoft(armRings, 10, positions, uvs, colors, skinIndices, skinWeights, indices, true, true);
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================
// SCULPTED ANIME HEAD & CURVED LAYERED HAIR
// ============================================================

function buildAnimeHeadGeometry(r: number): T.BufferGeometry {
  const geo = new T.SphereGeometry(r, 24, 20);
  const pos = geo.attributes.position as T.BufferAttribute;
  const v = new T.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Taper jawline and chin subtly downward and forward for an anime face silhouette
    if (v.y < 0) {
      const t = clamp(-v.y / r, 0, 1);
      v.x *= 1 - t * 0.34;
      v.z *= 1 - t * 0.22;
      if (v.z > 0) v.z += t * 0.04 * r;
      v.y *= 1.12;
    }
    // Flatten face front slightly so eyes/blush map cleanly without spherical distortion
    if (v.z > r * 0.35 && abs(v.x) < r * 0.7 && v.y < r * 0.45) {
      v.z = r * 0.35 + (v.z - r * 0.35) * 0.78;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createCurvedHairStrand(points: T.Vector3[], radiusStart: number, radiusEnd: number): T.BufferGeometry {
  const curve = new T.CatmullRomCurve3(points);
  const segs = 12;
  const radSegs = 6;
  const geo = new T.TubeGeometry(curve, segs, radiusStart, radSegs, false);
  const pos = geo.attributes.position as T.BufferAttribute;
  const center = new T.Vector3();
  const p = new T.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, center);
    const scale = (radiusStart * (1 - t) + radiusEnd * t) / radiusStart;
    for (let j = 0; j <= radSegs; j++) {
      const idx = i * (radSegs + 1) + j;
      p.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(scale).add(center);
      pos.setXYZ(idx, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function createWeaponMesh(element: Element, s: number): T.Group {
  const col = ELEMENT_COLORS[element];
  const g = new T.Group();
  const bladeMat = createGenshinToonMaterial({
    color: 0xeaf4ff,
    emissive: col.glow,
    emissiveIntensity: 0.35,
    rimStrength: 0.9,
  });
  const guardMat = createGenshinToonMaterial({ color: 0xf0c96b, rimStrength: 0.7 });

  const hilt = new T.Mesh(new T.CylinderGeometry(0.018 * s, 0.022 * s, 0.24 * s, 8), guardMat);
  g.add(hilt);

  const guard = new T.Mesh(new T.OctahedronGeometry(0.08 * s, 0), guardMat);
  guard.scale.set(2.2, 0.55, 0.7);
  guard.position.y = 0.13 * s;
  g.add(guard);

  const blade = new T.Mesh(new T.ConeGeometry(0.052 * s, 0.92 * s, 4), bladeMat);
  blade.scale.set(1.0, 1.0, 0.32);
  blade.position.y = 0.59 * s;
  blade.castShadow = true;
  g.add(blade);

  return g;
}

// ============================================================
// SECONDARY MOTION SPRING
// ============================================================

class Spring {
  current: T.Vector3;
  target: T.Vector3;
  velocity: T.Vector3;
  stiffness: number;
  damping: number;

  constructor(initial: T.Vector3, stiffness = 0.14, damping = 0.85) {
    this.current = initial.clone();
    this.target = initial.clone();
    this.velocity = new T.Vector3();
    this.stiffness = stiffness;
    this.damping = damping;
  }

  update(dt: number) {
    const force = this.target.clone().sub(this.current).multiplyScalar(this.stiffness * 60 * dt);
    this.velocity.add(force);
    this.velocity.multiplyScalar(Math.pow(this.damping, 60 * dt));
    this.current.addScaledVector(this.velocity, dt * 60);
  }
}

// ============================================================
// MAIN HERO CLASS (GENSHIN-STYLE 3D SKINNED CHARACTER)
// ============================================================

export class Hero {
  group: T.Group;
  stats: HeroStats;
  bones: Record<BoneName, T.Bone>;
  skeleton: T.Skeleton;
  skinnedMesh!: T.SkinnedMesh;
  outlineMesh!: T.SkinnedMesh;
  gliderGroup!: T.Group;
  weaponGroup!: T.Group;

  state: 'idle' | 'walk' | 'run' | 'glide' | 'attack_light' | 'attack_heavy' | 'attack_burst' | 'hurt' | 'die' = 'idle';
  timer = 0;

  rootPos: T.Vector3;
  facingAngle = 0;
  targetFacingAngle = 0;

  hairSpring: Spring;
  capeSpring: Spring;

  particles!: T.Points;
  slashParticles!: T.Points;
  explosionParticles!: T.Points;
  particleVelocities!: Float32Array;
  slashVelocities!: Float32Array;
  private burstEffects: { mesh: T.Mesh; life: number; angle: number; vy: number; orbit: boolean }[] = [];
  private lastHeadY = 0;

  constructor(scene: T.Scene | null, stats: HeroStats, x: number, y: number, z: number) {
    this.stats = stats;
    this.rootPos = new T.Vector3(x, y, z);

    this.group = new T.Group();
    this.group.position.copy(this.rootPos);
    if (scene) scene.add(this.group);

    this.bones = this.buildSkeleton();
    this.skeleton = new T.Skeleton(BONE_NAMES.map((n) => this.bones[n]));

    this.buildSkinnedCharacter();
    this.initParticles();

    this.hairSpring = new Spring(new T.Vector3(), 0.16, 0.84);
    this.capeSpring = new Spring(new T.Vector3(), 0.12, 0.88);
  }

  private buildSkeleton(): Record<BoneName, T.Bone> {
    const s = this.stats.height / 1.7;
    const b = {} as Record<BoneName, T.Bone>;
    for (const name of BONE_NAMES) {
      b[name] = new T.Bone();
      b[name].name = name;
      b[name].rotation.order = 'YXZ';
    }

    b.pelvis.position.set(0, 0.82 * s, 0);
    b.spine_01.position.set(0, 0.11 * s, 0);
    b.spine_02.position.set(0, 0.11 * s, 0);
    b.spine_03.position.set(0, 0.11 * s, 0);
    b.chest.position.set(0, 0.11 * s, 0);
    b.neck.position.set(0, 0.16 * s, 0);
    b.head.position.set(0, 0.08 * s, 0);

    b.pelvis.add(b.spine_01);
    b.spine_01.add(b.spine_02);
    b.spine_02.add(b.spine_03);
    b.spine_03.add(b.chest);
    b.chest.add(b.neck);
    b.neck.add(b.head);

    // Legs
    b.thigh_L.position.set(-0.095 * s, 0.01 * s, 0);
    b.calf_L.position.set(0, -0.35 * s, 0);
    b.foot_L.position.set(0, -0.42 * s, 0);
    b.pelvis.add(b.thigh_L);
    b.thigh_L.add(b.calf_L);
    b.calf_L.add(b.foot_L);

    b.thigh_R.position.set(0.095 * s, 0.01 * s, 0);
    b.calf_R.position.set(0, -0.35 * s, 0);
    b.foot_R.position.set(0, -0.42 * s, 0);
    b.pelvis.add(b.thigh_R);
    b.thigh_R.add(b.calf_R);
    b.calf_R.add(b.foot_R);

    // Arms
    b.upperArm_L.position.set(-0.175 * s, 0.06 * s, 0);
    b.forearm_L.position.set(-0.05 * s, -0.25 * s, 0);
    b.chest.add(b.upperArm_L);
    b.upperArm_L.add(b.forearm_L);

    b.upperArm_R.position.set(0.175 * s, 0.06 * s, 0);
    b.forearm_R.position.set(0.05 * s, -0.25 * s, 0);
    b.chest.add(b.upperArm_R);
    b.upperArm_R.add(b.forearm_R);

    // Skirt, Hair Tail & Cape
    b.skirtBack.position.set(0, -0.02 * s, -0.04 * s);
    b.pelvis.add(b.skirtBack);

    b.hairTail.position.set(0, 0.14 * s, -0.14 * s);
    b.head.add(b.hairTail);

    b.cape.position.set(0, 0.08 * s, -0.12 * s);
    b.chest.add(b.cape);

    this.group.add(b.pelvis);
    this.group.updateMatrixWorld(true);
    return b;
  }

  private buildSkinnedCharacter() {
    const s = this.stats.height / 1.7;
    const elemCol = ELEMENT_COLORS[this.stats.element];
    const primary = this.stats.outfitPrimary ?? elemCol.base;
    const secondary = this.stats.outfitSecondary ?? elemCol.secondary;
    const accent = this.stats.accentColor ?? elemCol.glow;
    const hairColor = this.stats.hairColor ?? elemCol.hair;

    // 1. Continuous SkinnedMesh Body + Outfit + Limbs + Coat
    const bodyGeo = buildSkinnedBodyGeometry(this.stats.height, primary, secondary, accent);
    const bodyMat = createGenshinToonMaterial({ vertexColors: true, rimStrength: 0.52 });
    this.skinnedMesh = new T.SkinnedMesh(bodyGeo, bodyMat);
    this.skinnedMesh.castShadow = true;
    this.skinnedMesh.receiveShadow = true;
    this.skinnedMesh.add(this.bones.pelvis);
    this.skinnedMesh.bind(this.skeleton);
    this.group.add(this.skinnedMesh);

    // Inverted-hull Anime Outline SkinnedMesh sharing the exact skeleton
    const outlineMat = createOutlineMaterial(0.011 * s);
    this.outlineMesh = new T.SkinnedMesh(bodyGeo, outlineMat);
    this.outlineMesh.bind(this.skeleton, this.skinnedMesh.bindMatrix);
    this.group.add(this.outlineMesh);

    // 2. Sculpted Anime Head & Painted Eyes attached to `head` bone
    const headR = 0.148 * s;
    const headGroup = new T.Group();
    headGroup.position.y = 0.12 * s;
    this.bones.head.add(headGroup);

    const headGeo = buildAnimeHeadGeometry(headR);
    const faceMat = createGenshinToonMaterial({
      map: createAnimeFaceTexture(elemCol.glow),
      rimStrength: 0.38,
    });
    const headMesh = new T.Mesh(headGeo, faceMat);
    headMesh.castShadow = true;
    // Rotate so UV center (0.5, 0.5) faces +Z forward
    headMesh.rotation.y = -PI / 2;
    headGroup.add(headMesh);

    const headOutline = new T.Mesh(headGeo, createOutlineMaterial(0.009 * s));
    headOutline.rotation.y = -PI / 2;
    headGroup.add(headOutline);

    // 3. Sculpted Layered Anime Hair (Cap + Curved Bangs + Flowing Tail)
    const hairMat = createGenshinToonMaterial({ color: hairColor, rimStrength: 0.65 });
    const hairCap = new T.Mesh(
      new T.SphereGeometry(headR * 1.07, 20, 14, 0, PI * 2, 0, PI * 0.62),
      hairMat,
    );
    hairCap.position.y = 0.02 * s;
    hairCap.rotation.x = -0.18;
    hairCap.castShadow = true;
    headGroup.add(hairCap);

    // Curved front bangs & cheek-framing locks
    const bangOffsets = [-0.095, -0.055, -0.015, 0.025, 0.065, 0.10];
    for (let i = 0; i < bangOffsets.length; i++) {
      const bx = bangOffsets[i] * s;
      const sideLock = i === 0 || i === bangOffsets.length - 1;
      const pts = sideLock
        ? [
            new T.Vector3(bx * 1.15, 0.09 * s, 0.06 * s),
            new T.Vector3(bx * 1.28, -0.02 * s, 0.12 * s),
            new T.Vector3(bx * 1.12, -0.18 * s, 0.10 * s),
          ]
        : [
            new T.Vector3(bx, 0.13 * s, 0.08 * s),
            new T.Vector3(bx * 1.05, 0.05 * s, 0.155 * s),
            new T.Vector3(bx * 0.95, -0.03 * s, 0.145 * s),
          ];
      const strand = new T.Mesh(createCurvedHairStrand(pts, 0.026 * s, 0.004 * s), hairMat);
      headGroup.add(strand);
    }

    // Flowing Hair Tail attached to `hairTail` bone (spring-driven)
    const tailPts = [
      new T.Vector3(0, 0, 0),
      new T.Vector3(0, -0.14 * s, -0.10 * s),
      new T.Vector3(0, -0.34 * s, -0.14 * s),
      new T.Vector3(0, -0.52 * s, -0.10 * s),
    ];
    const hairTailMesh = new T.Mesh(createCurvedHairStrand(tailPts, 0.058 * s, 0.008 * s), hairMat);
    hairTailMesh.castShadow = true;
    this.bones.hairTail.add(hairTailMesh);

    // 4. Flowing Scarf / Cape attached to `cape` bone
    const capeMat = createGenshinToonMaterial({ color: primary, rimStrength: 0.7 });
    const capeMesh = new T.Mesh(new T.PlaneGeometry(0.28 * s, 0.58 * s, 4, 8), capeMat);
    capeMesh.position.set(0, -0.28 * s, -0.04 * s);
    capeMesh.rotation.x = 0.12;
    this.bones.cape.add(capeMesh);

    // 5. Glowing Elemental Vision Gem on hip/back
    const vision = new T.Mesh(
      new T.OctahedronGeometry(0.055 * s, 0),
      new T.MeshBasicMaterial({ color: elemCol.glow }),
    );
    vision.position.set(0.11 * s, 0.04 * s, -0.12 * s);
    this.bones.pelvis.add(vision);

    // 6. Sculpted 3D Sword attached to right forearm hand
    this.weaponGroup = createWeaponMesh(this.stats.element, s);
    this.weaponGroup.position.set(0.015 * s, -0.28 * s, 0.04 * s);
    this.weaponGroup.rotation.x = PI * 0.48;
    this.bones.forearm_R.add(this.weaponGroup);

    // 7. Wind Glider Wings (hidden unless gliding)
    this.gliderGroup = new T.Group();
    this.gliderGroup.position.set(0, 0.12 * s, -0.14 * s);
    this.gliderGroup.visible = false;
    const wingShape = new T.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.65 * s, 0.42 * s, 1.25 * s, 0.12 * s);
    wingShape.lineTo(1.0 * s, -0.32 * s);
    wingShape.quadraticCurveTo(0.5 * s, -0.14 * s, 0, -0.28 * s);
    wingShape.closePath();
    const wingGeo = new T.ShapeGeometry(wingShape);
    const wingMat = createGenshinToonMaterial({
      color: elemCol.glow,
      emissive: elemCol.glow,
      emissiveIntensity: 0.35,
    });
    const wingR = new T.Mesh(wingGeo, wingMat);
    const wingL = new T.Mesh(wingGeo, wingMat);
    wingL.scale.x = -1;
    this.gliderGroup.add(wingR, wingL);
    this.bones.chest.add(this.gliderGroup);
  }

  private initParticles() {
    const count = 70;
    const geometry = new T.BufferGeometry();
    const positions = new Float32Array(count * 3);
    this.particleVelocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 1.1;
      positions[i * 3 + 1] = Math.random() * this.stats.height;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 1.1;

      this.particleVelocities[i * 3] = (Math.random() - 0.5) * 0.015;
      this.particleVelocities[i * 3 + 1] = 0.012 + Math.random() * 0.02;
      this.particleVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.015;
    }

    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));

    const elemCol = ELEMENT_COLORS[this.stats.element];
    const material = new T.PointsMaterial({
      color: elemCol.glow,
      size: 0.075,
      transparent: true,
      opacity: 0.65,
      blending: T.AdditiveBlending,
      depthWrite: false,
    });

    this.particles = new T.Points(geometry, material);
    this.group.add(this.particles);

    // Slash particles
    const slashCount = 35;
    const slashGeo = new T.BufferGeometry();
    const slashPos = new Float32Array(slashCount * 3);
    this.slashVelocities = new Float32Array(slashCount * 3);
    for (let i = 0; i < slashCount; i++) {
      slashPos[i * 3] = (Math.random() - 0.5) * 0.8;
      slashPos[i * 3 + 1] = Math.random() * 1.2;
      slashPos[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
      this.slashVelocities[i * 3] = (Math.random() - 0.5) * 0.08;
      this.slashVelocities[i * 3 + 1] = 0.12 + Math.random() * 0.12;
      this.slashVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
    }
    slashGeo.setAttribute('position', new T.BufferAttribute(slashPos, 3));
    this.slashParticles = new T.Points(
      slashGeo,
      new T.PointsMaterial({
        color: elemCol.slash,
        size: 0.12,
        transparent: true,
        opacity: 0.0,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.group.add(this.slashParticles);

    // Explosion particles
    const expCount = 120;
    const expGeo = new T.BufferGeometry();
    const expPos = new Float32Array(expCount * 3);
    for (let i = 0; i < expCount; i++) {
      expPos[i * 3] = (Math.random() - 0.5) * 1.2;
      expPos[i * 3 + 1] = Math.random() * 1.8;
      expPos[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
    }
    expGeo.setAttribute('position', new T.BufferAttribute(expPos, 3));
    this.explosionParticles = new T.Points(
      expGeo,
      new T.PointsMaterial({
        color: 0xffaa00,
        size: 0.09,
        transparent: true,
        opacity: 0.0,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.group.add(this.explosionParticles);
  }

  public performAttack(params: AttackParams) {
    this.state = params.type === 'burst' ? 'attack_burst' : params.type === 'heavy' ? 'attack_heavy' : 'attack_light';
    this.timer = 0;
    this.createSlashEffect(params);
    if (params.type === 'burst' || params.hitCount > 1) {
      this.createBurstEffect(params);
    }
  }

  private createSlashEffect(params: AttackParams) {
    const elemCol = ELEMENT_COLORS[this.stats.element];
    const slashMat = new T.MeshBasicMaterial({ color: elemCol.slash, transparent: true, opacity: 0.9 });
    const count = params.type === 'burst' ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const trail = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.85, 5), slashMat);
      trail.rotation.x = PI / 2;
      trail.rotation.z = (Math.random() - 0.5) * 1.6;
      trail.position.set((Math.random() - 0.5) * 2.0, 0.8 + Math.random() * 1.4, 0.6 + (Math.random() - 0.5) * 1.2);
      this.group.add(trail);
      this.burstEffects.push({ mesh: trail, life: 0.28, angle: 0, vy: -2.2, orbit: false });
    }
  }

  private createBurstEffect(params: AttackParams) {
    const elemCol = ELEMENT_COLORS[this.stats.element];
    const posAttr = this.explosionParticles.geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setXYZ(i, (Math.random() - 0.5) * 2.2, Math.random() * 2.0 + 0.3, (Math.random() - 0.5) * 2.2);
    }
    posAttr.needsUpdate = true;
    (this.explosionParticles.material as T.PointsMaterial).opacity = 0.95;

    const hits = clamp(params.hitCount, 1, 9);
    for (let i = 0; i < hits; i++) {
      const angle = (i / hits) * PI * 2;
      const blade = new T.Mesh(
        new T.CylinderGeometry(0.016, 0.016, 1.2, 6),
        new T.MeshBasicMaterial({ color: elemCol.glow }),
      );
      blade.rotation.x = PI / 2;
      blade.position.set(cos(angle) * 1.6, 0.8 + i * 0.1, sin(angle) * 1.6);
      this.group.add(blade);
      this.burstEffects.push({ mesh: blade, life: 0.65, angle, vy: 0, orbit: true });
    }
  }

  // ============================================================
  // ANIMATION & STATE CONTROL
  // ============================================================

  public setState(newState: Hero['state']) {
    if (this.state === newState) return;
    this.state = newState;
    this.timer = 0;
  }

  public setTargetDirection(angle: number) {
    this.targetFacingAngle = angle;
  }

  public move(deltaX: number, deltaZ: number, isRunning: boolean) {
    if (deltaX === 0 && deltaZ === 0) {
      if (this.state !== 'attack_light' && this.state !== 'attack_heavy' && this.state !== 'glide') {
        this.setState('idle');
      }
      return;
    }
    this.setState(isRunning ? 'run' : 'walk');
    this.rootPos.x += deltaX;
    this.rootPos.z += deltaZ;
    this.group.position.copy(this.rootPos);
    this.setTargetDirection(Math.atan2(deltaX, deltaZ));
  }

  public attack(type: 'light' | 'heavy') {
    this.setState(type === 'light' ? 'attack_light' : 'attack_heavy');
  }

  public takeDamage() {
    this.setState('hurt');
  }

  public die() {
    this.setState('die');
  }

  private resetBones() {
    for (const name of BONE_NAMES) {
      this.bones[name].rotation.set(0, 0, 0);
    }
    const s = this.stats.height / 1.7;
    this.bones.pelvis.position.set(0, 0.82 * s, 0);
  }

  private updateAnimation(dt: number, time: number) {
    this.timer += dt;

    let diff = this.targetFacingAngle - this.facingAngle;
    while (diff > PI) diff -= PI * 2;
    while (diff < -PI) diff += PI * 2;
    this.facingAngle += diff * min(1, 8 * dt);
    this.group.rotation.y = this.facingAngle;

    this.resetBones();
    this.gliderGroup.visible = this.state === 'glide';

    switch (this.state) {
      case 'idle':
        this.animIdle(time);
        break;
      case 'walk':
        this.animLocomotion(time, 1.0);
        break;
      case 'run':
        this.animLocomotion(time, 1.65);
        break;
      case 'glide':
        this.animGlide(time);
        break;
      case 'attack_light':
        this.animAttackLight();
        break;
      case 'attack_heavy':
        this.animAttackHeavy();
        break;
      case 'attack_burst':
        this.animAttackBurst();
        break;
      case 'hurt':
        this.animHurt();
        break;
      case 'die':
        this.animDie();
        break;
    }

    this.applySecondaryMotion(dt, time);
  }

  private animIdle(t: number) {
    const breath = sin(t * 2.1);
    this.bones.spine_02.rotation.x = breath * 0.035;
    this.bones.chest.rotation.x = breath * 0.04;
    this.bones.chest.rotation.z = cos(t * 1.1) * 0.025;
    this.bones.head.rotation.y = sin(t * 0.65) * 0.14;
    this.bones.upperArm_L.rotation.z = 0.08;
    this.bones.upperArm_R.rotation.z = -0.08;
  }

  private animLocomotion(t: number, speedMult: number) {
    const s = this.stats.height / 1.7;
    const freq = 7.5 * speedMult;
    const amp = 0.45 * min(1.35, speedMult);
    const phase = t * freq;

    // Pelvis vertical bounce + hip twist
    this.bones.pelvis.position.y = (0.82 + abs(sin(phase)) * 0.045) * s;
    this.bones.pelvis.rotation.y = sin(phase) * 0.14;
    this.bones.pelvis.rotation.x = speedMult > 1.2 ? 0.12 : 0.04;

    // Spine counter-rotation (natural human gait)
    this.bones.spine_01.rotation.y = -sin(phase) * 0.08;
    this.bones.chest.rotation.y = -sin(phase) * 0.14;
    this.bones.chest.rotation.x = speedMult > 1.2 ? 0.14 : 0.05;

    // Legs + Knees
    const legL = sin(phase) * amp;
    const legR = sin(phase + PI) * amp;
    this.bones.thigh_L.rotation.x = -legL;
    this.bones.thigh_R.rotation.x = -legR;
    this.bones.calf_L.rotation.x = max(0, legL * 0.95);
    this.bones.calf_R.rotation.x = max(0, legR * 0.95);

    // Arms + Elbows
    this.bones.upperArm_L.rotation.x = legL * 0.85;
    this.bones.upperArm_R.rotation.x = legR * 0.85;
    this.bones.forearm_L.rotation.x = -0.35 - max(0, -legL * 0.4);
    this.bones.forearm_R.rotation.x = -0.35 - max(0, -legR * 0.4);

    // Coat flare
    this.bones.skirtBack.rotation.x = 0.18 * speedMult + abs(sin(phase)) * 0.12;
  }

  private animGlide(t: number) {
    this.bones.pelvis.rotation.x = 0.25;
    this.bones.chest.rotation.x = 0.15;
    this.bones.upperArm_L.rotation.x = -2.1;
    this.bones.upperArm_R.rotation.x = -2.1;
    this.bones.thigh_L.rotation.x = 0.22 + sin(t * 3) * 0.05;
    this.bones.thigh_R.rotation.x = 0.35;
    this.bones.calf_R.rotation.x = 0.4;
    this.bones.cape.rotation.x = 0.75 + sin(t * 8) * 0.08;
  }

  private animAttackLight() {
    const p = clamp(this.timer / 0.4, 0, 1);
    if (p < 0.3) {
      const k = p / 0.3;
      this.bones.chest.rotation.y = -0.45 * k;
      this.bones.upperArm_R.rotation.x = -1.3 * k;
      this.bones.forearm_R.rotation.x = -0.6 * k;
    } else {
      const k = (p - 0.3) / 0.7;
      this.bones.chest.rotation.y = -0.45 + 1.05 * k;
      this.bones.upperArm_R.rotation.x = -1.3 + 2.4 * k;
      this.bones.forearm_R.rotation.x = -0.6 + 0.5 * k;
    }
    this.bones.thigh_R.rotation.x = -0.35 * sin(p * PI);
    if (p >= 1) this.setState('idle');
  }

  private animAttackHeavy() {
    const p = clamp(this.timer / 0.75, 0, 1);
    if (p < 0.38) {
      const k = p / 0.38;
      this.bones.chest.rotation.x = -0.25 * k;
      this.bones.upperArm_R.rotation.x = -2.3 * k;
    } else {
      const k = (p - 0.38) / 0.62;
      this.bones.chest.rotation.x = -0.25 + 0.65 * k;
      this.bones.upperArm_R.rotation.x = -2.3 + 3.6 * k;
    }
    if (p >= 1) this.setState('idle');
  }

  private animAttackBurst() {
    const p = clamp(this.timer / 0.6, 0, 1);
    if (p < 0.28) {
      const k = p / 0.28;
      this.bones.chest.rotation.x = -0.25 * k;
      this.bones.upperArm_R.rotation.x = -2.2 * k;
    } else {
      const k = (p - 0.28) / 0.72;
      this.bones.chest.rotation.y = -0.5 + 1.2 * k;
      this.bones.upperArm_R.rotation.x = -2.2 + 4.3 * k;
    }
    if (p >= 1) this.setState('idle');
  }

  private animHurt() {
    const p = clamp(this.timer / 0.3, 0, 1);
    this.bones.chest.rotation.x = -0.45 * (1 - p);
    this.bones.head.rotation.x = -0.25 * (1 - p);
    if (p >= 1) this.setState('idle');
  }

  private animDie() {
    const p = clamp(this.timer / 1.4, 0, 1);
    this.bones.pelvis.rotation.z = (PI / 2) * p;
    (this.particles.material as T.PointsMaterial).opacity = 1 - p;
  }

  private applySecondaryMotion(dt: number, t: number) {
    const headY = this.bones.pelvis.position.y;
    const headVel = headY - this.lastHeadY;
    this.lastHeadY = headY;

    const movingBoost = this.state === 'run' ? 0.55 : this.state === 'walk' ? 0.25 : 0.05;
    this.hairSpring.target.set(sin(t * 2.5) * 0.05, movingBoost - headVel * 1.5, 0);
    this.hairSpring.update(dt);
    this.bones.hairTail.rotation.x = clamp(this.hairSpring.current.y, -0.3, 0.9);
    this.bones.hairTail.rotation.z = clamp(this.hairSpring.current.x, -0.3, 0.3);

    this.capeSpring.target.set(sin(t * 3.1) * 0.06, movingBoost * 1.15, 0);
    this.capeSpring.update(dt);
    this.bones.cape.rotation.x = max(this.bones.cape.rotation.x, clamp(this.capeSpring.current.y, 0.06, 1.0));
  }

  public updateParticles(dt: number, t: number) {
    const posAttr = this.particles.geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      let x = posAttr.getX(i) + this.particleVelocities[i * 3] * dt * 20;
      let y = posAttr.getY(i) + this.particleVelocities[i * 3 + 1] * dt * 25;
      let z = posAttr.getZ(i) + this.particleVelocities[i * 3 + 2] * dt * 20;

      const angle = t * 1.5 + i * 0.15;
      x += sin(angle) * 0.004;
      z += cos(angle) * 0.004;

      if (y > this.stats.height + 0.6 || abs(x) > 1.5 || abs(z) > 1.5) {
        y = 0.08;
        x = (Math.random() - 0.5) * 0.6;
        z = (Math.random() - 0.5) * 0.6;
      }
      posAttr.setXYZ(i, x, y, z);
    }
    posAttr.needsUpdate = true;

    const pMat = this.particles.material as T.PointsMaterial;
    if (this.state !== 'die') {
      pMat.opacity = this.state.startsWith('attack') ? 0.95 : 0.55;
    }

    // Update slash & explosion particles + burst orbital blades
    const slashAttr = this.slashParticles.geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < slashAttr.count; i++) {
      let x = slashAttr.getX(i) + this.slashVelocities[i * 3] * dt * 20;
      let y = slashAttr.getY(i) + this.slashVelocities[i * 3 + 1] * dt * 20;
      let z = slashAttr.getZ(i) + this.slashVelocities[i * 3 + 2] * dt * 20;
      if (y > 2.2) {
        x = (Math.random() - 0.5) * 0.8;
        y = 0.3;
        z = (Math.random() - 0.5) * 0.8;
      }
      slashAttr.setXYZ(i, x, y, z);
    }
    slashAttr.needsUpdate = true;
    (this.slashParticles.material as T.PointsMaterial).opacity = this.state.startsWith('attack') ? 0.9 : 0.0;

    const expMat = this.explosionParticles.material as T.PointsMaterial;
    if (expMat.opacity > 0.01) expMat.opacity = max(0, expMat.opacity - dt * 1.4);

    for (let i = this.burstEffects.length - 1; i >= 0; i--) {
      const fx = this.burstEffects[i];
      fx.life -= dt;
      if (fx.orbit) {
        fx.angle += dt * 9;
        fx.mesh.position.x = cos(fx.angle) * 1.6;
        fx.mesh.position.z = sin(fx.angle) * 1.6;
        fx.mesh.rotation.z += dt * 12;
      } else {
        fx.mesh.position.y += fx.vy * dt;
      }
      if (fx.life <= 0) {
        this.group.remove(fx.mesh);
        this.burstEffects.splice(i, 1);
      }
    }
  }

  public update(dt: number, time: number) {
    this.updateAnimation(dt, time);
    this.updateParticles(dt, time);
  }
}

export function spawnHeroRoster(scene: T.Scene, groundFn?: (x: number, z: number) => number): Hero[] {
  const heroes: Hero[] = [];
  const roster: HeroStats[] = [
    { name: 'Hu Tao', element: 'pyro', height: 1.66, mass: 1.0, speedWalk: 2.5, speedRun: 5.0, attackPower: 100 },
    { name: 'Zhongli', element: 'geo', height: 1.85, mass: 1.5, speedWalk: 2.2, speedRun: 4.4, attackPower: 150 },
    { name: 'Keqing', element: 'electro', height: 1.65, mass: 0.9, speedWalk: 3.0, speedRun: 6.0, attackPower: 120 },
    { name: 'Furina', element: 'hydro', height: 1.62, mass: 0.8, speedWalk: 2.8, speedRun: 5.5, attackPower: 110 },
    { name: 'Wanderer', element: 'anemo', height: 1.72, mass: 0.85, speedWalk: 3.2, speedRun: 6.5, attackPower: 130 },
    { name: 'Ayaka', element: 'cryo', height: 1.68, mass: 0.95, speedWalk: 2.6, speedRun: 5.2, attackPower: 140 },
    { name: 'Nahida', element: 'dendro', height: 1.42, mass: 0.7, speedWalk: 2.2, speedRun: 4.5, attackPower: 90 },
  ];

  roster.forEach((stats, i) => {
    const angle = (i / roster.length) * PI * 2;
    const x = cos(angle) * 10;
    const z = 14 + sin(angle) * 10;
    const y = groundFn ? groundFn(x, z) : 0.4;
    heroes.push(new Hero(scene, stats, x, y, z));
  });

  return heroes;
}
