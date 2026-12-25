import * as THREE from 'three';
import type { Vec3 } from '@crazy-strikerz/shared';

/** The particle textures, drawn on canvases: no image file and no licence to track. */
export type ParticleTexture = 'glow' | 'flame' | 'spark' | 'smoke' | 'shard';

const radial = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  stops: [number, string][],
) => {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
};

const DRAWINGS: Record<ParticleTexture, (ctx: CanvasRenderingContext2D, size: number) => void> = {
  // A soft round light.
  glow: (ctx, s) =>
    radial(ctx, s / 2, s / 2, s / 2, [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(255,255,255,0.6)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
  // A tongue of fire: bright at the bottom, thinning upward.
  flame: (ctx, s) => {
    ctx.save();
    ctx.translate(s / 2, s * 0.62);
    ctx.scale(0.62, 1);
    radial(ctx, 0, 0, s * 0.42, [
      [0, 'rgba(255,255,255,1)'],
      [0.3, 'rgba(255,255,255,0.85)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    ctx.restore();
    radial(ctx, s / 2, s * 0.3, s * 0.2, [
      [0, 'rgba(255,255,255,0.7)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
  },
  // A four-pointed star.
  spark: (ctx, s) => {
    const c = s / 2;
    ctx.fillStyle = 'white';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? c : c * 0.16;
      const a = (i / 8) * Math.PI * 2;
      ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    ctx.fill();
    radial(ctx, c, c, c * 0.5, [
      [0, 'rgba(255,255,255,1)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
  },
  // A puffy cloud made of a few soft blobs.
  smoke: (ctx, s) => {
    for (const [x, y, r] of [
      [0.5, 0.5, 0.36],
      [0.35, 0.42, 0.24],
      [0.66, 0.4, 0.22],
      [0.45, 0.66, 0.24],
      [0.65, 0.63, 0.2],
    ] as const)
      radial(ctx, x * s, y * s, r * s, [
        [0, 'rgba(255,255,255,0.55)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
  },
  // A sharp diamond of ice.
  shard: (ctx, s) => {
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.moveTo(s / 2, 2);
    ctx.lineTo(s * 0.72, s / 2);
    ctx.lineTo(s / 2, s - 2);
    ctx.lineTo(s * 0.28, s / 2);
    ctx.closePath();
    ctx.fill();
  },
};

const NAMES = Object.keys(DRAWINGS) as ParticleTexture[];
const CELL = 64;

/** Every drawing side by side in one picture, so all the particles are drawn in one go. */
const drawAtlas = (): THREE.Texture => {
  // No canvas in the tests.
  if (typeof document === 'undefined') return new THREE.Texture();
  const canvas = document.createElement('canvas');
  canvas.width = CELL * NAMES.length;
  canvas.height = CELL;
  const ctx = canvas.getContext('2d')!;
  NAMES.forEach((name, i) => {
    ctx.save();
    ctx.translate(i * CELL, 0);
    ctx.beginPath();
    ctx.rect(0, 0, CELL, CELL);
    ctx.clip();
    DRAWINGS[name](ctx, CELL);
    ctx.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
};

export interface ParticleOptions {
  texture: ParticleTexture;
  /** Colour at birth and at death (blended over the life). */
  color: string;
  endColor?: string;
  /** Size in metres at birth and at death. */
  size: number;
  endSize?: number;
  /** Seconds. */
  life: number;
  velocity?: Vec3;
  /** m/s² pulling down (negative: rising, like fire). */
  gravity?: number;
  /** Fraction of speed lost per second. */
  drag?: number;
  spin?: number;
  opacity?: number;
  /** Solid (dust, grass, snow) instead of glowing. */
  solid?: boolean;
}

interface Particle {
  cell: number;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  endSize: number;
  gravity: number;
  drag: number;
  spin: number;
  angle: number;
  opacity: number;
  color: THREE.Color;
  endColor: THREE.Color;
}

interface Shockwave {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  radius: number;
}

const MAX_PARTICLES = 1600;

/** All the particles of one kind (glowing or solid), in a single draw. */
class Batch {
  readonly points: THREE.Points;
  readonly alive: Particle[] = [];
  private readonly position = new Float32Array(MAX_PARTICLES * 3);
  private readonly tint = new Float32Array(MAX_PARTICLES * 4);
  private readonly shape = new Float32Array(MAX_PARTICLES * 3);
  private readonly uniforms: { atlas: { value: THREE.Texture | null }; pixels: { value: number } };

  constructor(solid: boolean) {
    const geometry = new THREE.BufferGeometry();
    const dynamic = (array: Float32Array, size: number) => {
      const attribute = new THREE.BufferAttribute(array, size);
      attribute.setUsage(THREE.DynamicDrawUsage);
      return attribute;
    };
    geometry.setAttribute('position', dynamic(this.position, 3));
    geometry.setAttribute('tint', dynamic(this.tint, 4));
    geometry.setAttribute('shape', dynamic(this.shape, 3));
    geometry.setDrawRange(0, 0);
    this.uniforms = { atlas: { value: null }, pixels: { value: 700 } };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 tint; attribute vec3 shape; uniform float pixels;
        varying vec4 vTint; varying vec2 vTurn; varying float vCell;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vTint = tint;
          vTurn = vec2(cos(shape.y), sin(shape.y));
          vCell = shape.z;
          gl_PointSize = shape.x * projectionMatrix[1][1] * 0.5 * pixels / max(0.2, -view.z);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        uniform sampler2D atlas; varying vec4 vTint; varying vec2 vTurn; varying float vCell;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          p = vec2(p.x * vTurn.x - p.y * vTurn.y, p.x * vTurn.y + p.y * vTurn.x) + 0.5;
          if (p.x < 0.02 || p.y < 0.02 || p.x > 0.98 || p.y > 0.98) discard;
          vec4 drawing = texture2D(atlas, vec2((vCell + p.x) / ${NAMES.length.toFixed(1)}, 1.0 - p.y));
          gl_FragColor = vec4(vTint.rgb * drawing.rgb, drawing.a * vTint.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    // The size of a point is in pixels of the picture being drawn.
    this.points.onBeforeRender = (renderer) => {
      this.uniforms.pixels.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
    };
  }

  update(dt: number): void {
    let kept = 0;
    for (const p of this.alive) {
      p.age += dt;
      if (p.age >= p.life) continue;
      this.alive[kept] = p;
      const t = p.age / p.life;
      const keep = Math.max(0, 1 - p.drag * dt);
      p.vx *= keep;
      p.vy = p.vy * keep - p.gravity * dt;
      p.vz *= keep;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.angle += p.spin * dt;
      this.position[kept * 3] = p.x;
      this.position[kept * 3 + 1] = p.y;
      this.position[kept * 3 + 2] = p.z;
      this.tint[kept * 4] = p.color.r + (p.endColor.r - p.color.r) * t;
      this.tint[kept * 4 + 1] = p.color.g + (p.endColor.g - p.color.g) * t;
      this.tint[kept * 4 + 2] = p.color.b + (p.endColor.b - p.color.b) * t;
      // Quick fade in, slow fade out.
      this.tint[kept * 4 + 3] = p.opacity * Math.min(1, t * 8) * (1 - t);
      this.shape[kept * 3] = p.size + (p.endSize - p.size) * t;
      this.shape[kept * 3 + 1] = p.angle;
      this.shape[kept * 3 + 2] = p.cell;
      kept += 1;
    }
    this.alive.length = kept;
    this.points.visible = kept > 0;
    if (kept === 0) return;
    this.uniforms.atlas.value ??= sharedAtlas();
    this.points.geometry.setDrawRange(0, kept);
    for (const name of ['position', 'tint', 'shape']) {
      const attribute = this.points.geometry.getAttribute(name) as THREE.BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, kept * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}

let atlas: THREE.Texture | null = null;
const sharedAtlas = () => (atlas ??= drawAtlas());

/**
 * Glowing particles (fire, sparks, ice) and solid ones (dust, grass, snow), with the shockwaves on the grass.
 * Once full, the oldest particle makes room.
 */
export class Particles {
  readonly group = new THREE.Group();
  private readonly glowing = new Batch(false);
  private readonly solid = new Batch(true);
  private readonly waves: Shockwave[] = [];
  private readonly ringGeometry = new THREE.RingGeometry(0.85, 1, 48);

  constructor() {
    this.group.add(this.glowing.points, this.solid.points);
  }

  get count(): number {
    return this.glowing.alive.length + this.solid.alive.length;
  }

  emit(at: Vec3, options: ParticleOptions): void {
    const { alive } = options.solid ? this.solid : this.glowing;
    if (alive.length >= MAX_PARTICLES) alive.shift();
    const color = new THREE.Color(options.color);
    alive.push({
      cell: NAMES.indexOf(options.texture),
      age: 0,
      life: options.life,
      x: at.x,
      y: at.y,
      z: at.z,
      vx: options.velocity?.x ?? 0,
      vy: options.velocity?.y ?? 0,
      vz: options.velocity?.z ?? 0,
      size: options.size,
      endSize: options.endSize ?? options.size,
      gravity: options.gravity ?? 0,
      drag: options.drag ?? 0,
      spin: options.spin ?? 0,
      angle: 0,
      opacity: options.opacity ?? 1,
      color,
      endColor: options.endColor ? new THREE.Color(options.endColor) : color,
    });
  }

  /** `count` particles flying out in every direction from a point. */
  burst(at: Vec3, count: number, speed: number, options: Omit<ParticleOptions, 'velocity'>): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const up = Math.random() * 2 - 0.4;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.emit(at, {
        ...options,
        size: options.size * (0.6 + Math.random() * 0.8),
        velocity: { x: Math.cos(theta) * s, y: up * s * 0.6, z: Math.sin(theta) * s },
        spin: (Math.random() - 0.5) * 6,
      });
    }
  }

  /** A ring racing across the grass. */
  shockwave(at: Vec3, color: string, radius = 7, life = 0.6): void {
    const mesh = new THREE.Mesh(
      this.ringGeometry,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, 0.05, at.z);
    this.group.add(mesh);
    this.waves.push({ mesh, age: 0, life, radius });
  }

  update(dt: number): void {
    this.glowing.update(dt);
    this.solid.update(dt);

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i]!;
      wave.age += dt;
      const t = wave.age / wave.life;
      if (t >= 1) {
        this.group.remove(wave.mesh);
        (wave.mesh.material as THREE.Material).dispose();
        this.waves.splice(i, 1);
        continue;
      }
      wave.mesh.scale.setScalar(0.3 + wave.radius * Math.sqrt(t));
      (wave.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
    }
  }
}
