import { HEADER, KICK } from '../constants.ts';
import type { PlayerInput } from '../input.ts';
import { clamp, directionFromAngles, distance, scale, vec3, type Vec3 } from '../math/vec3.ts';
import type { BallState, GameEvent, PlayerState } from '../state.ts';
import { kickPowerRatio } from './kick.ts';

export const headPosition = (player: PlayerState): Vec3 =>
  vec3(player.position.x, player.position.y + HEADER.headHeight, player.position.z);

/** A header needs the player in the air, the kick button held, and the ball at head height. */
export const canHeadBall = (player: PlayerState, ball: BallState): boolean =>
  !player.onGround &&
  player.kickCharge !== null &&
  distance(headPosition(player), ball.position) <= HEADER.reach;

/** Velocity given by a header: softer than a kick, and it can be aimed down into the goal. */
export const computeHeaderVelocity = (charge: number, aimYaw: number, aimPitch: number): Vec3 => {
  const power = HEADER.minPower + (HEADER.maxPower - HEADER.minPower) * kickPowerRatio(charge);
  return scale(directionFromAngles(aimYaw, clamp(aimPitch, HEADER.minPitch, HEADER.maxPitch)), power);
};

/** Heads the ball as soon as it touches the head of a jumping player who holds the kick button. */
export const applyHeader = (
  player: PlayerState,
  ball: BallState,
  input: PlayerInput,
  events: GameEvent[],
): boolean => {
  if (!canHeadBall(player, ball)) return false;
  const charge = player.kickCharge ?? 0;
  ball.velocity = computeHeaderVelocity(charge, input.aimYaw, input.aimPitch);
  ball.onGround = false;
  ball.lastTouchedBy = player.id;
  ball.lastKickedBy = player.id;
  player.kickCharge = null;
  player.pendingKick = null;
  player.kickCooldown = KICK.cooldown;
  events.push({ type: 'header', playerId: player.id, power: kickPowerRatio(charge) });
  return true;
};
