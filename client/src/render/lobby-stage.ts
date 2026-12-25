import * as THREE from 'three';
import { createGame, vec3, type KitId, type PlayerState, type Vec3 } from '@crazy-strikerz/shared';
import { lookOf, PlayerView } from './player-view.ts';

/** The three places of the lobby: the player in the middle, in front; friends on each side, a step behind. */
export const SLOT_POSITIONS: readonly Vec3[] = [vec3(0, 0, 0), vec3(-0.6, 0, 1.75), vec3(-0.6, 0, -1.75)];
/** The camera never moves: in front of the group, at chest height, the player in the middle of the screen. */
const CAMERA_AT = new THREE.Vector3(4.4, 1.3, 0);
const LOOK_AT = new THREE.Vector3(0, 1.0, 0);
/** Height of a character, to size the empty places like one. */
const BODY = 1.95;
const SHIRTS = [10, 7, 9];

/**
 * The lobby, like in Fortnite or Valorant: the player's character in the middle of the pitch, on a glowing
 * round stage, and the friends of the group standing next to them. Empty places get a "+" button (HTML, placed
 * by the game over `slotScreenPosition`).
 */
export class LobbyStage {
  readonly group = new THREE.Group();
  private readonly views: (PlayerView | null)[] = [null, null, null];
  private readonly ids: (string | null)[] = [null, null, null];
  private readonly kits: (KitId | null)[] = [null, null, null];
  private readonly states: PlayerState[];
  private readonly rings: THREE.Mesh[] = [];
  private time = 0;
  private readonly pointer = vec3(3.4, 1.35, 0);

  constructor() {
    // The characters look at the pointer, wherever it is on the screen.
    if (typeof window !== 'undefined')
      window.addEventListener('pointermove', (e) => {
        this.pointer.z = -(e.clientX / window.innerWidth - 0.5) * 4.6;
        this.pointer.y = 1.35 - (e.clientY / window.innerHeight - 0.5) * 2.4;
      });
    // One round stage under the whole group.
    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(2.75, 2.95, 0.16, 56),
      new THREE.MeshStandardMaterial({ color: '#3f7ff0', roughness: 0.5 }),
    );
    stage.position.set(-0.4, 0.04, 0);
    stage.receiveShadow = true;
    this.group.add(stage);
    // Real player states (standing, facing the camera), only to drive the idle animation.
    this.states = createGame({
      players: SLOT_POSITIONS.map((_, i) => ({ id: `slot-${i}`, team: 0 as const })),
    }).players;
    SLOT_POSITIONS.forEach((at, i) => {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.8, 0.85, 0.06, 32),
        new THREE.MeshStandardMaterial({
          color: i === 0 ? '#ffc21f' : '#8fc0ff',
          emissive: i === 0 ? '#8a5a00' : '#2a5fc0',
          emissiveIntensity: 0.3,
          roughness: 0.8,
          transparent: true,
          opacity: 0.9,
        }),
      );
      ring.position.set(at.x, 0.14, at.z);
      ring.receiveShadow = true;
      this.rings.push(ring);
      this.group.add(ring);
    });
  }

  /**
   * Who stands in each place (null: empty). A newcomer jumps for joy when they arrive.
   */
  setMembers(members: readonly ({ id: string; name: string; kit: KitId } | null)[]): void {
    for (let i = 0; i < SLOT_POSITIONS.length; i++) {
      const member = members[i] ?? null;
      if ((member ? `${member.id}|${member.name}` : null) === this.ids[i] && member?.kit === this.kits[i])
        continue;
      const old = this.views[i];
      if (old) this.group.remove(old.root);
      this.views[i] = null;
      this.ids[i] = member ? `${member.id}|${member.name}` : null;
      this.kits[i] = member?.kit ?? null;
      if (!member) continue;
      const view = new PlayerView(0, SHIRTS[i], member.kit, lookOf(member.name));
      this.group.add(view.root);
      this.views[i] = view;
      if (i > 0) view.celebrate('spin');
    }
    this.rings.forEach((ring, i) => {
      (ring.material as THREE.MeshStandardMaterial).opacity = this.views[i] ? 0.9 : 0.4;
    });
  }

  /** The characters breathe, look around a little, and the stage glows. */
  update(dt: number): void {
    this.time += dt;
    this.views.forEach((view, i) => {
      if (!view) return;
      const state = this.states[i]!;
      // Facing the camera, the friends turned a little toward the middle; a slight look around now and then.
      const toward = i === 1 ? -0.25 : i === 2 ? 0.25 : 0;
      state.yaw = toward + Math.sin(this.time * 0.4 + i * 2) * 0.08;
      state.velocity = vec3();
      state.onGround = true;
      view.update(state, SLOT_POSITIONS[i]!, dt, this.pointer);
    });
    this.rings.forEach((ring, i) => {
      (ring.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.3 + 0.05 * Math.sin(this.time * 1.5 + i);
    });
  }

  /** The lobby's camera, fixed: in front of the group, the player in the middle. */
  placeCamera(camera: THREE.PerspectiveCamera): void {
    camera.position.copy(CAMERA_AT);
    camera.lookAt(LOOK_AT);
  }

  /**
   * Where a place is on screen (pixels): its head (for the name), its feet, and the height of a body there (to
   * size the "+" of an empty place like a character). Null when off screen.
   */
  slotOnScreen(
    slot: number,
    camera: THREE.Camera,
    width: number,
    height: number,
  ): { x: number; head: number; feet: number } | null {
    const at = SLOT_POSITIONS[slot]!;
    const toScreen = (y: number) => new THREE.Vector3(at.x, y, at.z).project(camera);
    const head = toScreen(BODY + 0.15);
    const feet = toScreen(0.1);
    if (head.z > 1) return null;
    return {
      x: ((head.x + 1) / 2) * width,
      head: ((1 - head.y) / 2) * height,
      feet: ((1 - feet.y) / 2) * height,
    };
  }
}
