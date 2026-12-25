import * as THREE from 'three';
import { matteOf, modelPieces } from '../models.ts';

/** Many copies of a model, drawn in one go per material. */
export const scatter = (name: string, matrices: readonly THREE.Matrix4[], shadow = false): THREE.Group => {
  const group = new THREE.Group();
  if (matrices.length === 0) return group;
  for (const piece of modelPieces(name)) {
    const mesh = new THREE.InstancedMesh(piece.geometry, matteOf(piece.source), matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = shadow;
    // The geometry and the material belong to the model.
    mesh.userData.shared = true;
    group.add(mesh);
  }
  return group;
};

/** Where a copy goes: position, turn around the vertical, size. */
export const place = (
  x: number,
  y: number,
  z: number,
  angle = 0,
  size: number | [number, number, number] = 1,
): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
    Array.isArray(size) ? new THREE.Vector3(...size) : new THREE.Vector3(size, size, size),
  );
