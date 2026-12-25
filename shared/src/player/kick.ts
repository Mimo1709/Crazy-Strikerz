import { KICK } from '../constants.ts';
import type { PlayerInput } from '../input.ts';
import { clamp, directionFromAngles, scale, type Vec3 } from '../math/vec3.ts';
import type { BallState, GameEvent, PlayerState } from '../state.ts';

/** Charge turned into a 0..1 power ratio. */
export const kickPowerRatio = (charge: number): number => clamp(charge / KICK.maxCharge, 0, 1);

/**
 * Velocity given to the ball: it goes where the player looks, and faster the longer the button was held.
 * Aiming high gives a lob. Shots and passes are the same action: a short press is a pass.
 */
export const computeKickVelocity = (charge: number, aimYaw: number, aimPitch: number): Vec3 => {
  const power = KICK.minPower + (KICK.maxPower - KICK.minPower) * kickPowerRatio(charge);
  const pitch = clamp(aimPitch, KICK.minPitch, KICK.maxPitch);
  return scale(directionFromAngles(aimYaw, pitch), power);
};

export const canReachBall = (player: PlayerState, ball: BallState): boolean => {
  const horizontal = Math.hypot(ball.position.x - player.position.x, ball.position.z - player.position.z);
  const height = ball.position.y - player.position.y;
  return horizontal <= KICK.reach && height <= KICK.maxBallHeight && height >= -KICK.maxBallHeight;
};

const kickBall = (
  player: PlayerState,
  ball: BallState,
  charge: number,
  input: PlayerInput,
  events: GameEvent[],
): void => {
  ball.velocity = computeKickVelocity(charge, input.aimYaw, input.aimPitch);
  ball.onGround = false;
  ball.lastTouchedBy = player.id;
  ball.lastKickedBy = player.id;
  player.kickCooldown = KICK.cooldown;
  player.pendingKick = null;
  events.push({ type: 'kick', playerId: player.id, power: kickPowerRatio(charge) });
};

/**
 * Holding the button charges the kick; releasing it kicks the ball if it is close enough.
 * Released slightly too early, the kick waits a moment for the ball to come within reach.
 */
export const applyKick = (
  player: PlayerState,
  ball: BallState,
  input: PlayerInput,
  dt: number,
  events: GameEvent[],
): void => {
  player.aimPitch = input.aimPitch;
  if (player.kickCooldown > 0) player.kickCooldown = Math.max(0, player.kickCooldown - dt);

  if (input.kick) {
    if (player.kickCharge === null) {
      if (player.kickCooldown === 0) {
        player.kickCharge = 0;
        player.pendingKick = null;
      }
    } else {
      player.kickCharge = Math.min(KICK.maxCharge, player.kickCharge + dt);
    }
    return;
  }

  if (player.kickCharge !== null) {
    const charge = player.kickCharge;
    player.kickCharge = null;
    if (canReachBall(player, ball)) kickBall(player, ball, charge, input, events);
    else player.pendingKick = { charge, timeLeft: KICK.releaseBuffer };
    return;
  }

  const pending = player.pendingKick;
  if (pending === null) return;
  if (canReachBall(player, ball)) {
    kickBall(player, ball, pending.charge, input, events);
    return;
  }
  pending.timeLeft -= dt;
  if (pending.timeLeft <= 0) player.pendingKick = null;
};
