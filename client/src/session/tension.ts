import { halfLength, type GameState } from '@crazy-strikerz/shared';

/** From this far of a goal, the supporters start to get up. */
const NEAR = 20;
/** The end of a close match keeps everybody on their feet. */
const LAST_SECONDS = 30;

/**
 * 0..1: how exciting the match is right now. The ball close to a goal (more when it flies toward it), and the last
 * seconds of a match nobody has won yet.
 */
export const tensionOf = (state: GameState): number => {
  const { match, ball, field } = state;
  if (match.phase !== 'playing') return 0;
  const side = ball.position.x >= 0 ? 1 : -1;
  const toGoal = Math.hypot(halfLength(field) - Math.abs(ball.position.x), ball.position.z);
  const near = Math.max(0, 1 - toGoal / NEAR);
  const rushing = Math.max(0, Math.min(1, (ball.velocity.x * side) / 22));
  const close = Math.abs(match.score[0] - match.score[1]) <= 1;
  const end = close ? Math.max(0, 1 - match.clock / LAST_SECONDS) * 0.55 : 0;
  return Math.min(1, near * (0.7 + rushing * 0.6) + end);
};
