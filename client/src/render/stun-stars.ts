import * as THREE from 'three';

const COUNT = 4;
const RADIUS = 0.42;

const starShape = (outer: number, inner: number): THREE.Shape => {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
};

/** Cartoon stars spinning around the head of a knocked-down player. */
export class StunStars {
  readonly group = new THREE.Group();
  private readonly stars: THREE.Mesh[] = [];

  constructor() {
    const geometry = new THREE.ExtrudeGeometry(starShape(0.13, 0.06), { depth: 0.04, bevelEnabled: false });
    geometry.center();
    const colors = ['#ffe14d', '#ffb703', '#fff59d', '#ffd23f'];
    for (let i = 0; i < COUNT; i++) {
      const star = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }),
      );
      this.stars.push(star);
      this.group.add(star);
    }
    this.group.visible = false;
  }

  /** `head` is the position of the head in the parent's space. */
  update(visible: boolean, head: THREE.Vector3, time: number): void {
    this.group.visible = visible;
    if (!visible) return;
    this.group.position.copy(head).add(new THREE.Vector3(0, 0.45, 0));
    this.stars.forEach((star, i) => {
      const angle = time * 4 + (i / COUNT) * Math.PI * 2;
      star.position.set(Math.cos(angle) * RADIUS, Math.sin(time * 6 + i) * 0.05, Math.sin(angle) * RADIUS);
      star.rotation.set(0, -angle, time * 5);
    });
  }
}
