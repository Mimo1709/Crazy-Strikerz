import * as THREE from 'three';
import type { Vec3 } from '@crazy-strikerz/shared';

const COUNT = 260;
const LIFETIME = 3;
const GRAVITY = 6;
const COLORS = ['#ff5d73', '#ffd23f', '#3bceac', '#5e7bff', '#ff9f1c', '#c77dff', '#ffffff'];

interface Piece {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Euler;
  spin: THREE.Vector3;
}

/** A burst of confetti fired from the goal after each goal. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private pieces: Piece[] = [];
  private age = LIFETIME;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.16, 0.24),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      COUNT,
    );
    const color = new THREE.Color();
    for (let i = 0; i < COUNT; i++) this.mesh.setColorAt(i, color.set(COLORS[i % COLORS.length]!));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  burst(at: Vec3, towardX: number): void {
    this.age = 0;
    this.mesh.visible = true;
    this.pieces = Array.from({ length: COUNT }, () => ({
      position: new THREE.Vector3(at.x, at.y, at.z),
      velocity: new THREE.Vector3(
        towardX * (2 + Math.random() * 6),
        5 + Math.random() * 9,
        (Math.random() - 0.5) * 12,
      ),
      rotation: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
      spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
    }));
  }

  update(dt: number): void {
    if (this.age >= LIFETIME) return;
    this.age += dt;
    if (this.age >= LIFETIME) {
      this.mesh.visible = false;
      return;
    }
    this.pieces.forEach((piece, i) => {
      piece.velocity.y -= GRAVITY * dt;
      piece.velocity.multiplyScalar(1 - 1.2 * dt);
      piece.position.addScaledVector(piece.velocity, dt);
      piece.position.y = Math.max(0.02, piece.position.y);
      piece.rotation.x += piece.spin.x * dt;
      piece.rotation.y += piece.spin.y * dt;
      this.dummy.position.copy(piece.position);
      this.dummy.rotation.copy(piece.rotation);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
