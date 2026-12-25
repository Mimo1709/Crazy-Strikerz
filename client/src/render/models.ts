import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * The 3D models of the game (client/public/models), built by the scripts of scripts/blender. Each file holds
 * named pieces; each piece is one mesh per material, and the material names ("ES_jersey", "ES_skin"…) tell the
 * game what to recolour.
 */
const FILES = ['player', 'ball', 'props'] as const;

interface Piece {
  geometry: THREE.BufferGeometry;
  /** Name of the material, without its prefix. */
  material: string;
  source: THREE.MeshStandardMaterial;
}

const pieces = new Map<string, Piece[]>();

const materialName = (material: THREE.Material) => material.name.replace(/^ES_/, '').replace(/\.\d+$/, '');

/** Loads every model once, before the game starts. */
export const loadModels = async (): Promise<void> => {
  const loader = new GLTFLoader();
  await Promise.all(
    FILES.map(async (file) => {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`);
      for (const node of gltf.scene.children) {
        const list: Piece[] = [];
        node.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const source = object.material as THREE.MeshStandardMaterial;
          list.push({
            geometry: object.geometry as THREE.BufferGeometry,
            material: materialName(source),
            source,
          });
        });
        pieces.set(node.name, list);
      }
    }),
  );
};

export const modelPieces = (name: string): readonly Piece[] => pieces.get(name) ?? [];

/**
 * A new object made of one piece of a model. `material` picks the material of each part; the geometry is shared
 * between every copy.
 */
export const model = (
  name: string,
  material: (name: string, source: THREE.MeshStandardMaterial) => THREE.Material = (_, source) => source,
): THREE.Group => {
  const group = new THREE.Group();
  for (const piece of modelPieces(name)) {
    const mesh = new THREE.Mesh(piece.geometry, material(piece.material, piece.source));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // Shared between every copy: never freed with one of them.
    mesh.userData.shared = true;
    group.add(mesh);
  }
  return group;
};

const paintedGeometries = new Map<string, THREE.BufferGeometry>();

/**
 * Several pieces melted into one mesh, their colours painted on the vertices: a character is drawn with a few calls
 * instead of dozens. `key` names the result, shared by everybody who looks the same.
 */
export const paintedGeometry = (
  key: string,
  names: readonly string[],
  color: (material: string, source: THREE.MeshStandardMaterial) => string,
): THREE.BufferGeometry => {
  const known = paintedGeometries.get(key);
  if (known) return known;
  const position: number[] = [];
  const normal: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  for (const name of names)
    for (const piece of modelPieces(name)) {
      const start = position.length / 3;
      const at = piece.geometry.getAttribute('position');
      const n = piece.geometry.getAttribute('normal');
      c.set(color(piece.material, piece.source));
      for (let i = 0; i < at.count; i++) {
        position.push(at.getX(i), at.getY(i), at.getZ(i));
        normal.push(n.getX(i), n.getY(i), n.getZ(i));
        colors.push(c.r, c.g, c.b);
      }
      const order = piece.geometry.index;
      for (let i = 0; i < (order ? order.count : at.count); i++)
        index.push(start + (order ? order.getX(i) : i));
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  paintedGeometries.set(key, geometry);
  return geometry;
};

const matte = new Map<THREE.Material, THREE.MeshLambertMaterial>();

/** The same colour with a much cheaper light: for the scenery and the crowd, which fill most of the screen. */
export const matteOf = (source: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial => {
  let material = matte.get(source);
  if (!material) {
    material = new THREE.MeshLambertMaterial({
      color: source.color,
      emissive: source.emissive,
      emissiveIntensity: source.emissiveIntensity,
      side: source.side,
    });
    matte.set(source, material);
  }
  return material;
};
