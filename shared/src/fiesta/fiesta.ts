import { BALL, FIESTA } from '../constants.ts';
import { neutralInput, type PlayerInput } from '../input.ts';
import { forwardFromYaw, vec3, type Vec3 } from '../math/vec3.ts';
import { nextRandom } from '../math/random.ts';
import { halfLength, halfWidth } from '../physics/field.ts';
import { isStunned, knockDown } from '../player/tackle.ts';
import type {
  FieldSize,
  GameState,
  ItemBox,
  ItemKind,
  PlayerEffects,
  PlayerId,
  PlayerState,
} from '../state.ts';
import { chillFactor } from '../ultis/ulti.ts';

/** Two bonuses for the player who uses them, three traps for the others. */
export const ITEM_KINDS: readonly ItemKind[] = ['turbo', 'magnet', 'bolt', 'ice', 'banana'];

export const ITEM_CATEGORY: Record<ItemKind, 'bonus' | 'malus'> = {
  turbo: 'bonus',
  magnet: 'bonus',
  bolt: 'malus',
  ice: 'malus',
  banana: 'malus',
};

export const noEffects = (): PlayerEffects => ({ turbo: 0, magnet: 0 });

const distXZ = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Boxes in two rows across the pitch, the same for both teams (mirrored), more of them on bigger pitches. */
export const createBoxes = (field: FieldSize): ItemBox[] => {
  const x = halfLength(field) * 0.42;
  const z = halfWidth(field) * 0.62;
  const spots: [number, number][] = [
    [0, z],
    [0, -z],
    [x, z * 0.55],
    [x, -z * 0.55],
    [-x, z * 0.55],
    [-x, -z * 0.55],
  ];
  return spots.map(([bx, bz]) => ({ position: vec3(bx, 0, bz), respawn: 0 }));
};

/** The team behind gets the strongest items more often: a match stays open until the end. */
export const drawItem = (state: GameState, player: PlayerState): ItemKind => {
  const { score } = state.match;
  const behind = Math.min(3, Math.max(0, score[player.team === 0 ? 1 : 0] - score[player.team]));
  const weights = ITEM_KINDS.map(
    (kind) => FIESTA.weights[kind] * (FIESTA.comeback[kind] ? 1 + behind * 0.4 : 1),
  );
  let roll = nextRandom(state) * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ITEM_KINDS.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) return ITEM_KINDS[i]!;
  }
  return ITEM_KINDS[0]!;
};

/** How the player moves right now: their top speed, and how well their boots hold the ground. */
export interface Motion {
  speed: number;
  grip: number;
}

export const motionOf = (state: Pick<GameState, 'players' | 'hazards'>, player: PlayerState): Motion => {
  let speed = chillFactor(state, player);
  if (player.effects.turbo > 0) speed *= FIESTA.turbo.speed;
  const onIce =
    player.onGround &&
    state.hazards.some((h) => h.kind === 'ice' && distXZ(h.position, player.position) < FIESTA.ice.radius);
  return { speed, grip: onIce ? FIESTA.ice.grip : 1 };
};

/** The opponent a bolt strikes: the closest to the ball. */
export const boltTarget = (state: GameState, player: PlayerState): PlayerState | undefined =>
  state.players
    .filter((p) => p.team !== player.team && !isStunned(p))
    .sort((a, b) => distXZ(a.position, state.ball.position) - distXZ(b.position, state.ball.position))[0];

/** Uses the item in hand. A bolt with nobody to strike stays in hand. */
const useItem = (state: GameState, player: PlayerState): void => {
  const item = player.item;
  if (!item) return;
  const ahead = forwardFromYaw(player.yaw);
  let targetId: PlayerId | null = null;
  switch (item) {
    case 'turbo':
    case 'magnet':
      player.effects[item] = FIESTA[item].duration;
      break;
    case 'bolt': {
      const target = boltTarget(state, player);
      if (!target) return;
      targetId = target.id;
      knockDown(target, player.id, { x: 0, z: 0 }, state.events, FIESTA.bolt.stun, 0);
      break;
    }
    case 'ice': {
      const { distance, duration } = FIESTA.ice;
      const x = player.position.x + ahead.x * distance;
      const z = player.position.z + ahead.z * distance;
      const edge = 3;
      state.hazards.push({
        kind: 'ice',
        by: player.id,
        team: player.team,
        position: vec3(
          Math.max(-halfLength(state.field) + edge, Math.min(halfLength(state.field) - edge, x)),
          0,
          Math.max(-halfWidth(state.field) + edge, Math.min(halfWidth(state.field) - edge, z)),
        ),
        timeLeft: duration,
      });
      break;
    }
    case 'banana': {
      // Dropped behind, like in a kart race.
      state.hazards.push({
        kind: 'banana',
        by: player.id,
        team: player.team,
        position: vec3(
          player.position.x - ahead.x * FIESTA.banana.behind,
          0,
          player.position.z - ahead.z * FIESTA.banana.behind,
        ),
        timeLeft: FIESTA.banana.duration,
      });
      const bananas = state.hazards.filter((h) => h.kind === 'banana');
      if (bananas.length > FIESTA.banana.max) state.hazards.splice(state.hazards.indexOf(bananas[0]!), 1);
      break;
    }
  }
  player.item = null;
  state.events.push({ type: 'item-use', playerId: player.id, item, targetId });
};

