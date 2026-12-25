import * as THREE from 'three';
import { directionFromAngles, forwardFromYaw, type Vec3 } from '@crazy-strikerz/shared';

const DISTANCE = 6.5;
const HEIGHT = 3.2;
const LOOK_AHEAD = 8;
const LOOK_HEIGHT = 1.2;
/** The camera body never orbits higher or lower than this pitch: looking up only tilts the view. */
const MIN_ORBIT_PITCH = -0.45;
const MAX_ORBIT_PITCH = -0.05;

/**
 * Third-person camera, high behind the player so the ball at their feet stays visible.
 * The centre of the screen is where shots go: looking up tilts the view (lob) without
 * dropping the camera to the ground.
 */
export class ThirdPersonCamera {
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
  /** The point the camera looks at (set by `follow`), so a cinematic can blend from it. */
  readonly target = new THREE.Vector3();

  follow(feet: Vec3, yaw: number, pitch: number): void {
    const orbitPitch = Math.min(MAX_ORBIT_PITCH, Math.max(MIN_ORBIT_PITCH, pitch));
    const back = forwardFromYaw(yaw);
    const raise = (orbitPitch - MIN_ORBIT_PITCH) * 1.5;
    this.camera.position.set(feet.x - back.x * DISTANCE, feet.y + HEIGHT - raise, feet.z - back.z * DISTANCE);

    const look = directionFromAngles(yaw, pitch);
    this.target.set(feet.x, feet.y + LOOK_HEIGHT, feet.z);
    this.target.addScaledVector(new THREE.Vector3(look.x, look.y, look.z), LOOK_AHEAD);
    this.camera.lookAt(this.target);
  }
}
