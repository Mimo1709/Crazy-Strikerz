import { BALL, FIELD, FIELD_SIZES, GOAL } from '../constants.ts';
import { clamp, vec3 } from '../math/vec3.ts';
import type { BallState, FieldSize, GameEvent } from '../state.ts';
import { collideSphereWithCapsule, type Segment } from './collisions.ts';

const HALF_GOAL = GOAL.width / 2;

/** The pitch for teams of this size (the bigger team counts when they differ). */
export const fieldForTeamSize = (players: number): FieldSize => {
  const size = clamp(Math.round(players), 1, 3) as keyof typeof FIELD_SIZES;
  return { ...FIELD_SIZES[size] };
};

export const halfLength = (field: FieldSize): number => field.length / 2;
export const halfWidth = (field: FieldSize): number => field.width / 2;

/** Side of a goal: +1 is the goal at +x (attacked by team 0), -1 the goal at -x. */
export type GoalSide = 1 | -1;

/** Both posts and the crossbar of a goal. */
export const goalFrame = (side: GoalSide, field: FieldSize): Segment[] => {
  const x = side * halfLength(field);
  return [
    { a: vec3(x, 0, -HALF_GOAL), b: vec3(x, GOAL.height, -HALF_GOAL) },
    { a: vec3(x, 0, HALF_GOAL), b: vec3(x, GOAL.height, HALF_GOAL) },
    { a: vec3(x, GOAL.height, -HALF_GOAL), b: vec3(x, GOAL.height, HALF_GOAL) },
  ];
};

/** True when a point at this width and height is in front of a goal opening. */
export const isInGoalMouth = (z: number, y: number): boolean => Math.abs(z) < HALF_GOAL && y < GOAL.height;

const bounce = (speed: number, restitution: number): number => -speed * restitution;

/**
 * Keeps the ball inside the arena: side walls, end walls, ceiling, goal nets, posts and crossbar.
 * The ball can only go past an end line through a goal mouth.
 */
export const collideBallWithField = (
  ball: BallState,
  field: FieldSize,
  dt: number,
  events: GameEvent[],
): void => {
  const HALF_LENGTH = halfLength(field);
  const HALF_WIDTH = halfWidth(field);
  const r = BALL.radius;
  const p = ball.position;
  const v = ball.velocity;
  let impact = 0;

  if (p.z > HALF_WIDTH - r) {
    p.z = HALF_WIDTH - r;
    if (v.z > 0) {
      impact = Math.max(impact, v.z);
      v.z = bounce(v.z, FIELD.wallRestitution);
    }
  } else if (p.z < -HALF_WIDTH + r) {
    p.z = -HALF_WIDTH + r;
    if (v.z < 0) {
      impact = Math.max(impact, -v.z);
      v.z = bounce(v.z, FIELD.wallRestitution);
    }
  }

  if (p.y > FIELD.ceiling - r) {
    p.y = FIELD.ceiling - r;
    if (v.y > 0) v.y = bounce(v.y, FIELD.wallRestitution);
  }

  const side: GoalSide = p.x >= 0 ? 1 : -1;
  const depthPastLine = side * p.x - HALF_LENGTH;

  if (depthPastLine <= 0) {
    // In front of the end wall: bounce unless the ball is heading into the goal mouth.
    if (side * p.x > HALF_LENGTH - r && !isInGoalMouth(p.z, p.y)) {
      p.x = side * (HALF_LENGTH - r);
      if (side * v.x > 0) {
        impact = Math.max(impact, Math.abs(v.x));
        v.x = bounce(v.x, FIELD.wallRestitution);
      }
    }
  } else {
    // Inside the goal: the nets absorb the ball.
    const keep = Math.max(0, 1 - GOAL.netDrag * dt);
    v.x *= keep;
    v.z *= keep;
    if (depthPastLine > GOAL.depth - r) {
      p.x = side * (HALF_LENGTH + GOAL.depth - r);
      if (side * v.x > 0) v.x = bounce(v.x, GOAL.netRestitution);
    }
    if (Math.abs(p.z) > HALF_GOAL - r) {
      const sign = Math.sign(p.z);
      p.z = sign * (HALF_GOAL - r);
      if (sign * v.z > 0) v.z = bounce(v.z, GOAL.netRestitution);
    }
    if (p.y > GOAL.height - r) {
      p.y = GOAL.height - r;
      if (v.y > 0) v.y = bounce(v.y, GOAL.netRestitution);
    }
  }

  for (const segment of [...goalFrame(1, field), ...goalFrame(-1, field)]) {
    const hit = collideSphereWithCapsule(ball, r, segment, GOAL.postRadius, GOAL.postRestitution);
    if (hit > BALL.audibleImpact) events.push({ type: 'post', speed: hit });
  }

  if (impact > BALL.audibleImpact) events.push({ type: 'bounce', speed: impact });
};
