import { STAMINA } from '../constants.ts';
import type { PlayerState } from '../state.ts';

/**
 * Sprinting drains stamina; resting refills it. Emptying the bar locks the sprint
 * until stamina climbs back to the recovery threshold, so it cannot be spammed.
 */
export const updateStamina = (player: PlayerState, wantsToSprint: boolean, dt: number): void => {
  if (wantsToSprint && !player.exhausted && player.stamina > 0) {
    player.sprinting = true;
    player.stamina = Math.max(0, player.stamina - STAMINA.drainPerSecond * dt);
    if (player.stamina === 0) player.exhausted = true;
    return;
  }
  player.sprinting = false;
  player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.regenPerSecond * dt);
  if (player.exhausted && player.stamina >= STAMINA.recoverThreshold) player.exhausted = false;
};
