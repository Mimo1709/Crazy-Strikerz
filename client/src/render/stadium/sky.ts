import * as THREE from 'three';
import type { Theme } from './themes.ts';

/** A painted sky: three colours from the horizon up, a sun (or a moon) with its halo, and stars at night. */
export const createSky = (theme: Theme): THREE.Mesh => {
  const color = (c: string) => new THREE.Color(c);
  const [x, y, z] = theme.sun.position;
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: color(theme.sky.top) },
      middle: { value: color(theme.sky.middle) },
      horizon: { value: color(theme.sky.horizon) },
      sunColor: { value: color(theme.sky.sun) },
      sunDirection: { value: new THREE.Vector3(x, y * 0.55, z).normalize() },
      stars: { value: theme.sky.stars },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
      }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 middle; uniform vec3 horizon; uniform vec3 sunColor;
      uniform vec3 sunDirection; uniform float stars;
      varying vec3 vDirection;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main() {
        vec3 d = normalize(vDirection);
        float h = max(d.y, 0.0);
        vec3 c = mix(horizon, middle, smoothstep(0.0, 0.22, h));
        c = mix(c, top, smoothstep(0.18, 0.75, h));
        float s = max(dot(d, sunDirection), 0.0);
        c += sunColor * (pow(s, 6.0) * 0.12 + pow(s, 60.0) * 0.25) * (1.0 - stars * 0.5);
        c = mix(c, sunColor * 1.15, smoothstep(0.9975, 0.9985, s));
        if (stars > 0.0) {
          vec3 cell = floor(d * 130.0);
          float star = step(0.9955, hash(cell)) * (1.0 - smoothstep(0.1, 0.34, length(fract(d * 130.0) - 0.5))) * smoothstep(0.08, 0.3, h);
          c += vec3(0.9, 0.95, 1.0) * star * (0.3 + 0.7 * hash(cell + 3.0));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), material);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
};

/** The light of the whole sky, for the reflections and the soft shading of everything. */
export const skyLight = (renderer: THREE.WebGLRenderer, theme: Theme): THREE.WebGLRenderTarget => {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  const sky = createSky(theme);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(290, 24),
    new THREE.MeshBasicMaterial({ color: theme.hemisphere.ground }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -6;
  scene.add(sky, ground);
  const target = pmrem.fromScene(scene, 0.02, 0.1, 400);
  pmrem.dispose();
  for (const mesh of [sky, ground]) {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  return target;
};
