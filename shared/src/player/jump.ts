import { PLAYER } from '../constants.ts';
import type { PlayerState } from '../state.ts';

/** Jumps once per press, only from the ground. A well-timed jump intercepts a ball in the air. */
export const applyJump = (player: PlayerState, jumpPressed: boolean): void => {
  if (jumpPressed && !player.jumpHeld && player.onGround) {
    player.velocity.y = PLAYER.jumpSpeed;
    player.onGround = false;
  }
  player.jumpHeld = jumpPressed;
};
