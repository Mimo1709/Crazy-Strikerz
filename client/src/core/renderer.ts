import * as THREE from 'three';
import type { Theme } from '../render/stadium/themes.ts';
import { skyLight } from '../render/stadium/sky.ts';
import type { Quality } from './settings.ts';

/** Half the width of the square of pitch that gets shadows, in metres. */
const SHADOW_AREA = 27;

/** The Three.js renderer, the scene and its lights (their colours come with the stadium, see `applyTheme`). */
export const createRenderer = (canvas: HTMLCanvasElement) => {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    // The edges are smoothed in the effects (see post.ts); on its own, the picture of the low quality needs it.
    antialias: true,
    // Laptops have two graphics chips: ask for the strong one.
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Keeps the colours bright and clean in the strongest lights, instead of burning them to white.
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#d3ecff', 90, 260);
  const hemisphere = new THREE.HemisphereLight('#dff4ff', '#4f8a3c', 1);
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight('#fff3d6', 2.4);
  sun.position.set(18, 35, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // Around what the camera looks at (see `followShadow`): sharper and cheaper than the whole pitch.
  const area = SHADOW_AREA;
  Object.assign(sun.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  return { renderer, scene, sun, hemisphere };
};

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemisphere: THREE.HemisphereLight;
}

const sunDirection = new THREE.Vector3(0.5, 0.8, 0.3);
const shadowRight = new THREE.Vector3();
const shadowUp = new THREE.Vector3();
const shadowAt = new THREE.Vector3();

/**
 * The sun's shadows stay around `focus`. It moves by whole pixels of the shadow map, otherwise the edges of the
 * shadows would crawl.
 */
export const followShadow = (sun: THREE.DirectionalLight, focus: { x: number; z: number }): void => {
  const pixel = (SHADOW_AREA * 2) / sun.shadow.mapSize.x;
  shadowRight.set(0, 1, 0).cross(sunDirection).normalize();
  shadowUp.copy(sunDirection).cross(shadowRight);
  shadowAt.set(focus.x, 0, focus.z);
  const right = Math.round(shadowAt.dot(shadowRight) / pixel) * pixel - shadowAt.dot(shadowRight);
  const up = Math.round(shadowAt.dot(shadowUp) / pixel) * pixel - shadowAt.dot(shadowUp);
  shadowAt.addScaledVector(shadowRight, right).addScaledVector(shadowUp, up);
  sun.target.position.copy(shadowAt);
  sun.position.copy(shadowAt).addScaledVector(sunDirection, 60);
};

let environment: THREE.WebGLRenderTarget | null = null;

/** The light and the mood of a stadium: sun, sky light, reflections, haze. */
export const applyTheme = ({ renderer, scene, sun, hemisphere }: Stage, theme: Theme): void => {
  sun.color.set(theme.sun.color);
  sun.intensity = theme.sun.intensity;
  sun.position.set(...theme.sun.position);
  hemisphere.color.set(theme.hemisphere.sky);
  hemisphere.groundColor.set(theme.hemisphere.ground);
  hemisphere.intensity = theme.hemisphere.intensity * 1.75;
  const fog = scene.fog as THREE.Fog;
  fog.color.set(theme.fog.color);
  fog.near = theme.fog.near;
  fog.far = theme.fog.far;
  renderer.toneMappingExposure = theme.exposure;
  sunDirection.set(...theme.sun.position).normalize();
  environment?.dispose();
  environment = skyLight(renderer, theme);
  scene.environment = environment.texture;
  // The scenery only gets the hemisphere (cheap); the characters and the ball also reflect the sky.
  scene.environmentIntensity = theme.ambient * 0.5;
};

/** Low: no shadows and fewer pixels, for small laptops. High: sharp shadows on high-density screens. */
export const applyQuality = (
  renderer: THREE.WebGLRenderer,
  sun: THREE.DirectionalLight,
  quality: Quality,
  /** 0..1, lowered by itself when the computer cannot follow (see `ResolutionGovernor`). */
  scale = 1,
): void => {
  const ratio = {
    low: 0.75,
    medium: 1,
    high: Math.min(window.devicePixelRatio, 1.5),
  };
  renderer.setPixelRatio(ratio[quality] * scale);
  sun.castShadow = quality !== 'low';
  const size = quality === 'high' ? 2048 : 1024;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
};

/** Keeps the drawing size in sync with the window. */
export const fitToWindow = (renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void => {
  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();
};
