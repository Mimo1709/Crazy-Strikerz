import * as THREE from 'three';
import type { UltiKind, Vec3 } from '@crazy-strikerz/shared';

/**
 * The building blocks of the ultis' special effects, besides the particles: flashes of coloured light, lightning
 * bolts, marks on the grass, the circle of a warning, ice spikes and ice blocks, and the tail of a Frappe de feu.
 * Every texture is drawn on a canvas (no image file), and everything is pooled or disposed when it ends.
 */

const canvasTexture = (size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void) => {
  // No canvas in the tests: an empty texture keeps the effects working there.
  if (typeof document === 'undefined') return new THREE.Texture();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const additive = (map: THREE.Texture | null, color: string, opacity = 1) =>
  new THREE.MeshBasicMaterial({
    map,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

// ── Coloured flashes of light ────────────────────────────────────────────────

interface Flash {
  light: THREE.PointLight;
  age: number;
  life: number;
  intensity: number;
}

/** A few point lights reused for the flashes: an ulti going off lights up the pitch around it in its colour. */
export class Flashes {
  private readonly flashes: Flash[] = [];

  /** One light is enough: each one costs on every pixel of the screen, even switched off. */
  constructor(group: THREE.Group, count = 1) {
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight('#ffffff', 0, 18, 1.6);
      // Always "visible" at intensity 0: switching a light on or off would recompile every material (a hitch).
      group.add(light);
      this.flashes.push({ light, age: 1, life: 1, intensity: 0 });
    }
  }

  flash(at: Vec3, color: string, intensity = 60, life = 0.5, height = 2): void {
    // The oldest one is taken.
    const flash = this.flashes.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a));
    flash.light.position.set(at.x, at.y + height, at.z);
    flash.light.color.set(color);
    // Kept soft: a flash lights the scene up, it must never blind the player.
    Object.assign(flash, { age: 0, life, intensity: intensity * 0.45 });
  }

  update(dt: number): void {
    for (const flash of this.flashes) {
      if (flash.age >= flash.life) continue;
      flash.age += dt;
      const t = flash.age / flash.life;
      if (t >= 1) {
        flash.light.intensity = 0;
        continue;
      }
      // Flickers while it fades, like an explosion.
      flash.light.intensity = flash.intensity * (1 - t) ** 2 * (0.8 + Math.random() * 0.4);
    }
  }
}

// ── Lightning ────────────────────────────────────────────────────────────────

/** A jagged line from a to b: the middle points are pushed sideways, more in the middle than at the ends. */
const jagged = (a: THREE.Vector3, b: THREE.Vector3, segments: number, roughness: number) => {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const point = a.clone().lerp(b, t);
    if (i > 0 && i < segments) {
      const spread = roughness * Math.sin(t * Math.PI);
      point.x += (Math.random() - 0.5) * spread;
      point.y += (Math.random() - 0.5) * spread;
      point.z += (Math.random() - 0.5) * spread;
    }
    points.push(point);
  }
  return points;
};

