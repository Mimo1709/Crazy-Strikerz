import * as THREE from 'three';
import {
  canReachBall,
  computeKickVelocity,
  kickPowerRatio,
  predictBallPath,
  type BallState,
  type FieldSize,
  type PlayerInput,
  type PlayerState,
} from '@crazy-strikerz/shared';

const PREVIEW_SECONDS = 1.6;
/** One dot every few ticks: seen from behind, dots show depth far better than a thin line. */
const TICKS_PER_DOT = 3;
const MAX_DOTS = 64;
const WEAK = new THREE.Color('#fff35c');
const STRONG = new THREE.Color('#ff3b3b');

/**
 * While the kick is charging, shows the exact path the ball will take (same physics as the game)
 * and where it lands. The colour goes from yellow to red with the power; it is faded when the
 * ball is out of reach.
 */
export class TrajectoryLine {
  readonly group = new THREE.Group();
  private readonly dots: THREE.InstancedMesh;
  // Drawn over everything: seen from behind, the path passes right behind the player's head.
  private readonly dotMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false });
  private readonly landing: THREE.Mesh;
  private readonly landingMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: false,
  });
  private readonly matrix = new THREE.Matrix4();

  constructor() {
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), this.dotMaterial, MAX_DOTS);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 10;
    this.landing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.6, 24), this.landingMaterial);
    this.landing.rotation.x = -Math.PI / 2;
    this.landing.renderOrder = 10;
    this.group.add(this.dots, this.landing);
    this.group.visible = false;
  }

  update(player: PlayerState | undefined, ball: BallState, input: PlayerInput, field: FieldSize): void {
    if (!player || player.kickCharge === null) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const velocity = computeKickVelocity(player.kickCharge, input.aimYaw, input.aimPitch);
    const { points, landing } = predictBallPath(ball.position, velocity, field, PREVIEW_SECONDS);
    let count = 0;
    for (let i = TICKS_PER_DOT - 1; i < points.length && count < MAX_DOTS; i += TICKS_PER_DOT) {
      const p = points[i]!;
      this.matrix.makeTranslation(p.x, p.y, p.z);
      this.dots.setMatrixAt(count++, this.matrix);
    }
    this.dots.count = count;
    this.dots.instanceMatrix.needsUpdate = true;

    const color = WEAK.clone().lerp(STRONG, kickPowerRatio(player.kickCharge));
    const opacity = canReachBall(player, ball) ? 1 : 0.35;
    this.dotMaterial.color.copy(color);
    this.dotMaterial.opacity = opacity;
    this.landingMaterial.color.copy(color);
    this.landingMaterial.opacity = opacity;

    this.landing.visible = landing !== null;
    if (landing) this.landing.position.set(landing.x, 0.03, landing.z);
  }
}
