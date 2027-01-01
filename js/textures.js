// Procedural stylized anime/cel-shaded textures for Three.js

export function createToonGradient(THREE, bands = 4) {
  const colors = bands === 3
    ? new Uint8Array([115, 195, 255])
    : new Uint8Array([102, 152, 206, 255]);
  const tex = new THREE.DataTexture(colors, colors.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function createGrassTexture(THREE) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Rich sunlit meadow green base
  ctx.fillStyle = '#6db553';
  ctx.fillRect(0, 0, size, size);

  // Soft painterly patches
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 18 + Math.random() * 38;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = Math.random() > 0.45;
    g.addColorStop(0, bright ? 'rgba(138, 208, 92, 0.35)' : 'rgba(72, 145, 62, 0.32)');
    g.addColorStop(1, 'rgba(109, 181, 83, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized grass blade strokes
  for (let i = 0; i < 380; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(162, 224, 114, 0.55)' : 'rgba(62, 128, 52, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 5, y - 4 - Math.random() * 5);
    ctx.stroke();
  }

  // Tiny wildflower speckles
  const flowerColors = ['#fff8d6', '#fffef2', '#ffd76b', '#a8e4ff', '#ffbac8'];
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = flowerColors[Math.floor(Math.random() * flowerColors.length)];
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, 1.5 + Math.random() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStoneTexture(THREE) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d9d3c5';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 32) {
    const offset = ((y / 32) % 2) * 24;
    for (let x = -24; x < size + 24; x += 48) {
      const shade = 205 + Math.floor(Math.random() * 32);
      ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 14})`;
      ctx.fillRect(x + offset + 2, y + 2, 44, 28);
      ctx.strokeStyle = 'rgba(130, 122, 108, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + offset + 2, y + 2, 44, 28);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGlowTexture(THREE, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.35, inner.replace(',1)', ',0.6)'));
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFaceTexture(THREE, eyeColor = '#3282b8') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffe5d2';
  ctx.fillRect(0, 0, 256, 256);

  // Soft anime blush
  ctx.fillStyle = 'rgba(255, 145, 145, 0.32)';
  ctx.beginPath(); ctx.ellipse(76, 152, 22, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(180, 152, 22, 10, 0, 0, Math.PI * 2); ctx.fill();

  // Anime eyes
  const drawEye = (cx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(cx, 126, 22, 25, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = eyeColor;
    ctx.beginPath(); ctx.ellipse(cx, 128, 15, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b1d2e';
    ctx.beginPath(); ctx.ellipse(cx, 126, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx - 5, 118, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 6, 134, 2.8, 0, Math.PI * 2); ctx.fill();
    // Upper lash
    ctx.strokeStyle = '#2d2224';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, 128, 22, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  };
  drawEye(88);
  drawEye(168);

  // Subtle smile
  ctx.strokeStyle = '#a36559';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 168, 12, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