/** Two crossed ribbons along the points, so the bolt is seen from every side. */
const ribbon = (points: THREE.Vector3[], width: number) => {
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (const [axis, offset] of [
    [new THREE.Vector3(1, 0, 0), 0],
    [new THREE.Vector3(0, 0, 1), 1],
  ] as const) {
    const base = offset * points.length * 2;
    points.forEach((p, i) => {
      // Thinner toward the end of the bolt.
      const w = (width * (1 - (i / points.length) * 0.6)) / 2;
      const side = axis.clone().multiplyScalar(w);
      positions.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
      uvs.push(0, i / (points.length - 1), 1, i / (points.length - 1));
      if (i > 0) {
        const k = base + (i - 1) * 2;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
};

interface Bolt {
  mesh: THREE.Mesh;
  glow: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  life: number;
  width: number;
  roughness: number;
  reshape: number;
}

/** A white-hot core fading to the colour of the ulti on the edges of the ribbon. */
const boltTexture = () =>
  canvasTexture(64, (ctx, s) => {
    const gradient = ctx.createLinearGradient(0, 0, s, 0);
    gradient.addColorStop(0, 'rgba(255,255,255,0)');
    gradient.addColorStop(0.4, 'rgba(255,255,255,0.9)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.6, 'rgba(255,255,255,0.9)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, s, s);
  });

/** Lightning bolts that crackle (they change shape several times) and then vanish. */
export class Bolts {
  private readonly bolts: Bolt[] = [];
  private texture: THREE.Texture | null = null;

  constructor(private readonly group: THREE.Group) {}

  strike(from: Vec3, to: Vec3, color: string, { width = 0.35, life = 0.3, roughness = 1.6 } = {}): void {
    this.texture ??= boltTexture();
    const bolt: Bolt = {
      mesh: new THREE.Mesh(new THREE.BufferGeometry(), additive(this.texture, '#ffffff')),
      glow: new THREE.Mesh(new THREE.BufferGeometry(), additive(this.texture, color, 0.6)),
      from: new THREE.Vector3(from.x, from.y, from.z),
      to: new THREE.Vector3(to.x, to.y, to.z),
      age: 0,
      life,
      width,
      roughness,
      reshape: 0,
    };
    this.reshape(bolt);
    this.group.add(bolt.mesh, bolt.glow);
    this.bolts.push(bolt);
  }

  /** From the sky straight down onto a point, with a few branches. */
  fromSky(at: Vec3, color: string): void {
    const top = { x: at.x + (Math.random() - 0.5) * 4, y: 28, z: at.z + (Math.random() - 0.5) * 4 };
    this.strike(top, { x: at.x, y: 0, z: at.z }, color, { width: 0.7, life: 0.35, roughness: 5 });
    for (let i = 0; i < 2; i++) {
      const y = 6 + Math.random() * 10;
      const start = { x: at.x + (top.x - at.x) * (y / 28), y, z: at.z + (top.z - at.z) * (y / 28) };
      const end = {
        x: start.x + (Math.random() - 0.5) * 8,
        y: y - 4 - Math.random() * 4,
        z: start.z + (Math.random() - 0.5) * 8,
      };
      this.strike(start, end, color, { width: 0.3, life: 0.25, roughness: 2 });
    }
  }

  update(dt: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i]!;
      bolt.age += dt;
      if (bolt.age >= bolt.life) {
        for (const mesh of [bolt.mesh, bolt.glow]) {
          this.group.remove(mesh);
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
        this.bolts.splice(i, 1);
        continue;
      }
      bolt.reshape -= dt;
      if (bolt.reshape <= 0) this.reshape(bolt);
      const t = bolt.age / bolt.life;
      (bolt.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * (Math.random() < 0.15 ? 0.3 : 1);
      (bolt.glow.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - t);
    }
  }

  private reshape(bolt: Bolt): void {
    const length = bolt.from.distanceTo(bolt.to);
    const points = jagged(bolt.from, bolt.to, Math.max(6, Math.round(length * 1.5)), bolt.roughness);
    bolt.mesh.geometry.dispose();
    bolt.glow.geometry.dispose();
    bolt.mesh.geometry = ribbon(points, bolt.width);
    bolt.glow.geometry = ribbon(points, bolt.width * 4);
    bolt.reshape = 0.05;
  }
}

// ── Marks on the grass ───────────────────────────────────────────────────────

export type DecalKind = 'scorch' | 'frost' | 'crack';

const decalTextures = (): Record<DecalKind, THREE.Texture> => ({
  // Burnt grass: dark in the middle, ragged edges.
  scorch: canvasTexture(128, (ctx, s) => {
    const c = s / 2;
    for (let i = 0; i < 14; i++) {
      const x = c + (Math.random() - 0.5) * s * 0.3;
      const y = c + (Math.random() - 0.5) * s * 0.3;
      const r = s * (0.18 + Math.random() * 0.2);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(20,12,8,0.55)');
      g.addColorStop(1, 'rgba(20,12,8,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
  }),
  // Frost spreading on the grass, with crystals.
  frost: canvasTexture(256, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(240,250,255,0.85)');
    g.addColorStop(0.7, 'rgba(200,235,255,0.55)');
    g.addColorStop(1, 'rgba(200,235,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 40; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r1 = Math.random() * c * 0.3;
      const r2 = r1 + c * (0.3 + Math.random() * 0.5);
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(angle) * r1, c + Math.sin(angle) * r1);
      ctx.lineTo(c + Math.cos(angle) * r2, c + Math.sin(angle) * r2);
      ctx.stroke();
    }
  }),
  // Cracks in the ground where a wall came out.
  crack: canvasTexture(128, (ctx, s) => {
    ctx.strokeStyle = 'rgba(40,30,20,0.8)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      let x = s / 2;
      let y = s / 2;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const angle = Math.random() * Math.PI * 2;
      for (let j = 0; j < 6; j++) {
        x += Math.cos(angle + (Math.random() - 0.5)) * 10;
        y += Math.sin(angle + (Math.random() - 0.5)) * 10;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }),
});

interface Decal {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  grow: number;
  size: number;
}

const MAX_DECALS = 60;

/** Flat marks on the grass that fade away: burnt grass under a Frappe de feu, frost under a Gel, cracks. */
export class Decals {
  private readonly decals: Decal[] = [];
  private textures: Record<DecalKind, THREE.Texture> | null = null;
  private readonly geometry = new THREE.PlaneGeometry(1, 1);

  constructor(private readonly group: THREE.Group) {}

  /** `grow`: seconds it takes to spread to its full size (0: at once). */
  add(at: Vec3, kind: DecalKind, size: number, life: number, grow = 0): void {
    this.textures ??= decalTextures();
    if (this.decals.length >= MAX_DECALS) this.remove(0);
    const material = new THREE.MeshBasicMaterial({
      map: this.textures[kind],
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    // Each new mark a hair higher, so overlapping ones do not flicker.
    mesh.position.set(at.x, 0.02 + (this.decals.length % 10) * 0.002, at.z);
    mesh.scale.setScalar(grow > 0 ? 0.01 : size);
    this.group.add(mesh);
    this.decals.push({ mesh, age: 0, life, grow, size });
  }

  update(dt: number): void {
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const decal = this.decals[i]!;
      decal.age += dt;
      if (decal.age >= decal.life) {
        this.remove(i);
        continue;
      }
      if (decal.grow > 0) {
        const g = Math.min(1, decal.age / decal.grow);
        decal.mesh.scale.setScalar(decal.size * (1 - (1 - g) ** 3));
      }
      // Fades during the last third of its life.
      const fade = Math.min(1, (decal.life - decal.age) / (decal.life / 3));
      (decal.mesh.material as THREE.MeshBasicMaterial).opacity = fade;
    }
  }

  private remove(i: number): void {
    const decal = this.decals[i]!;
    this.group.remove(decal.mesh);
    (decal.mesh.material as THREE.Material).dispose();
    this.decals.splice(i, 1);
  }
}

// ── The runic circle of a warning ────────────────────────────────────────────

/** The symbol in the middle of each ulti's circle, drawn white around (0, 0) in a box of `r` radius. */
const SIGILS: Record<UltiKind, (ctx: CanvasRenderingContext2D, r: number) => void> = {
  // A tongue of fire.
  'fire-shot': (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.bezierCurveTo(-r * 0.9, r * 0.6, -r * 0.7, -r * 0.2, -r * 0.1, -r);
    ctx.bezierCurveTo(-r * 0.05, -r * 0.4, r * 0.35, -r * 0.4, r * 0.3, -r * 0.75);
    ctx.bezierCurveTo(r * 0.9, -r * 0.1, r * 0.9, r * 0.6, 0, r);
    ctx.fill();
  },
  // A lightning bolt.
  'flash-dribble': (ctx, r) => {
    ctx.beginPath();
    for (const [x, y] of [
      [0.25, -1],
      [-0.45, 0.1],
      [0, 0.1],
      [-0.25, 1],
      [0.45, -0.15],
      [0, -0.15],
    ] as const)
      ctx.lineTo(x * r, y * r);
    ctx.closePath();
    ctx.fill();
  },
  // A block of bricks.
  wall: (ctx, r) => {
    const w = r * 0.62;
    const h = r * 0.38;
    for (let row = 0; row < 4; row++)
      for (let col = -2; col < 2; col++) {
        const x = col * w + (row % 2) * (w / 2) - w / 4;
        ctx.fillRect(x + 3, -r * 0.8 + row * h + 3, w - 6, h - 6);
      }
  },
  // A snowflake: six branches with little twigs.
  freeze: (ctx, r) => {
    ctx.lineWidth = r * 0.12;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i / 6) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      for (const at of [0.45, 0.72]) {
        ctx.moveTo(0, -r * at);
        ctx.lineTo(-r * 0.22, -r * (at + 0.18));
        ctx.moveTo(0, -r * at);
        ctx.lineTo(r * 0.22, -r * (at + 0.18));
      }
      ctx.stroke();
      ctx.restore();
    }
  },
};

/** The circle of an ulti's warning: two rings, its symbol in the middle and little runes all around (white). */
export const runeTexture = (kind: UltiKind) =>
  canvasTexture(256, (ctx, s) => {
    const c = s / 2;
    ctx.strokeStyle = 'white';
    ctx.fillStyle = 'white';
    ctx.lineWidth = 5;
    for (const r of [0.96, 0.78]) {
      ctx.beginPath();
      ctx.arc(c, c, c * r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(c, c);
    SIGILS[kind](ctx, c * 0.55);
    ctx.restore();
    // Runes: little glyphs between the two outer rings.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.save();
      ctx.translate(c + Math.cos(a) * c * 0.87, c + Math.sin(a) * c * 0.87);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillRect(-6, -5, 12, 3);
      ctx.fillRect(-1.5, -5, 3, 11);
      if (i % 2) ctx.fillRect(-6, 3, 12, 3);
      ctx.restore();
    }
  });

export const additiveMaterial = additive;

// ── Ice spikes of a Gel ──────────────────────────────────────────────────────

interface Spike {
  mesh: THREE.Mesh;
  height: number;
  delay: number;
}

/** A ring of ice spikes bursting out of the ground around the player, then sinking back when the Gel ends. */
export class IceSpikes {
  readonly group = new THREE.Group();
  private readonly spikes: Spike[] = [];
  private age = 0;
  private readonly material = new THREE.MeshStandardMaterial({
    color: '#bfefff',
    emissive: '#5fc6ff',
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.85,
    flatShading: true,
  });

  constructor(
    at: Vec3,
    private readonly life: number,
  ) {
    this.group.position.set(at.x, 0, at.z);
    const geometry = new THREE.ConeGeometry(0.35, 1, 5);
    geometry.translate(0, 0.5, 0);
    for (let ring = 0; ring < 2; ring++) {
      const count = ring === 0 ? 10 : 16;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + ring * 0.2;
        const radius = 2.2 + ring * 1.6 + Math.random() * 0.5;
        const mesh = new THREE.Mesh(geometry, this.material);
        mesh.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
        // Leaning outward, like a crystal that burst.
        mesh.rotation.set(Math.sin(angle) * 0.4, 0, -Math.cos(angle) * 0.4);
        mesh.scale.set(1, 0.001, 1);
        mesh.castShadow = true;
        this.group.add(mesh);
        this.spikes.push({
          mesh,
          height: (ring === 0 ? 1.6 : 1.1) + Math.random() * 0.9,
          delay: ring * 0.08 + Math.random() * 0.06,
        });
      }
    }
  }

  get done(): boolean {
    return this.age >= this.life;
  }

  update(dt: number): void {
    this.age += dt;
    const sink = Math.max(0, (this.age - (this.life - 0.6)) / 0.6);
    for (const spike of this.spikes) {
      const t = Math.max(0, Math.min(1, (this.age - spike.delay) / 0.18));
      // Shoots up with an overshoot, then settles.
      const rise =
        t < 1 ? 1.25 * Math.sin((t * Math.PI) / 2) : 1 + 0.25 * Math.exp(-(this.age - spike.delay) * 10);
      spike.mesh.scale.y = Math.max(0.001, spike.height * rise * (1 - sink));
    }
    this.material.emissiveIntensity = 1.4 + Math.sin(this.age * 6) * 0.3;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.spikes[0]?.mesh.geometry.dispose();
    this.material.dispose();
  }
}

// ── The flaming tail of a Frappe de feu ──────────────────────────────────────

const TRAIL_POINTS = 28;

/**
 * A continuous ribbon of fire behind the ball, following its exact path: a white-hot core inside a wide orange
 * flame, both thinning to nothing at the end of the tail. The tail shrinks away once the fire is out.
 */
export class FireTrail {
  private readonly points: THREE.Vector3[] = [];
  private readonly core: THREE.Mesh;
  private readonly flame: THREE.Mesh;

  constructor(group: THREE.Group) {
    const texture = boltTexture();
    this.core = new THREE.Mesh(new THREE.BufferGeometry(), additive(texture, '#fff2b0', 0.9));
    this.flame = new THREE.Mesh(new THREE.BufferGeometry(), additive(texture, '#ff5a14', 0.55));
    this.core.visible = this.flame.visible = false;
    group.add(this.flame, this.core);
  }

  update(ball: Vec3, burning: boolean, time: number): void {
    if (burning) {
      this.points.unshift(new THREE.Vector3(ball.x, ball.y, ball.z));
      if (this.points.length > TRAIL_POINTS) this.points.pop();
    } else this.points.splice(Math.max(0, this.points.length - 2));
    const visible = this.points.length > 2;
    this.core.visible = this.flame.visible = visible;
    if (!visible) return;
    // The flame licks: its points wave a little around the real path.
    const wavy = this.points.map((p, i) =>
      p.clone().add(new THREE.Vector3(0, Math.sin(time * 30 + i * 0.9) * 0.08 * i * 0.1, 0)),
    );
    this.core.geometry.dispose();
    this.flame.geometry.dispose();
    this.core.geometry = ribbon(wavy, 0.45);
    this.flame.geometry = ribbon(wavy, 1.5);
  }
}

// ── Feet caught in the ice of a Gel ──────────────────────────────────────────

/** A block of ice around the feet of a player slowed down by a blizzard, with a few icicles. */
export const iceBlock = (): THREE.Mesh => {
  const material = new THREE.MeshStandardMaterial({
    color: '#cfefff',
    emissive: '#4fb6ff',
    emissiveIntensity: 0.5,
    roughness: 0.1,
    transparent: true,
    opacity: 0.7,
    flatShading: true,
  });
  const block = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), material);
  block.scale.set(1.1, 0.55, 1.1);
  for (let i = 0; i < 5; i++) {
    const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 4), material);
    const a = (i / 5) * Math.PI * 2;
    icicle.position.set(Math.cos(a) * 0.45, 0.4, Math.sin(a) * 0.45);
    icicle.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    block.add(icicle);
  }
  return block;
};
