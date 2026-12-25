import { PLAYER } from '../constants.ts';
import type { PlayerInput } from '../input.ts';
import { add, forwardFromYaw, rightFromYaw, scale } from '../math/vec3.ts';
import type { PlayerState } from '../state.ts';
import { updateStamina } from './stamina.ts';

/**
 * Moves the player relative to where they look, walking or sprinting. `speedFactor` slows them down
 * (a Gel's blizzard); `grip` below 1 makes them slide (ice).
 */
export const applyMovement = (
  player: PlayerState,
  input: PlayerInput,
  dt: number,
  speedFactor = 1,
  grip = 1,
): void => {
  let moveX = input.moveX;
  let moveZ = input.moveZ;
  const amount = Math.hypot(moveX, moveZ);
  if (amount > 1) {
    moveX /= amount;
    moveZ /= amount;
  }
  const moving = amount > 0.01;

  updateStamina(player, input.sprint && moving, dt);
  player.yaw = input.aimYaw;

  const speed = (player.sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * speedFactor;
  const wish = add(scale(forwardFromYaw(input.aimYaw), moveZ), scale(rightFromYaw(input.aimYaw), moveX));
  const targetX = wish.x * speed;
  const targetZ = wish.z * speed;

  // Slowed down, the player also feels heavy: slow to start and to turn.
  const acceleration =
    (player.onGround ? PLAYER.groundAcceleration : PLAYER.airAcceleration) * speedFactor * grip;
  const maxChange = acceleration * dt;
  const dx = targetX - player.velocity.x;
  const dz = targetZ - player.velocity.z;
  const change = Math.hypot(dx, dz);
  const ratio = change > maxChange ? maxChange / change : 1;
  player.velocity.x += dx * ratio;
  player.velocity.z += dz * ratio;
};

/** Before kick-off and after the final whistle, players can look around but not move. */
export const freezePlayer = (player: PlayerState, input: PlayerInput, dt: number): void => {
  player.yaw = input.aimYaw;
  player.velocity.x = 0;
  player.velocity.z = 0;
  updateStamina(player, false, dt);
};
