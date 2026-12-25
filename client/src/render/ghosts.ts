import * as THREE from 'three';

interface Ghost {
  root: THREE.Object3D;
  material: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

/**
 * Afterimages of a player: a glowing copy of their body, frozen in the pose of the moment, that fades away.
 * A Dribble éclair leaves a string of them along its zigzag. The copies share the geometry of the player
 * (nothing heavy is duplicated) and use one material each, disposed when they vanish.
 */
export class Ghosts {
  readonly group = new THREE.Group();
  private ghosts: Ghost[] = [];

  spawn(body: THREE.Object3D, color: string, life = 0.45, opacity = 0.65): void {
    body.updateMatrixWorld(true);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const root = body.clone(true);
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.material = material;
        node.castShadow = false;
      }
      // Sprites (stun stars…) are not part of the silhouette.
      if (node instanceof THREE.Sprite) node.visible = false;
    });
    // Frozen exactly where the body was drawn.
    body.matrixWorld.decompose(root.position, root.quaternion, root.scale);
    this.group.add(root);
    this.ghosts.push({ root, material, age: 0, life });
  }

  update(dt: number): void {
    for (const ghost of this.ghosts) {
      ghost.age += dt;
      const t = Math.min(1, ghost.age / ghost.life);
      ghost.material.opacity = (1 - t) * 0.65;
      // Swells a little as it fades, like a flash dying out.
      ghost.root.scale.multiplyScalar(1 + dt * 0.6);
    }
    for (const ghost of this.ghosts.filter((g) => g.age >= g.life)) {
      this.group.remove(ghost.root);
      ghost.material.dispose();
    }
    this.ghosts = this.ghosts.filter((g) => g.age < g.life);
  }
}
