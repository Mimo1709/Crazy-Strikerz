import * as THREE from 'three';
import { BALL, type Vec3 } from '@crazy-strikerz/shared';
import { model } from './models.ts';

/** A white ring drawn on a canvas: shown through everything so the ball is never lost behind a player. */
const outlineTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(32, 32, 27, 0, Math.PI * 2);
  ctx.stroke();
  return new THREE.CanvasTexture(canvas);
};

/**
 * A leather football that rolls with its speed, a ground marker to judge its height,
 * and a ring visible through the players (the camera is behind the player, who often hides the ball).
 */
export class BallView {
  readonly group = new THREE.Group();
  private readonly ball: THREE.Group;
  private readonly marker: THREE.Mesh;
  private readonly outline: THREE.Sprite;
  private readonly axis = new THREE.Vector3();
  private readonly spin = new THREE.Quaternion();
  /** Squash and stretch, along the direction the ball flies (the ball rolls inside it). */
  private readonly stretch = new THREE.Group();
  private readonly along = new THREE.Vector3();
  private readonly toLocal = new THREE.Quaternion();
  /** Spring of the impact squash: negative flattens the ball against the foot. */
  private squash = 0;
  private squashSpeed = 0;

  constructor() {
    // The leather ball of scripts/blender: 12 pentagons, 20 hexagons, real seams.
    this.ball = model('Ball', (_, source) => source);

    this.marker = new THREE.Mesh(
      new THREE.CircleGeometry(BALL.radius * 1.1, 20),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.marker.rotation.x = -Math.PI / 2;

    this.outline = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: outlineTexture(), depthTest: false, transparent: true, opacity: 0.8 }),
    );
    this.outline.scale.setScalar(BALL.radius * 2.6);
    this.outline.renderOrder = 10;
    this.stretch.add(this.ball);
    this.group.add(this.stretch, this.marker, this.outline);
  }

  update(position: Vec3, velocity: Vec3, dt: number): void {
    this.stretch.position.set(position.x, position.y, position.z);
    this.outline.position.copy(this.stretch.position);
    this.updateStretch(velocity, dt);

    // Rolling: rotate around the horizontal axis perpendicular to the movement.
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed > 0.01) {
      // The ball rolls inside the stretch group: the axis is turned into that group's frame.
      this.axis
        .set(velocity.z, 0, -velocity.x)
        .normalize()
        .applyQuaternion(this.toLocal.copy(this.stretch.quaternion).invert());
      this.spin.setFromAxisAngle(this.axis, (speed * dt) / BALL.radius);
      this.ball.quaternion.premultiply(this.spin);
    }

    // The marker shrinks and fades when the ball is high, which makes lobs readable.
    const height = position.y - BALL.radius;
    this.marker.position.set(position.x, 0.02, position.z);
    this.marker.scale.setScalar(Math.max(0.4, 1 - height * 0.08));
    (this.marker.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.3 - height * 0.03);
  }

  /** A kick or a header: the ball flattens for an instant, then springs back (0..1). */
  punch(amount: number): void {
    this.squashSpeed -= amount * 30;
  }

  /** Stretched along its flight when fast (a cartoon speed blur), squashed on impacts; same volume. */
  private updateStretch(velocity: Vec3, dt: number): void {
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    this.squashSpeed += (-this.squash * 320 - this.squashSpeed * 16) * dt;
    this.squash = Math.max(-0.45, Math.min(0.45, this.squash + this.squashSpeed * dt));
    const s = Math.min(0.35, speed / 90) + this.squash;
    if (speed > 0.5) {
      this.along.set(velocity.x, velocity.y, velocity.z).divideScalar(speed);
      this.stretch.quaternion.setFromUnitVectors(X_AXIS, this.along);
    }
    const wide = 1 / Math.sqrt(1 + s);
    this.stretch.scale.set(1 + s, wide, wide);
  }
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
