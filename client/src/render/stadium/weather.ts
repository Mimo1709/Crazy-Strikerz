import * as THREE from 'three';
import type { Theme } from './themes.ts';

/** The air around the camera, in metres: what falls out on one side comes back on the other. */
const BOX = new THREE.Vector3(64, 24, 64);

const SETTINGS = {
  petals: {
    colors: ['#ffc2dd', '#fff2f7', '#d8f7a8'],
    size: 0.17,
    wind: [1.6, -0.7, 0.8],
    sway: 0.9,
    alpha: 0.85,
  },
  sand: { colors: ['#fff1cc', '#f3d08c'], size: 0.075, wind: [8.5, -0.35, 1.8], sway: 0.35, alpha: 0.5 },
  rain: { colors: ['#bcd4ff'], size: 0, wind: [1.6, -24, 0.6], sway: 0, alpha: 0.32 },
  snow: { colors: ['#ffffff', '#eaf4ff'], size: 0.13, wind: [1.5, -1.9, 0.7], sway: 0.8, alpha: 0.95 },
} as const;

/**
 * The weather of a stadium: petals in the breeze, sand blown by the sea wind, rain on the roofs, snow in the
 * mountains. Only for the eyes: it never changes the game. It all moves in the graphics card.
 */
export class Weather {
  readonly object: THREE.Points | THREE.LineSegments;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor({ weather }: Theme, quantity: number) {
    const settings = SETTINGS[weather.kind];
    const count = Math.round(weather.amount * quantity);
    const rain = weather.kind === 'rain';
    const ends = rain ? 2 : 1;
    const position = new Float32Array(count * ends * 3);
    const color = new Float32Array(count * ends * 3);
    const seed = new Float32Array(count * ends * 2);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const at = [Math.random() * BOX.x, Math.random() * BOX.y, Math.random() * BOX.z];
      c.set(settings.colors[Math.floor(Math.random() * settings.colors.length)]!);
      const s = Math.random();
      for (let e = 0; e < ends; e++) {
        const k = i * ends + e;
        position.set(at, k * 3);
        color.set([c.r, c.g, c.b], k * 3);
        seed.set([s, e], k * 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 2));
    this.uniforms = {
      time: { value: 0 },
      box: { value: BOX },
      wind: { value: new THREE.Vector3(...settings.wind) },
      sway: { value: settings.sway },
      size: { value: settings.size },
      alpha: { value: settings.alpha },
      pixels: { value: 700 },
      eye: { value: new THREE.Vector3() },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 color; attribute vec2 seed;
        uniform float time; uniform vec3 box; uniform vec3 wind; uniform float sway; uniform float size;
        uniform float pixels; uniform vec3 eye;
        varying vec3 vColor; varying float vFade; varying float vSpin;
        void main() {
          float pace = 0.7 + seed.x * 0.6;
          vec3 p = position + wind * pace * time;
          p += vec3(sin(time * 1.3 + seed.x * 40.0), 0.0, cos(time * 1.1 + seed.x * 60.0)) * sway;
          vec3 corner = eye - vec3(box.x * 0.5, 0.0, box.z * 0.5);
          p.xz = corner.xz + mod(p.xz - corner.xz, box.xz);
          p.y = mod(p.y, box.y);
          // A drop is a short line along its fall.
          p += normalize(wind) * seed.y * 0.55;
          vec4 view = viewMatrix * vec4(p, 1.0);
          vColor = color;
          // Nothing right in front of the eyes, nothing popping far away.
          vFade = smoothstep(1.5, 5.0, -view.z) * (1.0 - smoothstep(22.0, 32.0, -view.z));
          vSpin = time * (1.0 + seed.x * 2.0) + seed.x * 20.0;
          gl_PointSize = size * (0.6 + seed.x * 0.8) * pixels / max(1.0, -view.z);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform float alpha; varying vec3 vColor; varying float vFade; varying float vSpin;
        void main() {
          float a = alpha * vFade;
          ${
            rain
              ? ''
              : weather.kind === 'petals'
                ? `vec2 q = gl_PointCoord - 0.5; float c = cos(vSpin), s = sin(vSpin); q = mat2(c, -s, s, c) * q;
                   q.x /= 0.35 + 0.65 * abs(sin(vSpin * 1.7)); a *= 1.0 - smoothstep(0.1, 0.2, q.x * q.x * 2.0 + q.y * q.y);`
                : 'a *= 1.0 - smoothstep(0.25, 0.5, length(gl_PointCoord - 0.5));'
          }
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.object = rain ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 5;
  }

  update(time: number, camera: THREE.Camera, height: number): void {
    this.uniforms.time!.value = time;
    (this.uniforms.eye!.value as THREE.Vector3).copy(camera.position);
    this.uniforms.pixels!.value = height;
  }
}
