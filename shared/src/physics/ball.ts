import { BALL } from '../constants.ts';
import { lengthXZ, vec3 } from '../math/vec3.ts';
import type { BallState, FieldSize, GameEvent } from '../state.ts';
import { collideBallWithField } from './field.ts';

export const createBall = (): BallState => ({
  position: vec3(0, BALL.radius, 0),
  velocity: vec3(),
  onGround: true,
  lastTouchedBy: null,
  lastKickedBy: null,
  fireTime: 0,
  rocket: null,
});

/** Gravity, drag, rolling friction and bounces on the grass. */
export const integrateBall = (ball: BallState, dt: number, events: GameEvent[]): void => {
  const p = ball.position;
  const v = ball.velocity;

  v.y -= BALL.gravity * dt;

  if (ball.onGround) {
    const speed = lengthXZ(v);
    if (speed > 0) {
      const slowed = Math.max(0, speed * (1 - BALL.rollingDrag * dt) - BALL.rollingFriction * dt);
      v.x *= slowed / speed;
      v.z *= slowed / speed;
    }
  } else {
    const keep = 1 - BALL.airDrag * dt;
    v.x *= keep;
    v.y *= keep;
    v.z *= keep;
  }

  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;

  if (p.y <= BALL.radius) {
    p.y = BALL.radius;
    const impact = -v.y;
    if (impact > BALL.bounceThreshold) {
      v.y = impact * BALL.groundRestitution;
      ball.onGround = false;
      if (impact > BALL.audibleImpact) events.push({ type: 'bounce', speed: impact });
    } else {
      v.y = 0;
      ball.onGround = true;
    }
  } else {
    ball.onGround = false;
  }
};

/** One full physics tick of the ball alone: movement, then the arena. */
export const stepBall = (ball: BallState, field: FieldSize, dt: number, events: GameEvent[]): void => {
  integrateBall(ball, dt, events);
  collideBallWithField(ball, field, dt, events);
};
