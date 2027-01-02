import * as T from 'three';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export interface BackgroundHandle {
  sky: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  sun: T.Mesh<T.CircleGeometry, T.MeshBasicMaterial>;
  stars: T.Points<T.BufferGeometry, T.PointsMaterial>;
  update: (time: number, mood: number) => void;
}

export function createBackground(scene: T.Scene): BackgroundHandle {
  // Sky dome (BackSide so it's visible from inside)
  const skyGeo = new T.SphereGeometry(500, 32, 32);
  const skyMat = new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      mood: { value: 0 }, // 0: Day, 1: Sunset, 2: Night
    },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform float time, mood;
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 dayCol = mix(vec3(0.62, 0.84, 0.98), vec3(0.20, 0.56, 0.92), smoothstep(0.42, 0.95, h));
        vec3 sunsetCol = mix(vec3(1.0, 0.55, 0.30), vec3(0.28, 0.22, 0.52), smoothstep(0.40, 0.92, h));
        vec3 nightCol = mix(vec3(0.05, 0.07, 0.18), vec3(0.02, 0.03, 0.10), smoothstep(0.40, 0.95, h));

        vec3 col = dayCol;
        if (mood > 0.5 && mood <= 1.5) col = sunsetCol;
        else if (mood > 1.5) col = nightCol;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new T.Mesh(skyGeo, skyMat);
  scene.add(sky);

  // Sun / Moon disc
  const sunGeo = new T.CircleGeometry(10, 24);
  const sunMat = new T.MeshBasicMaterial({ color: 0xffd27a, fog: false });
  const sun = new T.Mesh(sunGeo, sunMat);
  sun.position.set(-140, 90, -120);
  sun.lookAt(0, 0, 0);
  scene.add(sun);

  // Stars (visible at night)
  const starsGeo = new T.BufferGeometry();
  const pos = new Float32Array(800 * 3);
  for (let i = 0; i < 800; i++) {
    pos[i * 3] = rnd(-220, 220);
    pos[i * 3 + 1] = rnd(25, 140);
    pos[i * 3 + 2] = rnd(-220, 220);
  }
  starsGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
  const starsMat = new T.PointsMaterial({
    color: 0xffffff,
    size: 0.7,
    transparent: true,
    opacity: 0.0,
    fog: false,
    depthWrite: false,
  });
  const stars = new T.Points(starsGeo, starsMat);
  scene.add(stars);

  // Fog
  scene.fog = new T.Fog(0x88aadd, 80, 280);

  return {
    sky,
    sun,
    stars,
    update(time: number, mood: number) {
      skyMat.uniforms.time.value = time;
      skyMat.uniforms.mood.value = mood;
      starsMat.opacity = mood >= 2 ? 0.85 : mood >= 1 ? 0.25 : 0.0;
      sunMat.color.setHex(mood >= 2 ? 0xdceeff : mood >= 1 ? 0xff8a3d : 0xffdf88);
    },
  };
}
