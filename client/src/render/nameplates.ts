import * as THREE from 'three';
import type { PlayerId, Team, Vec3 } from '@crazy-strikerz/shared';
import { teamColor } from '../teams.ts';
import { h } from '../ui/components.ts';

/** Height of the name above the feet (metres): just over the head and its tuft. */
const ABOVE = 2.35;
/** Beyond this distance, names shrink to their smallest size. */
const FAR = 40;

/** Who a name belongs to, seen from the player at this computer. */
export type PlateKind = 'me' | 'ally' | 'opponent';

export interface Plate {
  id: PlayerId;
  name: string;
  team: Team;
  kind: PlateKind;
  /** Where the player is drawn (feet). */
  at: Vec3;
}

/**
 * The names over the players' heads, as HTML laid over the 3D view (always sharp, whatever the distance). The
 * player's own character gets a bouncing arrow in yellow; teammates their name in the team's colour with a
 * marker; opponents their name, outlined in their colour.
 */
export class Nameplates {
  readonly element = h('div', 'nameplates');
  private readonly nodes = new Map<PlayerId, { root: HTMLElement; label: HTMLElement; key: string }>();
  private readonly point = new THREE.Vector3();

  update(plates: readonly Plate[], camera: THREE.Camera, width: number, height: number): void {
    const present = new Set<PlayerId>();
    for (const plate of plates) {
      present.add(plate.id);
      const node = this.node(plate);
      this.point.set(plate.at.x, plate.at.y + ABOVE, plate.at.z).project(camera);
      // Behind the camera, or off screen: hidden.
      const visible = this.point.z < 1 && Math.abs(this.point.x) < 1.1 && Math.abs(this.point.y) < 1.1;
      node.root.style.display = visible ? '' : 'none';
      if (!visible) continue;
      const distance = camera.position.distanceTo(new THREE.Vector3(plate.at.x, plate.at.y, plate.at.z));
      const scale = 1 - 0.45 * Math.min(1, distance / FAR);
      const x = ((this.point.x + 1) / 2) * width;
      const y = ((1 - this.point.y) / 2) * height;
      node.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
    }
    for (const [id, node] of this.nodes)
      if (!present.has(id)) {
        node.root.remove();
        this.nodes.delete(id);
      }
  }

  clear(): void {
    this.element.replaceChildren();
    this.nodes.clear();
  }

  private node(plate: Plate) {
    const key = `${plate.name}|${plate.kind}|${teamColor(plate.team)}`;
    const existing = this.nodes.get(plate.id);
    if (existing && existing.key === key) return existing;
    existing?.root.remove();
    const label = h('span', 'plate-name', plate.kind === 'me' ? 'Toi' : plate.name);
    const root = h(
      'div',
      `plate ${plate.kind}`,
      ...(plate.kind === 'ally' ? [h('span', 'plate-mark', '▲')] : []),
      label,
      ...(plate.kind === 'me' ? [h('span', 'plate-arrow', '▼')] : []),
    );
    root.style.setProperty('--team', teamColor(plate.team));
    this.element.append(root);
    const created = { root, label, key };
    this.nodes.set(plate.id, created);
    return created;
  }
}
