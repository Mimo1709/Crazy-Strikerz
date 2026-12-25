import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GOAL, halfLength, halfWidth, type FieldSize } from '@crazy-strikerz/shared';
import type { Theme } from './themes.ts';

const GLASS_HEIGHT = 4;
const BOARD_HEIGHT = 0.95;

/** Made-up sponsors: no real brand in the game. */
const SPONSORS: [text: string, background: string, ink: string][] = [
  ['CRAZY STRIKERZ', '#ffcf3f', '#241d4a'],
  ['GOOFY COLA', '#ff4d5e', '#ffffff'],
  ['CRAMPON+', '#1d1a33', '#7df0c5'],
  ['PIZZA RONDELLE', '#2fbf71', '#fff6d8'],
  ['BALLON D’OR...ANGE', '#ff8c32', '#ffffff'],
  ['WIFI DU VOISIN', '#3d7bff', '#ffffff'],
  ['TACLE & FILS', '#ffffff', '#e0468f'],
  ['MÉMÉ SPORT', '#9b5de5', '#ffe066'],
];

const boardTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  const panel = 512;
  canvas.width = panel * SPONSORS.length;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  SPONSORS.forEach(([text, background, ink], i) => {
    ctx.fillStyle = background;
    ctx.fillRect(i * panel, 0, panel, 80);
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.14;
    for (let k = 0; k < 9; k++) {
      ctx.beginPath();
      ctx.moveTo(i * panel + k * 64 - 20, 80);
      ctx.lineTo(i * panel + k * 64 + 12, 0);
      ctx.lineTo(i * panel + k * 64 + 36, 0);
      ctx.lineTo(i * panel + k * 64 + 4, 80);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = "900 52px 'Epi Rounded', 'Arial Black', sans-serif";
    ctx.fillText(text, (i + 0.5) * panel, 43, panel - 40);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
};

/** Everything that shares a material becomes a single mesh: many posts and rails, one draw. */
export const mergeByMaterial = (source: THREE.Group): THREE.Group => {
  source.updateMatrixWorld(true);
  const parts = new Map<
    THREE.Material,
    { geometries: THREE.BufferGeometry[]; cast: boolean; receive: boolean }
  >();
  source.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const material = object.material as THREE.Material;
    const part = parts.get(material) ?? { geometries: [], cast: false, receive: false };
    const plain = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    part.geometries.push(plain.applyMatrix4(object.matrixWorld));
    part.cast ||= object.castShadow;
    part.receive ||= object.receiveShadow;
    parts.set(material, part);
    object.geometry.dispose();
  });
  const merged = new THREE.Group();
  for (const [material, { geometries, cast, receive }] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    merged.add(mesh);
  }
  return merged;
};

/** The advertising boards, the glass above them with its posts, all around the pitch. */
export const buildWalls = (field: FieldSize, theme: Theme): THREE.Group => {
  const group = new THREE.Group();
  const L = halfLength(field);
  const W = halfWidth(field);
  const t = 0.28;
  const ads = boardTexture();
  const plain = new THREE.MeshLambertMaterial({ color: theme.board });
  const top = new THREE.MeshLambertMaterial({ color: theme.boardTop });
  const metal = new THREE.MeshLambertMaterial({ color: '#e8edf7' });
  const glass = new THREE.MeshLambertMaterial({
    color: '#d9f1ff',
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const adverts = new THREE.MeshLambertMaterial({
    map: ads,
    emissiveMap: ads,
    emissive: '#ffffff',
    emissiveIntensity: 0.12,
  });
  let offset = 0;

  /** One stretch of wall, `length` long, its middle at (x, z), turned by `angle` (its front looks at the pitch). */
  const wall = (length: number, x: number, z: number, angle: number) => {
    const section = new THREE.Group();
    section.position.set(x, 0, z);
    section.rotation.y = angle;
    const front = new THREE.PlaneGeometry(length, BOARD_HEIGHT - 0.1);
    // 6 metres per advert, following on from one wall to the next.
    const uv = front.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, offset + (uv.getX(i) * length) / (6 * SPONSORS.length));
    offset += length / (6 * SPONSORS.length);
    const advert = new THREE.Mesh(front, adverts);
    advert.position.set(0, BOARD_HEIGHT / 2, 0.012);
    advert.receiveShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(length, BOARD_HEIGHT, t), plain);
    back.position.set(0, BOARD_HEIGHT / 2, -t / 2);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(length + 0.02, 0.1, t + 0.12), top);
    cap.position.set(0, BOARD_HEIGHT, -t / 2);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(length, 0.08, 0.06), top);
    foot.position.set(0, 0.04, 0.03);
    const height = GLASS_HEIGHT - BOARD_HEIGHT;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(length, height), glass);
    pane.position.set(0, BOARD_HEIGHT + height / 2, -t / 2);
    section.add(advert, back, cap, foot, pane);
    const posts = Math.max(1, Math.round(length / 5));
    for (let i = 0; i <= posts; i++) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, height, 6), metal);
      post.position.set(-length / 2 + (length / posts) * i, BOARD_HEIGHT + height / 2, -t / 2);
      section.add(post);
    }
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, length, 6), metal);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, GLASS_HEIGHT, -t / 2);
    section.add(rail);
    group.add(section);
  };

  wall(field.length, 0, -W, 0);
  wall(field.length, 0, W, Math.PI);
  const side = W - GOAL.width / 2;
  const middle = GOAL.width / 2 + side / 2;
  for (const s of [-1, 1]) {
    const angle = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    wall(side, s * L, middle, angle);
    wall(side, s * L, -middle, angle);
    // Above the crossbar.
    const above = GLASS_HEIGHT - GOAL.height;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(GOAL.width, above), glass);
    pane.rotation.y = angle;
    pane.position.set(s * (L + t / 2), GOAL.height + above / 2, 0);
    group.add(pane);
  }
  return mergeByMaterial(group);
};

