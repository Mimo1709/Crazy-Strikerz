import * as THREE from 'three';
import { ULTI, type Wall } from '@crazy-strikerz/shared';

const BRICK = { length: 0.78, height: 0.36 };
/** Seconds for one column of bricks to burst out of the ground; the columns follow one another from the middle. */
const RISE = 0.22;
const COLUMN_DELAY = 0.025;
const CRUMBLE = 1.4;
const BRICK_COLORS = ['#c8553d', '#b5452f', '#d86a4a', '#a83f2c', '#cf6044'];

const easeOutBack = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

interface Brick {
  /** Rest position in the wall's own frame (x along the wall, y up). */
  x: number;
  y: number;
  delay: number;
  tilt: number;
}

interface Built {
  root: THREE.Group;
  mesh: THREE.InstancedMesh;
  bricks: Brick[];
}

interface Falling extends Built {
  age: number;
  /** Per brick: position, velocity and spin, in the wall's frame. */
  pieces: { p: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; r: THREE.Euler }[];
}

const keyOf = (wall: Wall) =>
  `${wall.a.x.toFixed(2)},${wall.a.z.toFixed(2)},${wall.b.x.toFixed(2)},${wall.b.z.toFixed(2)}`;

/**
 * The Mur drawn as a real brick wall: it bursts out of the ground column by column from the middle, trembles
 * when it is about to give way, then crumbles, its bricks tumbling down. Purely visual: the game only knows
 * the wall's segment.
 */
export class BrickWalls {
  readonly group = new THREE.Group();
  private readonly built = new Map<string, Built>();
  private falling: Falling[] = [];
  private readonly geometry = new THREE.BoxGeometry(
    BRICK.length - 0.04,
    BRICK.height - 0.04,
    ULTI.wall.thickness,
  );
  private readonly material = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  /** Called every frame with the walls of the game; returns the walls that just crumbled (for dust). */
  update(
    walls: readonly Wall[],
    time: number,
    dt: number,
  ): { x: number; z: number; length: number; angle: number }[] {
    const present = new Set<string>();
    for (const wall of walls) {
      const key = keyOf(wall);
      present.add(key);
      const built = this.built.get(key) ?? this.build(key, wall);
      this.raise(built, ULTI.wall.duration - wall.timeLeft, wall.timeLeft, time);
    }
    const crumbled: { x: number; z: number; length: number; angle: number }[] = [];
    for (const [key, built] of this.built) {
      if (present.has(key)) continue;
      this.built.delete(key);
      this.crumble(built);
      crumbled.push({
        x: built.root.position.x,
        z: built.root.position.z,
        length: built.bricks.length ? Math.max(...built.bricks.map((b) => Math.abs(b.x))) * 2 : 0,
        angle: built.root.rotation.y,
      });
    }
    this.fall(dt);
    return crumbled;
  }

  get brickCount(): number {
    return [...this.built.values(), ...this.falling].reduce((n, b) => n + b.mesh.count, 0);
  }

  private build(key: string, wall: Wall): Built {
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z);
    const columns = Math.max(1, Math.round(length / BRICK.length));
    const rows = Math.round(ULTI.wall.height / BRICK.height);
    const bricks: Brick[] = [];
    for (let row = 0; row < rows; row++) {
      // Every other row is offset by half a brick, like real masonry.
      const offset = row % 2 ? BRICK.length / 2 : 0;
      for (let col = 0; col < columns; col++) {
        const x = -length / 2 + BRICK.length / 2 + col * BRICK.length + offset;
        if (x > length / 2) continue;
        const fromMiddle = Math.abs(x) / BRICK.length;
        bricks.push({
          x,
          y: BRICK.height / 2 + row * BRICK.height,
          delay: fromMiddle * COLUMN_DELAY + row * 0.012,
          tilt: (Math.random() - 0.5) * 0.06,
        });
      }
    }
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, bricks.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bricks.forEach((_, i) => mesh.setColorAt(i, this.color.set(BRICK_COLORS[i % BRICK_COLORS.length]!)));
    const root = new THREE.Group();
    root.position.set((wall.a.x + wall.b.x) / 2, 0, (wall.a.z + wall.b.z) / 2);
    root.rotation.y = -Math.atan2(wall.b.z - wall.a.z, wall.b.x - wall.a.x);
    root.add(mesh);
    this.group.add(root);
    const built = { root, mesh, bricks };
    this.built.set(key, built);
    return built;
  }

  /** Each brick shoots up out of the ground with an overshoot; the whole wall trembles in its last half second. */
  private raise(built: Built, age: number, timeLeft: number, time: number): void {
    const shaking = timeLeft < 0.6 ? (0.6 - timeLeft) * 0.08 : 0;
    built.bricks.forEach((brick, i) => {
      const t = Math.max(0, Math.min(1, (age - brick.delay) / RISE));
      const rise = t === 0 ? 0 : easeOutBack(t);
      const below = (1 - rise) * ULTI.wall.height;
      this.dummy.position.set(
        brick.x + Math.sin(time * 60 + i) * shaking,
        brick.y - below,
        Math.cos(time * 53 + i) * shaking,
      );
      this.dummy.rotation.set(0, 0, brick.tilt);
      this.dummy.updateMatrix();
      built.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    built.mesh.instanceMatrix.needsUpdate = true;
  }

  /** The wall gives way: every brick is thrown out a little and tumbles down. */
  private crumble(built: Built): void {
    const pieces = built.bricks.map((brick) => ({
      p: new THREE.Vector3(brick.x, brick.y, 0),
      v: new THREE.Vector3((Math.random() - 0.5) * 2.5, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 5),
      spin: new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3),
      r: new THREE.Euler(0, 0, brick.tilt),
    }));
    this.falling.push({ ...built, age: 0, pieces });
  }

  private fall(dt: number): void {
    for (const f of this.falling) {
      f.age += dt;
      const sink = Math.max(0, (f.age - CRUMBLE * 0.7) / (CRUMBLE * 0.3));
      f.pieces.forEach((piece, i) => {
        piece.v.y -= 18 * dt;
        piece.p.addScaledVector(piece.v, dt);
        const floor = BRICK.height / 2 - sink * BRICK.height;
        if (piece.p.y < floor) {
          // Bounces a little on the grass, then lies there.
          piece.p.y = floor;
          piece.v.multiplyScalar(0.4);
          piece.v.y = Math.abs(piece.v.y) * 0.3;
          piece.spin.multiplyScalar(0.5);
        }
        piece.r.x += piece.spin.x * dt;
        piece.r.y += piece.spin.y * dt;
        piece.r.z += piece.spin.z * dt;
        this.dummy.position.copy(piece.p);
        this.dummy.rotation.copy(piece.r);
        this.dummy.scale.setScalar(1 - sink * 0.6);
        this.dummy.updateMatrix();
        f.mesh.setMatrixAt(i, this.dummy.matrix);
      });
      this.dummy.scale.setScalar(1);
      f.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const f of this.falling.filter((f) => f.age >= CRUMBLE)) {
      this.group.remove(f.root);
      f.mesh.dispose();
    }
    this.falling = this.falling.filter((f) => f.age < CRUMBLE);
  }
}
