import { BALL, KICK } from '../constants.ts';
import { clamp, vec3, type Vec3 } from '../math/vec3.ts';
import { halfLength, halfWidth } from '../physics/field.ts';
import { isStunned } from '../player/tackle.ts';
import type { FieldSize, GameState, PlayerState, Team } from '../state.ts';

/** The last player who touched the ball counts as this much closer to it, so the role does not flicker. */
const OWNER_BONUS = 1.5;
/** A team only "has" the ball when its closest player is clearly closer to it than every opponent. */
const POSSESSION_MARGIN = 1.5;
/**
 * The carrier's first teammate stays close (1 m ahead, 5 m to the side): it gets the ball back after a tackle
 * and is always open for a short pass. Measured with bot-vs-bot matches, running far ahead leaves the carrier
 * alone against every opponent and loses most games.
 */
const SUPPORT_AHEAD = 1;
const SUPPORT_LANE = 5;
/** The second teammate (3v3) stays this far behind the ball, against counter-attacks. */
const SAFETY_BEHIND = 4;
const MIN_PASS = 5;
const MAX_PASS = 26;
/** An opponent closer than this to the pass line can intercept it. */
const LANE_CLEARANCE = 2.2;
/** Speed (m/s) at which a pass should reach the teammate: easy to control, too fast to be caught on the way. */
const PASS_ARRIVAL_SPEED = 5;

const distXZ = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Direction a team attacks along x: +1 for team 0, -1 for team 1. */
export const attackSign = (team: Team): 1 | -1 => (team === 0 ? 1 : -1);

const standing = (state: GameState, team: Team) =>
  state.players.filter((p) => p.team === team && !isStunned(p));

const insideField = (field: FieldSize, x: number, z: number): Vec3 =>
  vec3(
    clamp(x, -halfLength(field) + 2, halfLength(field) - 2),
    0,
    clamp(z, -halfWidth(field) + 2, halfWidth(field) - 2),
  );

/**
 * The team member who plays the ball: the closest one. Every bot of the team computes the same answer,
 * so exactly one of them goes for it while the others get open.
 */
export const pickChaser = (state: GameState, team: Team, ball: Vec3): PlayerState | undefined => {
  const score = (p: PlayerState) =>
    distXZ(p.position, ball) - (state.ball.lastTouchedBy === p.id ? OWNER_BONUS : 0);
  return standing(state, team).reduce<PlayerState | undefined>(
    (best, p) => (best === undefined || score(p) < score(best) ? p : best),
    undefined,
  );
};

export type Possession = 'ours' | 'theirs' | 'loose';

/** Who controls the ball, from the point of view of a team. */
export const possession = (state: GameState, team: Team): Possession => {
  const closest = (t: Team) =>
    Math.min(Infinity, ...standing(state, t).map((p) => distXZ(p.position, state.ball.position)));
  const ours = closest(team);
  const theirs = closest(team === 0 ? 1 : 0);
  if (ours + POSSESSION_MARGIN < theirs) return 'ours';
  if (theirs + POSSESSION_MARGIN < ours) return 'theirs';
  return 'loose';
};

/**
 * Where a teammate of the ball carrier stands: the first one beside the carrier in the free lane,
 * open for a pass; the second (3v3) behind the ball, against counter-attacks.
 */
export const supportSpot = (state: GameState, me: PlayerState, chaser: PlayerState | undefined): Vec3 => {
  const attack = attackSign(me.team);
  const ball = state.ball.position;
  const supporters = standing(state, me.team)
    .filter((p) => p.id !== chaser?.id)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (supporters.findIndex((p) => p.id === me.id) > 0)
    return insideField(state.field, ball.x - attack * SAFETY_BEHIND, ball.z / 2);
  return insideField(
    state.field,
    ball.x + attack * SUPPORT_AHEAD,
    ball.z + (ball.z > 0 ? -SUPPORT_LANE : SUPPORT_LANE),
  );
};

/** Distance from a point to the segment [a, b] on the ground plane. */
const distanceToSegment = (p: Vec3, a: Vec3, b: Vec3): number => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz || 1;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSquared, 0, 1);
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};

/** Distance a rolling ball travels while slowing down from `from` to `to` m/s (same friction as the physics). */
const rollingDistance = (from: number, to: number): number => {
  const k = BALL.rollingDrag;
  const f = BALL.rollingFriction;
  const stop = (v: number) => v / k - (f / (k * k)) * Math.log(1 + (k * v) / f);
  return stop(from) - stop(Math.max(0, to));
};

/** The kick charge (0..1 s) that makes a ground pass reach a teammate `distance` metres away at a gentle speed. */
export const passCharge = (distance: number): number => {
  let low = 0;
  let high: number = KICK.maxCharge;
  for (let i = 0; i < 20; i++) {
    const charge = (low + high) / 2;
    const speed = KICK.minPower + (KICK.maxPower - KICK.minPower) * (charge / KICK.maxCharge);
    if (rollingDistance(speed, PASS_ARRIVAL_SPEED) < distance) low = charge;
    else high = charge;
  }
  return low;
};

export interface Pass {
  to: PlayerState;
  /** Where to send the ball: slightly ahead of the teammate, who keeps running. */
  spot: Vec3;
  charge: number;
}

/** The best pass from the ball: to a teammate further forward, not marked, with nobody on the way. */
export const findPass = (state: GameState, me: PlayerState): Pass | null => {
  const attack = attackSign(me.team);
  const from = state.ball.position;
  const opponents = standing(state, me.team === 0 ? 1 : 0);
  let best: Pass | null = null;
  let bestGain = 2;
  for (const mate of standing(state, me.team)) {
    if (mate.id === me.id) continue;
    const spot = insideField(
      state.field,
      mate.position.x + mate.velocity.x * 0.4,
      mate.position.z + mate.velocity.z * 0.4,
    );
    const distance = distXZ(from, spot);
    if (distance < MIN_PASS || distance > MAX_PASS) continue;
    const blocked = opponents.some(
      (p) =>
        distanceToSegment(p.position, from, spot) < LANE_CLEARANCE ||
        distXZ(p.position, spot) < LANE_CLEARANCE,
    );
    const gain = (spot.x - from.x) * attack;
    if (blocked || gain <= bestGain) continue;
    best = { to: mate, spot, charge: passCharge(distance) };
    bestGain = gain;
  }
  return best;
};
