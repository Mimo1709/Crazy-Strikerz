import { BALL, GOAL, ULTI } from '../constants.ts';
import { nextRandom } from '../math/random.ts';
import { vec3, type Vec3 } from '../math/vec3.ts';
import { halfLength } from '../physics/field.ts';
import { knockDownAround } from '../player/tackle.ts';
import type { FireShotOutcome, GameState, PlayerState, Rocket } from '../state.ts';

/** The goal side a team attacks: +1 (team 0) or -1 (team 1). */
const attackSide = (player: PlayerState) => (player.team === 0 ? 1 : -1);

/** A point of a quadratic Bézier curve. */
const bezier = (a: Vec3, c: Vec3, b: Vec3, t: number): Vec3 => {
  const u = 1 - t;
  return vec3(
    u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    u * u * a.z + 2 * u * t * c.z + t * t * b.z,
  );
};

/** The direction of the curve at t (not normalised). */
const tangent = (a: Vec3, c: Vec3, b: Vec3, t: number): Vec3 =>
  vec3(
    2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x),
    2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y),
    2 * (1 - t) * (c.z - a.z) + 2 * t * (b.z - c.z),
  );

const curveLength = (a: Vec3, c: Vec3, b: Vec3): number => {
  let length = 0;
  let previous = a;
  for (let i = 1; i <= 16; i++) {
    const p = bezier(a, c, b, i / 16);
    length += Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z);
    previous = p;
  }
  return length;
};

/** Which sixth of the pitch the shooter stands in, counted from the goal they attack: 0 (closest) to 5. */
const zoneOf = (state: GameState, shooter: PlayerState): number => {
  const toLine = halfLength(state.field) - attackSide(shooter) * shooter.position.x;
  return Math.max(0, Math.min(5, Math.floor(toLine / (state.field.length / 6))));
};

/** The chance that a Frappe de feu goes in from where the shooter stands (0..1). */
export const fireShotChance = (state: GameState, shooter: PlayerState): number => {
  const zone = zoneOf(state, shooter);
  if (zone === 0 && Math.abs(shooter.position.z) > ULTI.fireShot.cornerWidth)
    return ULTI.fireShot.cornerChance;
  return ULTI.fireShot.chances[zone]!;
};

/**
 * Frappe de feu: the outcome is drawn when the ball leaves the foot (with the game's seeded random, the same on
 * every computer), then the shot flies there: in the goal, onto a post (a miss from the half near the goal), or
 * dying short of the box (a miss from further away).
 */
export const launchRocket = (state: GameState, shooter: PlayerState): void => {
  const ball = state.ball;
  const side = attackSide(shooter);
  const line = side * halfLength(state.field);
  const from = { ...ball.position };
  const zone = zoneOf(state, shooter);
  const outcome: FireShotOutcome =
    nextRandom(state) < fireShotChance(state, shooter) ? 'goal' : zone <= 2 ? 'post' : 'short';

  let to: Vec3;
  if (outcome === 'goal') {
    // Inside the goal, on the side the shot comes from, never too close to the posts.
    const z = Math.max(-GOAL.width / 2 + 1.2, Math.min(GOAL.width / 2 - 1.2, from.z * 0.3));
    to = vec3(line + side * 1, 1, z);
  } else if (outcome === 'post') {
    // Straight at the post on the shooter's side: the flight ends just before it, the real bounce does the rest.
    const post = vec3(line, 1, (Math.sign(from.z) || 1) * (GOAL.width / 2));
    const dx = post.x - from.x;
    const dz = post.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    to = vec3(post.x - (dx / d) * 1.5, 1, post.z - (dz / d) * 1.5);
  } else {
    to = vec3(line - side * (ULTI.fireShot.box + ULTI.fireShot.shortOfBox), BALL.radius, from.z * 0.6);
  }
  const control = vec3((from.x + to.x) / 2, ULTI.fireShot.lift, (from.z + to.z) / 2);

  ball.rocket = {
    by: shooter.id,
    team: shooter.team,
    outcome,
    from,
    control,
    to,
    t: 0,
    length: curveLength(from, control, to),
  };
  ball.onGround = false;
  ball.fireTime = ULTI.fireShot.trail;
  ball.lastTouchedBy = shooter.id;
  ball.lastKickedBy = shooter.id;
  setRocketVelocity(ball.rocket, ball);
  state.events.push({ type: 'kick', playerId: shooter.id, power: 1, fire: true });
};

/** The ball's velocity follows the curve (for the cameras, the flames, and the net once it is in). */
const setRocketVelocity = (rocket: Rocket, ball: GameState['ball']): void => {
  const d = tangent(rocket.from, rocket.control, rocket.to, rocket.t);
  const length = Math.hypot(d.x, d.y, d.z) || 1;
  const speed = ULTI.fireShot.speed;
  ball.velocity = vec3((d.x / length) * speed, (d.y / length) * speed, (d.z / length) * speed);
};

/** The shot flies along its curve at a steady speed, bowling over the opponents on its way. */
export const flyRocket = (state: GameState, dt: number): void => {
  const ball = state.ball;
  const rocket = ball.rocket!;
  rocket.t = Math.min(1, rocket.t + (ULTI.fireShot.speed * dt) / rocket.length);
  const p = bezier(rocket.from, rocket.control, rocket.to, rocket.t);
  ball.position = vec3(p.x, Math.max(BALL.radius, p.y), p.z);
  setRocketVelocity(rocket, ball);
  ball.fireTime = ULTI.fireShot.trail;
  // Not when it flies over their heads.
  if (ball.position.y < ULTI.fireShot.bowl.height)
    knockDownAround(state.players, state.events, ball.position, rocket.team, rocket.by, ULTI.fireShot.bowl);

  const side = rocket.team === 0 ? 1 : -1;
  const inGoal = halfLength(state.field) - side * ball.position.x < 0;
  if (!inGoal && rocket.t < 1) return;
  // In the goal, or at the end of its flight: back to normal physics (the net, the post, the grass).
  ball.rocket = null;
  if (rocket.outcome === 'short') {
    const speed = Math.hypot(ball.velocity.x, ball.velocity.z) || 1;
    const keep = ULTI.fireShot.deadSpeed / speed;
    ball.velocity = vec3(ball.velocity.x * keep, 0, ball.velocity.z * keep);
    ball.fireTime = 0.3;
  }
};
