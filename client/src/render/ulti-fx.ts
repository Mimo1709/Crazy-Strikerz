import * as THREE from 'three';
import {
  chillFactor,
  gaugeFull,
  ULTI,
  type GameEvent,
  type GameState,
  type PlayerId,
  type UltiKind,
  type Vec3,
} from '@crazy-strikerz/shared';
import {
  additiveMaterial,
  Bolts,
  Decals,
  Flashes,
  FireTrail,
  iceBlock,
  IceSpikes,
  runeTexture,
} from './fx-pieces.ts';
import { BrickWalls } from './brick-wall.ts';
import { Particles } from './particles.ts';

/** The colour of each ulti, used for its warning and its effect. */
export const ULTI_COLORS: Record<UltiKind, string> = {
  'fire-shot': '#ff6a1a',
  'flash-dribble': '#ffe14d',
  wall: '#e2734a',
  freeze: '#b8f1ff',
};

/** Particles per second of each continuous effect (an emitter adds them frame by frame). */
const RATE = {
  afterimage: 45,
  charge: 90,
  fireTrail: 160,
  smokeTrail: 40,
  lightning: 70,
  snowfall: 140,
  chill: 8,
  ready: 14,
  snow: 6,
  embers: 30,
};

/** What rises around a player whose ulti is ready: its element. */
const READY_TEXTURE: Record<UltiKind, 'flame' | 'spark' | 'smoke' | 'shard'> = {
  'fire-shot': 'flame',
  'flash-dribble': 'spark',
  wall: 'smoke',
  freeze: 'shard',
};

const glowMaterial = (color: string, opacity: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });

const random = (spread: number) => (Math.random() - 0.5) * spread;
const around = (at: Vec3, spread: number, y = 0): Vec3 => ({
  x: at.x + random(spread),
  y: at.y + y + random(spread / 2),
  z: at.z + random(spread),
});

/** A small pool of meshes: one per player or wall currently on the pitch. */
class Pool {
  private readonly meshes: THREE.Mesh[] = [];
  constructor(
    private readonly group: THREE.Group,
    private readonly make: () => THREE.Mesh,
  ) {}

  /** Returns the i-th mesh (created if needed); `hideFrom` hides the unused ones. */
  get(i: number): THREE.Mesh {
    while (this.meshes.length <= i) {
      const mesh = this.make();
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    const mesh = this.meshes[i]!;
    mesh.visible = true;
    return mesh;
  }

  hideFrom(count: number): void {
    for (let i = count; i < this.meshes.length; i++) this.meshes[i]!.visible = false;
  }
}

/**
 * Everything the ultis show on the pitch: the warning (a column of light and charging sparks everybody sees),
 * the aura of an active ulti, the comet of fire of a Frappe de feu, lightning, walls, a Gel's avalanche and blizzard,
 * and the bursts and shockwaves when an ulti goes off.
 */
export class UltiFx {
  readonly group = new THREE.Group();
  /** The flash lights, kept apart from `group`: always in the scene, so hiding the effects never recompiles every material. */
  readonly lights = new THREE.Group();
  readonly particles = new Particles();
  private readonly warnings: Pool;
  private readonly auras: Pool;
  private readonly iceFeet: Pool;
  /** The glowing ring under every player whose ulti is ready. */
  private readonly readyRings: Pool;
  private readonly bricks = new BrickWalls();
  private readonly fireTrail: FireTrail;
  /** Fires left burning on the grass along the path of a Frappe de feu. */
  private groundFires: { at: Vec3; left: number }[] = [];
  private readonly sigils: Partial<Record<UltiKind, THREE.Texture>> = {};
  private readonly runes: Pool;
  private readonly flashes: Flashes;
  private readonly bolts: Bolts;
  private readonly decals: Decals;
  /** The white-hot core of a Frappe de feu, and its halo. */
  private readonly meteor: THREE.Mesh;
  private readonly meteorHalo: THREE.Mesh;
  private spikes: IceSpikes[] = [];
  /** Where the last burn mark of a Frappe de feu was left, to space them out along its path. */
  private lastScorch: Vec3 | null = null;
  /** Where each Dribble éclair last turned: the lightning crackles between it and the runner. */
  private readonly lastTurn = new Map<PlayerId, Vec3>();
  /** Fractional particles left over by the emitters, carried to the next frame. */
  private readonly owed = new Map<string, number>();

