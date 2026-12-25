import { BALL, PLAYER, ULTI } from '../constants.ts';
import type { Inputs } from '../simulation.ts';
import { add, forwardFromYaw, rightFromYaw, scale, vec3, type Vec3 } from '../math/vec3.ts';
import { closestPointOnSegment } from '../physics/collisions.ts';
import { isStunned } from '../player/tackle.ts';
import type { BallState, GameEvent, GameState, PlayerState, Wall } from '../state.ts';
import { canCounter, startClash } from './clash.ts';
import { launchRocket } from './fire-shot.ts';
import { startDash } from './dash.ts';
import { gaugeFull, ULTI_DURATION } from './ulti.ts';

/** A team only runs one ulti at a time (warning included). */
export const teamUltiRunning = (state: GameState, team: PlayerState['team']): boolean =>
  state.players.some((p) => p.team === team && p.ultiPhase !== 'none');

export const canTriggerUlti = (state: GameState, player: PlayerState): boolean =>
  state.ultis &&
  player.ulti !== null &&
  gaugeFull(player) &&
  state.match.phase === 'playing' &&
  state.clash === null &&
  state.ball.rocket === null &&
  !isStunned(player) &&
  !teamUltiRunning(state, player.team) &&
  state.dash === null &&
  (!needsBall(player) || ballInReach(state, player));

/** The Frappe de feu and the Dribble éclair are done with the ball. */
export const needsBall = (player: PlayerState): boolean =>
  player.ulti === 'fire-shot' || player.ulti === 'flash-dribble';

/**
 * Those ultis need the ball close by (generously: a few metres) when the button is pressed. Once announced, they
 * go off even if the ball rolled a bit further meanwhile.
 */
export const ballInReach = (state: GameState, player: PlayerState): boolean =>
  Math.hypot(state.ball.position.x - player.position.x, state.ball.position.z - player.position.z) <=
  (player.ulti === 'flash-dribble' ? ULTI.flashDribble.reach : ULTI.fireShot.reach);

const endUlti = (player: PlayerState): void => {
  player.ultiPhase = 'none';
  player.ultiTime = 0;
};

/** The warning is over: the effect starts, and the gauge is spent. */
const startUlti = (state: GameState, player: PlayerState): void => {
  const kind = player.ulti!;
  player.ultiPhase = 'active';
  player.ultiTime = ULTI_DURATION[kind];
  player.gauge = 0;
  state.events.push({ type: 'ulti', playerId: player.id, kind, team: player.team });

  const forward = forwardFromYaw(player.yaw);
  if (kind === 'fire-shot') {
    launchRocket(state, player);
  } else if (kind === 'flash-dribble') {
    startDash(state, player);
  } else if (kind === 'wall') {
    const centre = add(player.position, scale(forward, ULTI.wall.distance));
    const side = scale(rightFromYaw(player.yaw), ULTI.wall.width / 2);
    state.walls.push({
      a: vec3(centre.x - side.x, 0, centre.z - side.z),
      b: vec3(centre.x + side.x, 0, centre.z + side.z),
      team: player.team,
      timeLeft: ULTI.wall.duration,
    });
  }
};

/**
 * Press, 0.5 s warning, effect, end. A tackle during the warning cancels it; an opponent close by with their ulti
 * ready can counter an offensive one with a clash (see `startClash`).
 */
export const updateUltis = (state: GameState, inputs: Inputs, dt: number): void => {
  for (const player of state.players) {
    const held = inputs[player.id]?.ulti === true;
    const pressed = held && !player.ultiHeld;
    player.ultiHeld = held;

    if (player.ultiPhase === 'none') {
      // Pressed during the warning of an opponent's offensive ulti, right next to them: a counter, the clash.
      const countered = pressed ? state.players.find((other) => canCounter(state, other, player)) : undefined;
      if (countered) {
        startClash(state, countered, player);
        return;
      }
      if (!pressed || !canTriggerUlti(state, player)) continue;
      player.ultiPhase = 'windup';
      player.ultiTime = ULTI.windup;
      state.events.push({ type: 'ulti-windup', playerId: player.id, kind: player.ulti! });
    } else if (player.ultiPhase === 'windup') {
      if (isStunned(player)) {
        endUlti(player);
        player.gauge = ULTI.gaugeMax * ULTI.cancelRefund;
        state.events.push({ type: 'ulti-cancel', playerId: player.id });
        continue;
      }
      player.ultiTime -= dt;
      if (player.ultiTime <= 0) startUlti(state, player);
    } else {
      player.ultiTime -= dt;
      if (player.ultiTime <= 0) endUlti(player);
    }
  }
};

