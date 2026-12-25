import * as THREE from 'three';
import {
  FIESTA,
  type GameEvent,
  type GameState,
  type Hazard,
  type ItemBox,
  type ItemKind,
  type PlayerId,
  type Vec3,
} from '@crazy-strikerz/shared';
import { Bolts } from './fx-pieces.ts';
import { model } from './models.ts';
import { Particles } from './particles.ts';

/** The colour of each item, shared by its effects, its icon and its card. */
export const ITEM_COLORS: Record<ItemKind, string> = {
  turbo: '#ff8c32',
  magnet: '#ff3b4e',
  bolt: '#ffe14a',
  ice: '#7fe3ff',
  banana: '#ffe066',
};

/** The model of each item, in props.glb. */
export const ITEM_MODELS: Record<ItemKind, string> = {
  turbo: 'ItemTurbo',
  magnet: 'ItemMagnet',
  bolt: 'ItemBolt',
  ice: 'ItemIce',
  banana: 'ItemBanana',
};

const questionMark = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = "900 112px 'Epi Rounded', 'Arial Black', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#3a2a7d';
  ctx.strokeText('?', 64, 70);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('?', 64, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

interface BoxView {
  root: THREE.Group;
  cube: THREE.Group;
  glow: THREE.Mesh;
  /** 0 (taken) to 1 (there). */
  shown: number;
}

interface HazardView {
  root: THREE.Group;
  kind: Hazard['kind'];
  age: number;
  spin: number;
}

/**
 * What the Fiesta mode adds to the picture: the boxes, the traps on the ground, the item each player holds over
 * their head, and one effect of its own per item.
 */
export class FiestaFx {
  readonly group = new THREE.Group();
  private readonly particles = new Particles();
  private readonly bolts = new Bolts(this.group);
  private boxes: BoxView[] = [];
  private readonly hazards = new Map<string, HazardView>();
  private readonly held = new Map<PlayerId, { root: THREE.Group; item: ItemKind; age: number }>();
  private readonly rings = new Map<PlayerId, THREE.Mesh>();
  private mark: THREE.Texture | null = null;
  private emitIn = 0;

  constructor() {
    this.group.add(this.particles.group);
  }

  clear(): void {
    for (const box of this.boxes) this.group.remove(box.root);
    this.boxes = [];
    for (const { root } of [...this.hazards.values(), ...this.held.values()]) this.group.remove(root);
    this.hazards.clear();
    this.held.clear();
    for (const ring of this.rings.values()) this.group.remove(ring);
    this.rings.clear();
  }

  onEvent(event: GameEvent, state: GameState, drawnAt: ReadonlyMap<PlayerId, Vec3>): void {
    if (event.type === 'item-pickup') {
      const at = drawnAt.get(event.playerId);
      if (!at) return;
      const above = { x: at.x, y: 1.2, z: at.z };
      for (const color of ['#ff5c8a', '#ffd23f', '#38e1ff', '#7df0c5'])
        this.particles.burst(above, 7, 5, {
          texture: 'spark',
          color,
          size: 0.32,
          endSize: 0.05,
          life: 0.6,
          gravity: 6,
        });
    } else if (event.type === 'item-use') {
      const at = drawnAt.get(event.playerId);
      if (!at) return;
      const color = ITEM_COLORS[event.item];
      const chest = { x: at.x, y: 1, z: at.z };
      this.particles.shockwave(at, color, event.item === 'ice' ? 5 : 3.4, 0.5);
      this.particles.burst(chest, 16, 5, { texture: 'spark', color, size: 0.35, endSize: 0.05, life: 0.55 });
      if (event.item === 'bolt' && event.targetId) {
        const target =
          drawnAt.get(event.targetId) ?? state.players.find((p) => p.id === event.targetId)?.position;
        if (target) this.strike(target);
      }
      if (event.item === 'ice') {
        const patch = state.hazards[state.hazards.length - 1];
        if (patch?.kind === 'ice')
          this.particles.burst({ x: patch.position.x, y: 0.3, z: patch.position.z }, 46, 9, {
            texture: 'shard',
            color: '#e8fbff',
            endColor: '#7fe3ff',
            size: 0.4,
            endSize: 0.05,
            life: 0.9,
            gravity: 9,
          });
      }
    } else if (event.type === 'item-hit') {
      const at = drawnAt.get(event.playerId);
      if (at)
        this.particles.burst({ x: at.x, y: 0.4, z: at.z }, 14, 4, {
          texture: 'spark',
          color: '#ffe066',
          size: 0.3,
          endSize: 0.05,
          life: 0.5,
          gravity: 8,
        });
    }
  }

  /** Lightning from the sky, on somebody's head. */
  private strike(at: Vec3): void {
    this.bolts.fromSky(at, '#ffe14a');
    this.particles.shockwave(at, '#fff2a0', 5, 0.45);
    this.particles.burst({ x: at.x, y: 0.8, z: at.z }, 34, 9, {
      texture: 'spark',
      color: '#fff6b0',
      endColor: '#ffb300',
      size: 0.42,
      endSize: 0.04,
      life: 0.6,
      gravity: 7,
    });
    this.particles.burst({ x: at.x, y: 0.5, z: at.z }, 9, 2, {
      texture: 'smoke',
      color: '#6d6a80',
      size: 0.7,
      endSize: 1.7,
      life: 1,
      gravity: -1.2,
      opacity: 0.6,
    });
  }

  update(state: GameState, drawnAt: ReadonlyMap<PlayerId, Vec3>, time: number, dt: number): void {
    this.group.visible = state.fiesta;
    if (!state.fiesta) {
      if (this.boxes.length) this.clear();
      return;
    }
    this.drawBoxes(state.boxes, time, dt);
    this.drawHazards(state.hazards, dt);
    this.drawHeld(state, drawnAt, time, dt);
    this.drawEffects(state, drawnAt, time, dt);
    this.particles.update(dt);
    this.bolts.update(dt);
  }

  private drawBoxes(boxes: readonly ItemBox[], time: number, dt: number): void {
    if (this.boxes.length !== boxes.length) {
      for (const box of this.boxes) this.group.remove(box.root);
      this.boxes = boxes.map((box) => this.buildBox(box.position));
    }
    boxes.forEach((box, i) => {
      const view = this.boxes[i]!;
      const there = box.respawn <= 0;
      view.shown += ((there ? 1 : 0) - view.shown) * Math.min(1, dt * (there ? 7 : 18));
      // A little overshoot when it comes back.
      const pop = view.shown * (1 + Math.sin(Math.min(1, view.shown) * Math.PI) * 0.25);
      view.cube.visible = view.shown > 0.03;
      view.cube.scale.setScalar(Math.max(0.01, pop));
      view.cube.position.y = 1.05 + Math.sin(time * 2.2 + i) * 0.13;
      view.cube.rotation.set(
        Math.sin(time * 0.9 + i) * 0.22,
        time * 1.1 + i,
        Math.cos(time * 0.8 + i) * 0.22,
      );
      const hue = (time * 0.12 + i * 0.17) % 1;
      const shell = (view.cube.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
      shell.color.setHSL(hue, 0.95, 0.5);
      shell.emissive.setHSL(hue, 1, 0.45);
      const glow = view.glow.material as THREE.MeshBasicMaterial;
      glow.color.setHSL(hue, 0.9, 0.65);
      glow.opacity = there ? 0.5 + Math.sin(time * 4 + i) * 0.14 : 0.12;
    });
  }

  private buildBox(at: Vec3): BoxView {
    const root = new THREE.Group();
    root.position.set(at.x, 0, at.z);
    const cube = new THREE.Group();
    const size = 1.15;
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(size, size, size),
      new THREE.MeshStandardMaterial({
        transparent: true,
        opacity: 0.72,
        roughness: 0.16,
        emissiveIntensity: 0.3,
        depthWrite: false,
      }),
    );
    cube.add(shell);
    // Rounded white edges.
    const edge = new THREE.MeshStandardMaterial({
      color: '#fff4d6',
      emissive: '#ffd23f',
      emissiveIntensity: 0.12,
      roughness: 0.35,
    });
    const bar = new THREE.CapsuleGeometry(0.055, size, 4, 8);
    for (const axis of [0, 1, 2])
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const mesh = new THREE.Mesh(bar, edge);
          const p = [(a * size) / 2, (b * size) / 2];
          if (axis === 0) mesh.position.set(p[0]!, 0, p[1]!);
          else if (axis === 1) {
            mesh.rotation.z = Math.PI / 2;
            mesh.position.set(0, p[0]!, p[1]!);
          } else {
            mesh.rotation.x = Math.PI / 2;
            mesh.position.set(p[0]!, p[1]!, 0);
          }
          mesh.castShadow = true;
          cube.add(mesh);
        }
    this.mark ??= questionMark();
    const mark = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.mark, transparent: true, depthWrite: false }),
    );
    mark.scale.setScalar(0.95);
    mark.renderOrder = 6;
    cube.add(mark);
    const glow = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1.12, 40),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.04;
    root.add(cube, glow);
    this.group.add(root);
    return { root, cube, glow, shown: 0 };
  }

  private drawHazards(hazards: readonly Hazard[], dt: number): void {
    const present = new Set<string>();
    for (const hazard of hazards) {
      const key = `${hazard.kind}|${hazard.by}|${hazard.position.x.toFixed(2)}|${hazard.position.z.toFixed(2)}`;
      present.add(key);
      let view = this.hazards.get(key);
      if (!view) {
        const root = hazard.kind === 'ice' ? this.buildIce() : model(ITEM_MODELS.banana);
        root.position.set(hazard.position.x, 0, hazard.position.z);
        view = { root, kind: hazard.kind, age: 0, spin: Math.random() * 6 };
        this.hazards.set(key, view);
        this.group.add(root);
      }
      view.age += dt;
      if (hazard.kind === 'ice') {
        // Spreads fast, melts at the end.
        const spread = 1 - Math.exp(-view.age * 9);
        const melt = Math.min(1, hazard.timeLeft / 0.8);
        view.root.scale.set(spread * (0.6 + 0.4 * melt), 1, spread * (0.6 + 0.4 * melt));
        for (const mesh of view.root.children as THREE.Mesh[]) {
          const material = mesh.material as THREE.MeshStandardMaterial;
          material.opacity = (material.userData.opacity as number) * melt;
        }
      } else {
        // Tossed, it lands with a bounce.
        const t = Math.min(1, view.age / 0.4);
        view.root.position.y = 0.12 + Math.abs(Math.cos(t * Math.PI * 1.5)) * (1 - t) * 0.9;
        view.root.rotation.y = view.spin + (1 - t) * 7;
        view.root.scale.setScalar(1.25);
      }
    }
    for (const [key, view] of this.hazards) {
      if (present.has(key)) continue;
      this.group.remove(view.root);
      if (view.kind === 'ice')
        for (const mesh of view.root.children as THREE.Mesh[]) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      this.hazards.delete(key);
    }
  }

  /** An ice rink: a glossy puddle with an uneven edge, white scratches and a rim of frost. */
  private buildIce(): THREE.Group {
    const group = new THREE.Group();
    const blob = (radius: number, y: number, material: THREE.MeshStandardMaterial, seed: number) => {
      const shape = new THREE.Shape();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r = radius * (1 + Math.sin(a * 5 + seed) * 0.035 + Math.sin(a * 9 + seed * 2) * 0.025);
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      mesh.receiveShadow = true;
      material.userData.opacity = material.opacity;
      group.add(mesh);
    };
    const { radius } = FIESTA.ice;
    blob(
      radius * 1.06,
      0.018,
      new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, roughness: 0.9 }),
      1,
    );
    blob(
      radius * 0.98,
      0.028,
      new THREE.MeshStandardMaterial({
        color: '#9fe9ff',
        transparent: true,
        opacity: 0.88,
        roughness: 0.05,
        metalness: 0.15,
        envMapIntensity: 1.6,
      }),
      1,
    );
    const scratch = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 });
    scratch.userData.opacity = 0.7;
    for (let i = 0; i < 11; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius * 0.75;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8 + Math.random() * 2, 0.045), scratch.clone());
      mesh.material.userData.opacity = 0.7;
      mesh.rotation.set(-Math.PI / 2, 0, 0.6 + Math.random() * 0.5);
      mesh.position.set(Math.cos(a) * r, 0.036, Math.sin(a) * r);
      group.add(mesh);
    }
    return group;
  }

  /** The item in hand, floating over the head: everybody sees what is coming. */
  private drawHeld(state: GameState, drawnAt: ReadonlyMap<PlayerId, Vec3>, time: number, dt: number): void {
    const present = new Set<PlayerId>();
    for (const player of state.players) {
      if (!player.item) continue;
      present.add(player.id);
      let view = this.held.get(player.id);
      if (!view || view.item !== player.item) {
        if (view) this.group.remove(view.root);
        view = { root: model(ITEM_MODELS[player.item]), item: player.item, age: 0 };
        this.held.set(player.id, view);
        this.group.add(view.root);
      }
      view.age += dt;
      const at = drawnAt.get(player.id) ?? player.position;
      const pop = Math.min(1, view.age * 6);
      view.root.position.set(at.x, at.y + 2.75 + Math.sin(time * 3) * 0.07, at.z);
      view.root.rotation.y = time * 2.4;
      view.root.scale.setScalar(0.62 * pop * (1 + Math.sin(pop * Math.PI) * 0.4));
    }
    for (const [id, view] of this.held) {
      if (present.has(id)) continue;
      this.group.remove(view.root);
      this.held.delete(id);
    }
  }

  /** Flames behind a turbo, waves toward a magnet. */
  private drawEffects(
    state: GameState,
    drawnAt: ReadonlyMap<PlayerId, Vec3>,
    time: number,
    dt: number,
  ): void {
    this.emitIn -= dt;
    const emit = this.emitIn <= 0;
    if (emit) this.emitIn = 0.035;
    for (const player of state.players) {
      const at = drawnAt.get(player.id) ?? player.position;
      if (player.effects.turbo > 0 && emit) {
        const speed = Math.hypot(player.velocity.x, player.velocity.z) || 1;
        const back = { x: -player.velocity.x / speed, z: -player.velocity.z / speed };
        for (let i = 0; i < 2; i++)
          this.particles.emit(
            {
              x: at.x + back.x * 0.35 + (Math.random() - 0.5) * 0.3,
              y: at.y + 0.22,
              z: at.z + back.z * 0.35 + (Math.random() - 0.5) * 0.3,
            },
            {
              texture: 'flame',
              color: '#ffe08a',
              endColor: '#ff4a1a',
              size: 0.55,
              endSize: 0.12,
              life: 0.34,
              velocity: { x: back.x * 5, y: 0.6, z: back.z * 5 },
            },
          );
        this.particles.emit(
          { x: at.x, y: 0.2, z: at.z },
          {
            texture: 'smoke',
            color: '#8c8798',
            size: 0.35,
            endSize: 0.9,
            life: 0.5,
            opacity: 0.3,
            gravity: -1,
          },
        );
      }
      let ring = this.rings.get(player.id);
      if (player.effects.magnet > 0) {
        if (!ring) {
          ring = new THREE.Mesh(
            new THREE.RingGeometry(0.9, 1, 56),
            new THREE.MeshBasicMaterial({
              color: '#ff4d5e',
              transparent: true,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            }),
          );
          ring.rotation.x = -Math.PI / 2;
          this.rings.set(player.id, ring);
          this.group.add(ring);
        }
        // Waves closing in on the player.
        const t = 1 - ((time * 1.5) % 1);
        ring.position.set(at.x, 0.07, at.z);
        ring.scale.setScalar(0.6 + t * 5.5);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        const ball = state.ball.position;
        if (emit && Math.hypot(ball.x - at.x, ball.z - at.z) < FIESTA.magnet.range) {
          const k = Math.random();
          this.particles.emit(
            {
              x: ball.x + (at.x - ball.x) * k,
              y: 0.4 + Math.sin(k * Math.PI) * 0.5,
              z: ball.z + (at.z - ball.z) * k,
            },
            {
              texture: 'spark',
              color: k > 0.5 ? '#ff5c6c' : '#dfe9ff',
              size: 0.24,
              endSize: 0.05,
              life: 0.3,
            },
          );
        }
      } else if (ring) {
        this.group.remove(ring);
        this.rings.delete(player.id);
      }
    }
  }
}
