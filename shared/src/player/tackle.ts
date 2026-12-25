import { TACKLE } from '../constants.ts';
import type { PlayerInput } from '../input.ts';
import { forwardFromYaw } from '../math/vec3.ts';
import type { GameEvent, PlayerId, PlayerState, Team } from '../state.ts';
import { isTackleProof } from '../ultis/ulti.ts';

export const isSliding = (player: PlayerState): boolean => player.tackleTime > 0;

export const isStunned = (player: PlayerState): boolean => player.stunTime > 0;

/**
 * Starts or continues a sliding tackle forward. While sliding, the player ignores the movement keys.
 * Returns true when the player is sliding this tick.
 */
export const applyTackle = (
  player: PlayerState,
  input: PlayerInput,
  dt: number,
  events: GameEvent[],
): boolean => {
  if (player.tackleCooldown > 0) player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
  const pressed = input.tackle && !player.tackleHeld;
  player.tackleHeld = input.tackle;

  if (isSliding(player)) {
    player.tackleTime = Math.max(0, player.tackleTime - dt);
    return true;
  }
  if (!pressed || player.tackleCooldown > 0 || !player.onGround) return false;

  const forward = forwardFromYaw(player.yaw);
  player.velocity.x = forward.x * TACKLE.speed;
  player.velocity.z = forward.z * TACKLE.speed;
  player.tackleTime = TACKLE.duration;
  player.tackleCooldown = TACKLE.cooldown;
  player.kickCharge = null;
  player.pendingKick = null;
  player.sprinting = false;
  events.push({ type: 'tackle', playerId: player.id });
  return true;
};

/** A sliding player knocks down every opponent they touch. No fouls: it is arcade football. */
export const resolveTackles = (players: PlayerState[], events: GameEvent[]): void => {
  for (const tackler of players) {
    if (!isSliding(tackler)) continue;
    for (const victim of players) {
      // Dribble éclair: impossible to tackle.
      if (victim.team === tackler.team || isStunned(victim) || isTackleProof(victim)) continue;
      const dx = victim.position.x - tackler.position.x;
      const dz = victim.position.z - tackler.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > TACKLE.reach) continue;

      const nx = dist === 0 ? forwardFromYaw(tackler.yaw).x : dx / dist;
      const nz = dist === 0 ? forwardFromYaw(tackler.yaw).z : dz / dist;
      knockDown(victim, tackler.id, { x: nx, z: nz }, events);
    }
  }
};

/**
 * Knocks a player down (a tackle, a Frappe de feu flying through, a bolt of a Dribble éclair): stunned for
 * `duration`, thrown along `push` (a direction on the ground) at `speed`, and whatever they were doing is lost.
 */
export const knockDown = (
  victim: PlayerState,
  by: PlayerId,
  push: { x: number; z: number },
  events: GameEvent[],
  duration: number = TACKLE.stunDuration,
  speed: number = TACKLE.knockback,
): void => {
  victim.stunTime = duration;
  victim.kickCharge = null;
  victim.pendingKick = null;
  victim.tackleTime = 0;
  victim.sprinting = false;
  victim.velocity.x = push.x * speed;
  victim.velocity.z = push.z * speed;
  events.push({ type: 'stun', playerId: victim.id, by });
};

/** A knocked-down player slides to a stop and cannot do anything until they get back up. */
export const updateStun = (player: PlayerState, dt: number): void => {
  player.stunTime = Math.max(0, player.stunTime - dt);
  const keep = Math.max(0, 1 - 6 * dt);
  player.velocity.x *= keep;
  player.velocity.z *= keep;
  player.kickCharge = null;
  player.pendingKick = null;
  player.sprinting = false;
};

/**
 * Knocks down every standing opponent of `team` within `radius` of a point, thrown away from it
 * (a Frappe de feu flying through, a bolt of a Dribble éclair). Players who cannot be tackled are spared.
 */
export const knockDownAround = (
  players: readonly PlayerState[],
  events: GameEvent[],
  at: { x: number; z: number },
  team: Team,
  by: PlayerId,
  { radius, stun, knockback }: { radius: number; stun: number; knockback: number },
): void => {
  for (const victim of players) {
    if (victim.team === team || isStunned(victim) || isTackleProof(victim)) continue;
    const dx = victim.position.x - at.x;
    const dz = victim.position.z - at.z;
    const dist = Math.hypot(dx, dz);
    if (dist > radius) continue;
    knockDown(
      victim,
      by,
      dist === 0 ? { x: 1, z: 0 } : { x: dx / dist, z: dz / dist },
      events,
      stun,
      knockback,
    );
  }
};
