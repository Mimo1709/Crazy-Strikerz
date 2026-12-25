import { BALL } from '../constants.ts';
import { halfLength } from '../physics/field.ts';
import type { BallState, FieldSize, Team } from '../state.ts';

/**
 * A goal counts once the whole ball has crossed the goal line.
 * Returns the team that scores: team 0 attacks the +x goal, team 1 the -x goal.
 */
export const detectGoal = (ball: BallState, field: FieldSize): Team | null => {
  if (ball.position.x - BALL.radius > halfLength(field)) return 0;
  if (ball.position.x + BALL.radius < -halfLength(field)) return 1;
  return null;
};
