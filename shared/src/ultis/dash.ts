import { BALL, PLAYER, ULTI } from '../constants.ts';
import { forwardFromYaw, rightFromYaw, vec3, type Vec3 } from '../math/vec3.ts';
import { halfLength, halfWidth } from '../physics/field.ts';
import { knockDownAround } from '../player/tackle.ts';
import type { GameState, PlayerId, PlayerState } from '../state.ts';

/** The zigzag keeps this far from the walls, so the ball never leaves the pitch. */
const MARGIN = 2;
/** The ball sits this far in front of the dashing player's feet. */
const BALL_AHEAD = 0.8;
/** Speed at which the ball is left just in front of the player when the dash lands: still at the foot. */
const LANDING_PUSH = 3;

const inside = (state: GameState, p: Vec3): Vec3 =>
  vec3(
    Math.max(-halfLength(state.field) + MARGIN, Math.min(halfLength(state.field) - MARGIN, p.x)),
    0,
    Math.max(-halfWidth(state.field) + MARGIN, Math.min(halfWidth(state.field) - MARGIN, p.z)),
  );

/**
 * Dribble éclair: the corners of the zigzag in front of the player, left, right, left…, then the landing point
 * straight ahead.
 */
export const startDash = (state: GameState, player: PlayerState): void => {
  const { distance, zigzags, width } = ULTI.flashDribble;
  const forward = forwardFromYaw(player.yaw);
  const right = rightFromYaw(player.yaw);
  const legs = zigzags + 1;
  const points = [vec3(player.position.x, 0, player.position.z)];
  for (let k = 1; k <= legs; k++) {
    const along = (distance * k) / legs;
    const across = k < legs ? (k % 2 === 1 ? -width : width) : 0;
    points.push(
      inside(
        state,
        vec3(
          player.position.x + forward.x * along + right.x * across,
          0,
          player.position.z + forward.z * along + right.z * across,
        ),
      ),
    );
  }
  state.dash = { playerId: player.id, points, travelled: 0, leg: 0 };
  state.ball.lastTouchedBy = player.id;
};

export const isDashing = (state: GameState, id: PlayerId): boolean => state.dash?.playerId === id;

/** The player runs the zigzag at full speed, the ball glued to the foot; at the end, control comes back. */
export const updateDash = (state: GameState, dt: number): void => {
  const dash = state.dash!;
  const player = state.players.find((p) => p.id === dash.playerId);
  if (!player) {
    state.dash = null;
    return;
  }
  dash.travelled += ULTI.flashDribble.speed * dt;

  // Find the leg being run and where on it.
  let left = dash.travelled;
  let leg = 0;
  for (; leg < dash.points.length - 1; leg++) {
    const a = dash.points[leg]!;
    const b = dash.points[leg + 1]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= length || leg === dash.points.length - 2) break;
    left -= length;
  }
  const a = dash.points[leg]!;
  const b = dash.points[leg + 1]!;
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const along = Math.min(1, left / length);
  const dir = vec3((b.x - a.x) / length, 0, (b.z - a.z) / length);
  if (leg > dash.leg) {
    state.events.push({ type: 'dash-turn', playerId: player.id });
    // Lightning strikes at the corner: the opponents close by are knocked down (never at the landing point).
    knockDownAround(state.players, state.events, a, player.team, player.id, ULTI.flashDribble.strike);
  }
  dash.leg = leg;

  player.position = vec3(a.x + (b.x - a.x) * along, 0, a.z + (b.z - a.z) * along);
  player.velocity = vec3(dir.x * ULTI.flashDribble.speed, 0, dir.z * ULTI.flashDribble.speed);
  player.yaw = Math.atan2(dir.z, dir.x);
  player.onGround = true;

  const ball = state.ball;
  ball.position = vec3(
    player.position.x + dir.x * BALL_AHEAD,
    BALL.radius,
    player.position.z + dir.z * BALL_AHEAD,
  );
  ball.velocity = { ...player.velocity };
  ball.onGround = true;
  ball.lastTouchedBy = player.id;

  if (along < 1 || leg < dash.points.length - 2) return;
  // Landed: the ball just in front, the player running on, the ulti over.
  state.dash = null;
  ball.velocity = vec3(dir.x * LANDING_PUSH, 0, dir.z * LANDING_PUSH);
  player.velocity = vec3(dir.x * PLAYER.walkSpeed, 0, dir.z * PLAYER.walkSpeed);
  player.ultiPhase = 'none';
  player.ultiTime = 0;
};