/** A white grid on a transparent tile, for the nets. */
const netTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 6;
  // A diamond mesh.
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(64, 64);
  ctx.moveTo(64, 0);
  ctx.lineTo(0, 64);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
};

/** A goal: rounded posts, a sloping net that bulges when the ball comes in. */
export class GoalView {
  readonly group = new THREE.Group();
  private readonly net: THREE.Mesh;
  private readonly rest: Float32Array;
  private shake = 0;
  private time = 0;
  private hit = { y: 1, z: 0 };

  constructor(
    private readonly side: 1 | -1,
    field: FieldSize,
    accent: string,
  ) {
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28 });
    const colour = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4 });
    const r = GOAL.postRadius;
    const x = side * halfLength(field);
    const half = GOAL.width / 2;
    const tube = (from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, from.distanceTo(to), 4, 10), material);
      mesh.position.copy(from).add(to).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      mesh.castShadow = true;
      this.group.add(mesh);
    };
    const v = (dx: number, y: number, z: number) => new THREE.Vector3(x + side * dx, y, z);
    tube(v(0, GOAL.height, -half), v(0, GOAL.height, half), r, white);
    for (const z of [-half, half]) {
      tube(v(0, 0, z), v(0, GOAL.height, z), r, white);
      tube(v(0, 0.1, z), v(0, 0.55, z), r * 1.18, colour);
      // The frame that holds the net.
      tube(v(0, GOAL.height, z), v(0.75, GOAL.height, z), 0.045, white);
      tube(v(0.75, GOAL.height, z), v(GOAL.depth, 0.05, z), 0.045, white);
      tube(v(0, 0.05, z), v(GOAL.depth, 0.05, z), 0.045, white);
    }
    tube(v(0.75, GOAL.height, -half), v(0.75, GOAL.height, half), 0.045, white);
    tube(v(GOAL.depth, 0.05, -half), v(GOAL.depth, 0.05, half), 0.045, white);

    // The net: the profile goes over the top, down the back; the two sides close it.
    const profile = [
      [0, GOAL.height],
      [0.75, GOAL.height],
      [0.95, GOAL.height * 0.8],
      [1.2, GOAL.height * 0.55],
      [1.5, GOAL.height * 0.28],
      [GOAL.depth, 0.04],
    ] as const;
    const across = 16;
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    let along = 0;
    profile.forEach(([dx, y], j) => {
      if (j) along += Math.hypot(dx - profile[j - 1]![0], y - profile[j - 1]![1]);
      for (let i = 0; i <= across; i++) {
        const z = -half + (i / across) * GOAL.width;
        positions.push(x + side * dx, y, z);
        uvs.push(z / 0.24, along / 0.24);
        if (j && i) {
          const a = (j - 1) * (across + 1) + i - 1;
          const b = j * (across + 1) + i - 1;
          index.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    });
    for (const z of [-half, half]) {
      const start = positions.length / 3;
      for (const [dx, y] of [
        [0, GOAL.height],
        [0.75, GOAL.height],
        [GOAL.depth, 0.04],
        [0, 0.04],
      ] as const) {
        positions.push(x + side * dx, y, z);
        uvs.push(dx / 0.24, y / 0.24);
      }
      index.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    this.rest = new Float32Array(positions);
    this.net = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        map: netTexture(),
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.group.add(this.net);
  }

  /** The ball hits the net there. */
  ripple(y: number, z: number): void {
    this.shake = 1;
    this.time = 0;
    this.hit = { y, z };
  }

  update(dt: number): void {
    if (this.shake <= 0) return;
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 0.8);
    const at = this.net.geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const y = this.rest[i * 3 + 1]!;
      const z = this.rest[i * 3 + 2]!;
      const away = Math.hypot(y - this.hit.y, z - this.hit.z);
      // Only the back and the roof bulge.
      const free = i < 17 || i >= 16 * 6 ? 0 : 1;
      const wave = Math.cos(this.time * 16 - away * 1.6) * this.shake * this.shake;
      at.setX(i, this.rest[i * 3]! + this.side * free * wave * 0.5 * Math.exp(-away * 0.55));
    }
    at.needsUpdate = true;
  }
}
