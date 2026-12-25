import { BALL, DT } from '../constants.ts';
import { clone, type Vec3 } from '../math/vec3.ts';
import { stepBall } from '../physics/ball.ts';
import type { BallState, FieldSize, GameEvent } from '../state.ts';

export interface PredictedPath {
  /** One point per tick, starting after the kick. */
  points: Vec3[];
  /** Where the ball first touches the grass, or null if it never does within the duration. */
  landing: Vec3 | null;
}

/**
 * Runs the real ball physics ahead of time (without players) to draw the shot preview.
 * Because it uses the same code as the match, the line shows exactly where the ball will go.
 */
export const predictBallPath = (
  start: Vec3,
  velocity: Vec3,
  field: FieldSize,
  duration = 2,
  maxBounces = 1,
): PredictedPath => {
  const ball: BallState = {
    position: clone(start),
    velocity: clone(velocity),
    onGround: false,
    lastTouchedBy: null,
    lastKickedBy: null,
    fireTime: 0,
    rocket: null,
  };
  const ignored: GameEvent[] = [];
  const points: Vec3[] = [];
  let landing: Vec3 | null = null;
  let bounces = 0;
  let wasInAir = start.y > BALL.radius + 1e-3 || velocity.y > 0;

  for (let t = 0; t < duration; t += DT) {
    stepBall(ball, field, DT, ignored);
    points.push(clone(ball.position));
    const touchingGrass = ball.position.y <= BALL.radius + 1e-3;
    if (touchingGrass && wasInAir) {
      landing ??= clone(ball.position);
      bounces += 1;
      if (bounces > maxBounces) break;
    }
    wasInAir = !touchingGrass;
  }
  return { points, landing };
};