/** Opponents slip on a banana peel (teammates know where it is). */
const slipOnBananas = (state: GameState): void => {
  state.hazards = state.hazards.filter((hazard) => {
    if (hazard.kind !== 'banana') return true;
    const victim = state.players.find(
      (p) =>
        p.team !== hazard.team &&
        p.onGround &&
        !isStunned(p) &&
        distXZ(p.position, hazard.position) < FIESTA.banana.radius,
    );
    if (!victim) return true;
    const speed = Math.hypot(victim.velocity.x, victim.velocity.z) || 1;
    knockDown(
      victim,
      hazard.by,
      { x: victim.velocity.x / speed, z: victim.velocity.z / speed },
      state.events,
      FIESTA.banana.stun,
      Math.max(4, speed),
    );
    state.events.push({ type: 'item-hit', playerId: victim.id, by: hazard.by, item: 'banana' });
    return false;
  });
};

/** A magnet pulls the ball toward the feet of the player who holds it. */
const pullBall = (state: GameState, dt: number): void => {
  const { ball } = state;
  if (ball.rocket) return;
  for (const player of state.players) {
    if (player.effects.magnet <= 0 || isStunned(player)) continue;
    const ahead = forwardFromYaw(player.yaw);
    const dx = player.position.x + ahead.x * 0.8 - ball.position.x;
    const dz = player.position.z + ahead.z * 0.8 - ball.position.z;
    const distance = Math.hypot(dx, dz);
    // Just after their own kick, the ball is free to leave.
    if (distance > FIESTA.magnet.range || distance < 0.3 || player.kickCooldown > 0) continue;
    if (
      ball.lastKickedBy === player.id &&
      Math.hypot(ball.velocity.x, ball.velocity.z) > FIESTA.magnet.release
    )
      continue;
    const pull = FIESTA.magnet.pull * dt;
    ball.velocity.x += (dx / distance) * pull;
    ball.velocity.z += (dz / distance) * pull;
    if (ball.position.y > BALL.radius * 2) ball.velocity.y -= pull * 0.4;
  }
};

/** One tick of the Fiesta mode: boxes, items used, traps on the ground. */
export const updateFiesta = (
  state: GameState,
  inputs: Readonly<Record<PlayerId, PlayerInput>>,
  dt: number,
): void => {
  const playing = state.match.phase === 'playing';
  for (const player of state.players) {
    const { effects } = player;
    effects.turbo = Math.max(0, effects.turbo - dt);
    effects.magnet = Math.max(0, effects.magnet - dt);
    const input = inputs[player.id] ?? neutralInput(player.yaw);
    const pressed = input.ulti && !player.ultiHeld;
    player.ultiHeld = input.ulti;
    if (playing && pressed && !isStunned(player)) useItem(state, player);
  }

  for (const hazard of state.hazards) hazard.timeLeft -= dt;
  state.hazards = state.hazards.filter((h) => h.timeLeft > 0);

  for (const box of state.boxes) {
    if (box.respawn > 0) {
      box.respawn = Math.max(0, box.respawn - dt);
      continue;
    }
    if (!playing) continue;
    const player = state.players.find(
      (p) => p.item === null && !isStunned(p) && distXZ(p.position, box.position) < FIESTA.box.radius,
    );
    if (!player) continue;
    player.item = drawItem(state, player);
    box.respawn = FIESTA.box.respawn;
    state.events.push({ type: 'item-pickup', playerId: player.id, item: player.item });
  }
  if (!playing) return;
  slipOnBananas(state);
  pullBall(state, dt);
};