  constructor() {
    this.warnings = new Pool(this.group, () => {
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 0.9, 6, 20, 1, true),
        glowMaterial('#ffffff', 0.35),
      );
      column.material.side = THREE.DoubleSide;
      return column;
    });
    // The runic circle spinning under a player announcing an ulti.
    this.runes = new Pool(this.group, () => {
      const circle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), additiveMaterial(null, '#ffffff', 0.5));
      circle.rotation.x = -Math.PI / 2;
      return circle;
    });
    this.auras = new Pool(
      this.group,
      () => new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), glowMaterial('#ffffff', 0.25)),
    );
    this.iceFeet = new Pool(this.group, iceBlock);
    this.readyRings = new Pool(this.group, () => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 1, 40),
        additiveMaterial(null, '#ffffff', 0.7),
      );
      ring.rotation.x = -Math.PI / 2;
      return ring;
    });
    this.group.add(this.bricks.group);
    this.fireTrail = new FireTrail(this.group);
    this.meteor = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), additiveMaterial(null, '#fff4c2'));
    this.meteorHalo = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 16, 12),
      additiveMaterial(null, '#ff5a14', 0.22),
    );
    this.meteor.visible = this.meteorHalo.visible = false;
    this.group.add(this.meteor, this.meteorHalo);
    this.flashes = new Flashes(this.lights, 2);
    this.bolts = new Bolts(this.group);
    this.decals = new Decals(this.group);
    this.group.add(this.particles.group);
  }

  /** Bursts and shockwaves at the moments that matter: an ulti goes off, a Frappe de feu is kicked, a player freezes. */
  onEvent(event: GameEvent, state: GameState, positions: ReadonlyMap<PlayerId, Vec3>, ball: Vec3): void {
    const at = (id: PlayerId) => positions.get(id) ?? state.players.find((p) => p.id === id)?.position;
    const fx = this.particles;
    if (event.type === 'ulti-windup') {
      const p = at(event.playerId);
      if (p) fx.shockwave(p, ULTI_COLORS[event.kind], 4, 0.5);
    } else if (event.type === 'ulti') {
      const p = at(event.playerId);
      if (!p) return;
      const color = ULTI_COLORS[event.kind];
      const chest = { x: p.x, y: p.y + 1, z: p.z };
      fx.shockwave(p, color, 10, 0.8);
      fx.burst(chest, 45, 12, {
        texture: 'spark',
        color: '#ffffff',
        endColor: color,
        size: 0.5,
        endSize: 0.1,
        life: 0.7,
        drag: 2,
      });
      fx.burst(chest, 12, 3, { texture: 'glow', color, size: 2.2, endSize: 4, life: 0.5, opacity: 0.6 });
      this.flashes.flash(p, color, 90, 0.7);
      fx.shockwave(p, '#ffffff', 5, 0.35);
      if (event.kind === 'wall') this.wallDust(state);
      if (event.kind === 'freeze') {
        this.avalanche(p);
        const spikes = new IceSpikes(p, ULTI.freeze.duration);
        this.spikes.push(spikes);
        this.group.add(spikes.group);
        this.decals.add(p, 'frost', 30, ULTI.freeze.duration + 1.5, 1.4);
        this.decals.add(p, 'frost', 9, ULTI.freeze.duration + 1.5, 0.3);
      }
      if (event.kind === 'flash-dribble') {
        this.bolts.fromSky(p, color);
        this.lastTurn.set(event.playerId, { x: p.x, y: 1, z: p.z });
        this.decals.add(p, 'scorch', 3, 6);
      }
    } else if (event.type === 'kick' && event.fire) {
      // The Frappe de feu explodes off the foot.
      this.flashes.flash(ball, '#ff7a1a', 140, 0.9, 1);
      this.decals.add(ball, 'scorch', 5, 8);
      this.lastScorch = { ...ball };
      fx.shockwave(ball, '#ffffff', 6, 0.3);
      fx.shockwave(ball, '#ff7a1a', 12, 0.7);
      fx.burst(ball, 70, 14, {
        texture: 'flame',
        color: '#fff1a8',
        endColor: '#ff3b0f',
        size: 1.1,
        endSize: 0.2,
        life: 0.6,
        gravity: -6,
        drag: 2.5,
      });
      fx.burst(ball, 25, 5, {
        texture: 'smoke',
        color: '#5a4a40',
        endColor: '#222222',
        size: 1.4,
        endSize: 3.5,
        life: 1.4,
        gravity: -1.5,
        drag: 1.5,
        opacity: 0.7,
      });
      fx.burst(ball, 40, 20, {
        texture: 'spark',
        color: '#ffffff',
        endColor: '#ffb703',
        size: 0.35,
        endSize: 0.05,
        life: 0.5,
        gravity: 8,
      });
    } else if (event.type === 'dash-turn') {
      // Each corner of the zigzag: a crack of lightning.
      const p = at(event.playerId);
      if (!p) return;
      const body = { x: p.x, y: 1, z: p.z };
      const color = ULTI_COLORS['flash-dribble'];
      this.bolts.fromSky(p, color);
      const from = this.lastTurn.get(event.playerId);
      if (from) this.bolts.strike(from, body, color, { width: 0.5, life: 0.45, roughness: 1.2 });
      this.lastTurn.set(event.playerId, body);
      this.flashes.flash(p, color, 70, 0.35);
      this.decals.add(p, 'scorch', 2.5, 5);
      fx.shockwave(p, color, 4, 0.4);
      fx.burst(body, 30, 11, {
        texture: 'spark',
        color: '#ffffff',
        endColor: '#ffe14d',
        size: 0.6,
        endSize: 0.1,
        life: 0.4,
        drag: 3,
        spin: 8,
      });
      fx.burst(body, 4, 1, {
        texture: 'glow',
        color: '#fff3a0',
        size: 2.6,
        endSize: 3.4,
        life: 0.25,
        opacity: 0.8,
      });
    } else if (event.type === 'clash') {
      // The counter: a blast of red energy between the two pushes everybody else away.
      const a = at(event.attackerId);
      const d = at(event.defenderId);
      if (!a || !d) return;
      const mid = { x: (a.x + d.x) / 2, y: 1, z: (a.z + d.z) / 2 };
      this.flashes.flash(mid, '#ff3b3b', 140, 0.8);
      fx.shockwave(mid, '#ffffff', 5, 0.35);
      fx.shockwave(mid, '#ff3b3b', 14, 0.9);
      fx.burst(mid, 60, 16, {
        texture: 'spark',
        color: '#ffffff',
        endColor: '#ff3b3b',
        size: 0.6,
        endSize: 0.1,
        life: 0.8,
        drag: 2,
      });
      fx.burst(mid, 20, 6, {
        texture: 'smoke',
        color: '#ffb3b3',
        endColor: '#552222',
        size: 1.6,
        endSize: 4,
        life: 1,
        drag: 2,
        opacity: 0.6,
      });
    } else if (event.type === 'clash-end') {
      // The loser (or both) is blown off their feet.
      const losers =
        event.winner === 'attacker'
          ? [event.defenderId]
          : event.winner === 'defender'
            ? [event.attackerId]
            : [event.attackerId, event.defenderId];
      for (const id of losers) {
        const p = at(id);
        if (!p) continue;
        const body = { x: p.x, y: 1, z: p.z };
        fx.shockwave(p, '#ffffff', 6, 0.5);
        fx.burst(body, 30, 5, {
          texture: 'smoke',
          color: '#ffffff',
          endColor: '#8a8a9a',
          size: 1.6,
          endSize: 3.5,
          life: 0.9,
          drag: 2,
          opacity: 0.9,
        });
        fx.burst(body, 35, 12, {
          texture: 'spark',
          color: '#ffffff',
          endColor: '#ff3b3b',
          size: 0.5,
          endSize: 0.1,
          life: 0.6,
          drag: 2,
        });
      }
    } else if (event.type === 'ulti-cancel') {
      const p = at(event.playerId);
      if (p)
        fx.burst({ x: p.x, y: p.y + 1, z: p.z }, 14, 3, {
          texture: 'smoke',
          color: '#bbbbbb',
          endColor: '#555555',
          size: 1,
          endSize: 2,
          life: 0.8,
          opacity: 0.6,
        });
    }
  }

  /** `positions`: where each player is drawn this frame (smoothed). */
  update(
    state: GameState,
    positions: ReadonlyMap<PlayerId, Vec3>,
    ball: Vec3,
    time: number,
    dt: number,
  ): void {
    const fx = this.particles;
    let warnings = 0;
    let auras = 0;
    let runes = 0;
    let frozen = 0;
    let ready = 0;
    for (const player of state.players) {
      const at = positions.get(player.id) ?? player.position;
      if (player.ulti && player.ultiPhase === 'windup') {
        // The warning grows and pulses: everybody sees the ulti coming.
        const column = this.warnings.get(warnings++);
        const progress = 1 - player.ultiTime / ULTI.windup;
        column.position.set(at.x, 3, at.z);
        column.scale.set(0.6 + progress * 0.6, 1, 0.6 + progress * 0.6);
        (column.material as THREE.MeshBasicMaterial).color.set(ULTI_COLORS[player.ulti]);
        (column.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.2 * Math.abs(Math.sin(time * 25));
        this.charge(player.id, player.ulti, at, dt);
        const rune = this.runes.get(runes++);
        rune.position.set(at.x, 0.06, at.z);
        rune.rotation.z = time * 4;
        // Unfolds fast with an overshoot, then pulses.
        const open = Math.min(1, progress * 4);
        const overshoot = 1 + 0.25 * Math.sin(open * Math.PI);
        rune.scale.setScalar((1 + 3.8 * open) * overshoot + 0.2 * Math.sin(time * 20));
        const runeMaterial = rune.material as THREE.MeshBasicMaterial;
        runeMaterial.color.set(ULTI_COLORS[player.ulti]);
        // The symbol of the ulti in the middle: flame, bolt, bricks or snowflake.
        const sigil = (this.sigils[player.ulti] ??= runeTexture(player.ulti));
        if (runeMaterial.map !== sigil) {
          runeMaterial.map = sigil;
          runeMaterial.needsUpdate = true;
        }
      }
      if (player.ulti && player.ultiPhase === 'none' && gaugeFull(player) && state.ultis) {
        // Ulti ready: a ring of its colour pulsing at the feet, and its element rising around the player.
        const ring = this.readyRings.get(ready++);
        ring.position.set(at.x, 0.05, at.z);
        ring.rotation.z = time * 2;
        ring.scale.setScalar(1 + 0.12 * Math.sin(time * 6 + at.x));
        (ring.material as THREE.MeshBasicMaterial).color.set(ULTI_COLORS[player.ulti]);
        for (let i = this.due(`ready-${player.id}`, RATE.ready, dt); i > 0; i--) {
          const angle = Math.random() * Math.PI * 2;
          fx.emit(
            { x: at.x + Math.cos(angle) * 0.8, y: at.y + 0.1, z: at.z + Math.sin(angle) * 0.8 },
            {
              texture: READY_TEXTURE[player.ulti],
              color: '#ffffff',
              endColor: ULTI_COLORS[player.ulti],
              size: 0.35,
              endSize: 0.05,
              life: 0.8,
              gravity: -2.5,
              spin: 3,
              opacity: 0.8,
            },
          );
        }
      }
      if (chillFactor(state, player) < 1) {
        // Slowed down by somebody's blizzard: the feet caught in a block of ice, flakes sticking to them.
        const ice = this.iceFeet.get(frozen++);
        ice.position.set(at.x, at.y + 0.2, at.z);
        ice.rotation.y = player.id.length + at.x * 0.1;
        for (let i = this.due(`chill-${player.id}`, RATE.chill, dt); i > 0; i--)
          fx.emit(around(at, 1, 1.2), {
            texture: 'shard',
            color: '#ffffff',
            size: 0.25,
            life: 0.8,
            gravity: 1,
            spin: 2,
          });
      }
      if (
        player.ulti &&
        player.ultiPhase === 'active' &&
        player.ulti !== 'wall' &&
        player.ulti !== 'freeze'
      ) {
        const aura = this.auras.get(auras++);
        aura.position.set(at.x, at.y + 0.9, at.z);
        aura.scale.setScalar(1 + 0.1 * Math.sin(time * 12));
        (aura.material as THREE.MeshBasicMaterial).color.set(ULTI_COLORS[player.ulti]);
        if (player.ulti === 'flash-dribble')
          // Lightning crackling around the runner.
          for (let i = this.due(`bolt-${player.id}`, RATE.lightning, dt); i > 0; i--)
            fx.emit(around(at, 1, 0.9), {
              texture: 'spark',
              color: '#ffffff',
              endColor: '#ffe14d',
              size: 0.6,
              endSize: 0.05,
              life: 0.3,
              spin: 10,
            });
        if (player.ulti === 'fire-shot')
          // Embers rising from the foot that will shoot.
          for (let i = this.due(`embers-${player.id}`, RATE.embers, dt); i > 0; i--)
            fx.emit(around(at, 0.6, 0.2), {
              texture: 'flame',
              color: '#ffe08a',
              endColor: '#ff3b0f',
              size: 0.5,
              endSize: 0.1,
              life: 0.5,
              gravity: -4,
            });
      }
    }
    this.warnings.hideFrom(warnings);
    this.runes.hideFrom(runes);
    this.auras.hideFrom(auras);
    this.iceFeet.hideFrom(frozen);
    this.readyRings.hideFrom(ready);

    // The Mur: a brick wall bursting out of the ground; when it is gone, it crumbles in a cloud of dust.
    for (const fallen of this.bricks.update(state.walls, time, dt)) this.crumbleDust(fallen);

    if (state.players.some((p) => p.ulti === 'freeze' && p.ultiPhase === 'active')) this.snowfall(state, dt);
    if (state.dash) {
      // Afterimages: yellow ghosts of the player left all along the zigzag.
      const p = positions.get(state.dash.playerId);
      if (p)
        for (let i = this.due('afterimage', RATE.afterimage, dt); i > 0; i--) {
          fx.emit(
            { x: p.x, y: 0.9, z: p.z },
            {
              texture: 'glow',
              color: '#ffe14d',
              endColor: '#ff9f1c',
              size: 2.2,
              endSize: 1.4,
              life: 0.35,
              opacity: 0.55,
            },
          );
          fx.emit(around(p, 1.2, 0.8), {
            texture: 'spark',
            color: '#ffffff',
            endColor: '#ffe14d',
            size: 0.5,
            endSize: 0.05,
            life: 0.3,
            spin: 10,
          });
        }
    }
    if (state.ball.fireTime > 0) {
      // The Frappe de feu: a comet of fire and smoke behind the ball.
      for (let i = this.due('fire', RATE.fireTrail, dt); i > 0; i--)
        fx.emit(around(ball, 0.4), {
          texture: 'flame',
          color: '#fff3b0',
          endColor: '#ff2a0a',
          size: 1.3,
          endSize: 0.3,
          life: 0.45,
          gravity: -3,
          velocity: { x: random(1.5), y: 1, z: random(1.5) },
        });
      for (let i = this.due('smoke', RATE.smokeTrail, dt); i > 0; i--)
        fx.emit(around(ball, 0.5), {
          texture: 'smoke',
          color: '#4a3a32',
          endColor: '#1a1a1a',
          size: 1,
          endSize: 2.6,
          life: 1.1,
          gravity: -1,
          opacity: 0.6,
        });
    }
    const burning = state.ball.fireTime > 0;
    this.meteor.visible = this.meteorHalo.visible = burning;
    if (burning) {
      this.meteor.position.set(ball.x, ball.y, ball.z);
      this.meteorHalo.position.copy(this.meteor.position);
      this.meteor.scale.setScalar(1 + 0.15 * Math.sin(time * 40));
      this.meteorHalo.scale.setScalar(1.2 + 0.3 * Math.sin(time * 23));
      // Burnt grass all along its way when it flies low.
      const last = this.lastScorch;
      if (ball.y < 1.6 && (!last || Math.hypot(ball.x - last.x, ball.z - last.z) > 1.4)) {
        this.decals.add(ball, 'scorch', 2.4, 7);
        this.groundFires.push({ at: { x: ball.x, y: 0, z: ball.z }, left: 1.6 });
        this.lastScorch = { ...ball };
      }
    } else this.lastScorch = null;

    if (state.dash) {
      // Lightning crackles between the last turn and the runner.
      const p = positions.get(state.dash.playerId);
      const from = this.lastTurn.get(state.dash.playerId);
      if (p && from && this.due('dash-bolt', 14, dt) > 0)
        this.bolts.strike(from, { x: p.x, y: 1, z: p.z }, ULTI_COLORS['flash-dribble'], {
          width: 0.25,
          life: 0.12,
          roughness: 1,
        });
    } else this.lastTurn.clear();

    this.fireTrail.update(ball, burning, time);
    // Flames still licking the burnt grass for a moment.
    for (const fire of this.groundFires) {
      fire.left -= dt;
      for (
        let i = this.due(`ground-fire-${fire.at.x.toFixed(1)}-${fire.at.z.toFixed(1)}`, 14 * fire.left, dt);
        i > 0;
        i--
      )
        fx.emit(around(fire.at, 0.9, 0.2), {
          texture: 'flame',
          color: '#ffd27a',
          endColor: '#ff3b0f',
          size: 0.7,
          endSize: 0.1,
          life: 0.6,
          gravity: -3,
        });
    }
    this.groundFires = this.groundFires.filter((f) => f.left > 0);

    for (const spike of this.spikes) {
      spike.update(dt);
      if (spike.done) spike.dispose();
    }
    this.spikes = this.spikes.filter((s) => !s.done);

    this.flashes.update(dt);
    this.bolts.update(dt);
    this.decals.update(dt);
    fx.update(dt);
  }

  /** The end of a Mur: a cloud of brick dust all along it as it crumbles. */
  private crumbleDust(wall: { x: number; z: number; length: number; angle: number }): void {
    for (let i = 0; i < 40; i++) {
      const t = Math.random() - 0.5;
      this.particles.emit(
        {
          x: wall.x + Math.cos(-wall.angle) * wall.length * t,
          y: Math.random() * ULTI.wall.height * 0.7,
          z: wall.z + Math.sin(-wall.angle) * wall.length * t,
        },
        {
          texture: 'smoke',
          color: '#d9a27e',
          endColor: '#8a6a52',
          size: 1.2,
          endSize: 3.2,
          life: 1.3,
          velocity: { x: random(3), y: 1 + Math.random() * 2, z: random(3) },
          drag: 1.5,
          opacity: 0.85,
        },
      );
    }
  }

  /** Sparks spiral in and up around the player: the ulti is charging. */
  private charge(id: PlayerId, kind: UltiKind, at: Vec3, dt: number): void {
    for (let i = this.due(`charge-${id}`, RATE.charge, dt); i > 0; i--) {
      const angle = Math.random() * Math.PI * 2;
      this.particles.emit(
        { x: at.x + Math.cos(angle) * 2.2, y: at.y + Math.random() * 0.5, z: at.z + Math.sin(angle) * 2.2 },
        {
          texture: 'spark',
          color: '#ffffff',
          endColor: ULTI_COLORS[kind],
          size: 0.35,
          endSize: 0.1,
          life: 0.5,
          velocity: { x: -Math.cos(angle) * 4, y: 3 + Math.random() * 3, z: -Math.sin(angle) * 4 },
          spin: 5,
        },
      );
    }
  }

  /** A Gel goes off: a wave of snow rolls out from the player over the whole pitch. */
  private avalanche(at: Vec3): void {
    const fx = this.particles;
    fx.shockwave(at, '#ffffff', 45, 1.6);
    fx.shockwave(at, '#bfe9ff', 30, 1.2);
    for (let i = 0; i < 220; i++) {
      const angle = (i / 220) * Math.PI * 2 + random(0.05);
      const speed = 18 + Math.random() * 10;
      const start = {
        x: at.x + Math.cos(angle) * 1.5,
        y: 0.4 + Math.random() * 1.5,
        z: at.z + Math.sin(angle) * 1.5,
      };
      const velocity = { x: Math.cos(angle) * speed, y: 1 + Math.random() * 2, z: Math.sin(angle) * speed };
      fx.emit(start, {
        texture: 'smoke',
        color: '#ffffff',
        endColor: '#cfeaff',
        size: 1.5,
        endSize: 5,
        life: 1.6,
        velocity,
        drag: 0.8,
        opacity: 0.85,
      });
      if (i % 2 === 0)
        fx.emit(start, {
          texture: 'shard',
          color: '#ffffff',
          endColor: '#9fdcff',
          size: 0.5,
          endSize: 0.15,
          life: 1.2,
          velocity: { x: velocity.x * 1.1, y: 3, z: velocity.z * 1.1 },
          gravity: 3,
          spin: 5,
        });
    }
  }

  /** While a Gel lasts, snow pours over the whole pitch, blown by the wind. */
  private snowfall(state: GameState, dt: number): void {
    const halfLength = state.field.length / 2 + 4;
    const halfWidth = state.field.width / 2 + 4;
    for (let i = this.due('snowfall', RATE.snowfall, dt); i > 0; i--)
      this.particles.emit(
        { x: random(2 * halfLength), y: 9 + Math.random() * 4, z: random(2 * halfWidth) },
        {
          texture: Math.random() < 0.7 ? 'shard' : 'glow',
          color: '#ffffff',
          size: 0.2 + Math.random() * 0.25,
          life: 2.2,
          velocity: { x: 2.5 + random(1), y: -5 - Math.random() * 2, z: random(1.5) },
          spin: 2,
        },
      );
  }

  /** Dust rising all along a wall coming out of the ground. */
  private wallDust(state: GameState): void {
    for (const wall of state.walls)
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        this.particles.emit(
          { x: wall.a.x + (wall.b.x - wall.a.x) * t, y: 0.3, z: wall.a.z + (wall.b.z - wall.a.z) * t },
          {
            texture: 'smoke',
            color: '#d8c8a8',
            endColor: '#8a7a62',
            size: 1.2,
            endSize: 3,
            life: 1.2,
            velocity: { x: random(2), y: 2 + Math.random() * 2, z: random(2) },
            drag: 1.5,
            opacity: 0.8,
          },
        );
      }
  }

  /** How many particles an emitter adds this frame, for a rate per second. */
  private due(key: string, rate: number, dt: number): number {
    const total = (this.owed.get(key) ?? 0) + rate * dt;
    const count = Math.floor(total);
    this.owed.set(key, total - count);
    return count;
  }
}
