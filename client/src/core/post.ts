import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from './settings.ts';

/** Only what is brighter than this glows: fire, sparks, lightning, ice, the wall. Not the sky or the grass. */
const THRESHOLD = 1.2;
const BASE_STRENGTH = 0.32;

/** How each quality smooths the edges, and how small the glow is computed (it is soft by nature). */
const LEVELS = { medium: { samples: 2, glow: 1 / 4 }, high: { samples: 4, glow: 1 / 2 } } as const;

/**
 * Bloom over the whole picture: every additive particle and every emissive surface of the ultis glows.
 * `punch()` makes it flare for a moment, when an ulti goes off. Off in low quality, for small laptops.
 */
export class PostFx {
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private quality: Quality = 'low';
  /** Accessibility: the flares are much softer. */
  reduceFlashes = false;
  private flare = 0;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(quality: Quality): void {
    if (quality !== this.quality || (quality !== 'low' && !this.composer)) {
      this.quality = quality;
      this.composer?.dispose();
      this.bloom?.dispose();
      this.composer = null;
      this.bloom = null;
      if (quality !== 'low') this.build(LEVELS[quality].samples);
    }
    this.resize();
  }

  private build(samples: number): void {
    // Smooth edges: without this, the effects lose the antialiasing of the screen.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), BASE_STRENGTH, 0.5, THRESHOLD);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  /** Follows the size of the window and the resolution of the renderer. */
  resize(): void {
    if (!this.composer || !this.bloom || this.quality === 'low') return;
    const ratio = this.renderer.getPixelRatio();
    const { glow } = LEVELS[this.quality];
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloom.setSize(window.innerWidth * ratio * glow, window.innerHeight * ratio * glow);
  }

  /** A flash of glow (0..1), fading over half a second. */
  punch(amount: number): void {
    this.flare = Math.max(this.flare, this.reduceFlashes ? amount * 0.25 : amount);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, dt: number): void {
    if (!this.composer || !this.bloom) {
      this.renderer.render(scene, camera);
      return;
    }
    this.flare = Math.max(0, this.flare - dt * 2);
    this.bloom.strength = BASE_STRENGTH + this.flare * 0.5;
    this.bloom.threshold = THRESHOLD - this.flare * 0.08;
    this.composer.render(dt);
  }
}
