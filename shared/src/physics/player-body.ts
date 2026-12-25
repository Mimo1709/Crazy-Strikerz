import { BALL, PLAYER } from '../constants.ts';
import { vec3 } from '../math/vec3.ts';
import type { BallState, FieldSize, PlayerState } from '../state.ts';
import { collideSphereWithCapsule, type Segment } from './collisions.ts';
import { halfLength, halfWidth } from './field.ts';

/** Vertical capsule covering the player's body, from the feet to the top of the head. */
export const playerCapsule = (player: PlayerState): Segment => {
  const { x, y, z } = player.position;
  return {
    a: vec3(x, y + PLAYER.radius, z),
    b: vec3(x, y + PLAYER.height - PLAYER.radius, z),
  };
};

export const integratePlayer = (player: PlayerState, dt: number): void => {
  const p = player.position;
  const v = player.velocity;
  if (!player.onGround) v.y -= PLAYER.gravity * dt;

  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;

  if (p.y <= 0) {
    p.y = 0;
    if (v.y < 0) v.y = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }
};

/** Players stay on the pitch: they cannot walk through the walls or into the goals. */
export const keepPlayerInField = (player: PlayerState, field: FieldSize): void => {
  const p = player.position;
  const v = player.velocity;
  const maxX = halfLength(field) - PLAYER.radius;
  const maxZ = halfWidth(field) - PLAYER.radius;
  if (Math.abs(p.x) > maxX) {
    p.x = Math.sign(p.x) * maxX;
    if (Math.sign(v.x) === Math.sign(p.x)) v.x = 0;
  }
  if (Math.abs(p.z) > maxZ) {
    p.z = Math.sign(p.z) * maxZ;
    if (Math.sign(v.z) === Math.sign(p.z)) v.z = 0;
  }
};

/** Two players never overlap: each one is pushed back by half the overlap. */
export const separatePlayers = (a: PlayerState, b: PlayerState): void => {
  const dx = b.position.x - a.position.x;
  const dz = b.position.z - a.position.z;
  const dist = Math.hypot(dx, dz);
  const minDist = PLAYER.radius * 2;
  if (dist >= minDist) return;
  const nx = dist === 0 ? 1 : dx / dist;
  const nz = dist === 0 ? 0 : dz / dist;
  const push = (minDist - dist) / 2;
  a.position.x -= nx * push;
  a.position.z -= nz * push;
  b.position.x += nx * push;
  b.position.z += nz * push;
};

/**
 * The ball bounces softly off a player's body: that is how a player stops a pass or intercepts one
 * by jumping. Returns true when the ball touched the player.
 */
export const collideBallWithPlayer = (ball: BallState, player: PlayerState): boolean => {
  const hit = collideSphereWithCapsule(
    ball,
    BALL.radius,
    playerCapsule(player),
    PLAYER.radius,
    PLAYER.ballRestitution,
    player.velocity,
  );
  if (hit === 0) return false;
  ball.lastTouchedBy = player.id;
  return true;
};