/**
 * Pushes a round body (ball or player) out of a wall. Returns the speed of the impact.
 * `restitution` 0 just stops the body against the wall.
 */
const pushOutOfWall = (
  position: Vec3,
  velocity: Vec3,
  radius: number,
  wall: Wall,
  restitution: number,
): number => {
  if (position.y - radius > ULTI.wall.height) return 0;
  const closest = closestPointOnSegment(vec3(position.x, 0, position.z), wall);
  const dx = position.x - closest.x;
  const dz = position.z - closest.z;
  const distance = Math.hypot(dx, dz);
  const min = radius + ULTI.wall.thickness / 2;
  if (distance >= min) return 0;
  // Exactly on the wall line: push out on the side the wall faces.
  const along = vec3(wall.b.x - wall.a.x, 0, wall.b.z - wall.a.z);
  const nx = distance === 0 ? -along.z / (Math.hypot(along.x, along.z) || 1) : dx / distance;
  const nz = distance === 0 ? along.x / (Math.hypot(along.x, along.z) || 1) : dz / distance;
  position.x = closest.x + nx * min;
  position.z = closest.z + nz * min;
  const approach = velocity.x * nx + velocity.z * nz;
  if (approach >= 0) return 0;
  velocity.x -= (1 + restitution) * approach * nx;
  velocity.z -= (1 + restitution) * approach * nz;
  return -approach;
};

/** Walls stop every player, allies included (the counter of the Mur). */
export const blockPlayerWithWalls = (player: PlayerState, walls: readonly Wall[]): void => {
  for (const wall of walls) pushOutOfWall(player.position, player.velocity, PLAYER.radius, wall, 0);
};

export const bounceBallOnWalls = (ball: BallState, walls: readonly Wall[], events: GameEvent[]): void => {
  for (const wall of walls) {
    const impact = pushOutOfWall(ball.position, ball.velocity, BALL.radius, wall, ULTI.wall.restitution);
    if (impact > BALL.audibleImpact) events.push({ type: 'bounce', speed: impact });
  }
};

/** Game time runs slower for everybody during an ulti's cinematic. */
export const timeScale = (state: Pick<GameState, 'cinematic'>): number =>
  !state.cinematic
    ? 1
    : state.cinematic.focus !== 'player'
      ? ULTI.cinematic.flightSlowdown // A lighter slow motion while a Frappe de feu flies or a dash runs.
      : ULTI.cinematic.slowdown;

/**
 * Starts, follows or ends the slow-motion moment: a Frappe de feu leaving the foot (the ball is followed),
 * or an ulti's warning (the player is followed, until the warning ends).
 */
export const updateCinematic = (state: GameState, dt: number): void => {
  const rocket = state.ball.rocket;
  const warning = state.players.find((p) => p.ulti && p.ultiPhase === 'windup');
  if (state.clash) {
    state.cinematic = null;
  } else if (rocket) {
    // The cameras ride behind the Frappe de feu all the way.
    state.cinematic = {
      playerId: rocket.by,
      kind: 'fire-shot',
      focus: 'ball',
      timeLeft: ULTI.cinematic.fireShot,
    };
  } else if (state.dash) {
    // The cameras chase the Dribble éclair along its zigzag.
    state.cinematic = {
      playerId: state.dash.playerId,
      kind: 'flash-dribble',
      focus: 'dash',
      timeLeft: ULTI.cinematic.fireShot,
    };
  } else if (warning && state.cinematic?.focus !== 'ball') {
    state.cinematic = {
      playerId: warning.id,
      kind: warning.ulti!,
      focus: 'player',
      timeLeft: warning.ultiTime,
    };
  } else if (state.cinematic) {
    state.cinematic.timeLeft -= dt;
    if (state.cinematic.timeLeft <= 0) state.cinematic = null;
  }
};

/** Walls of the tick, and the flames of a Frappe de feu fading away. */
export const updateUltiWorld = (state: GameState, dt: number): void => {
  state.walls = state.walls.filter((wall) => (wall.timeLeft -= dt) > 0);
  state.ball.fireTime = Math.max(0, state.ball.fireTime - dt);
};
