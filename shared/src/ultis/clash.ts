import { CLASH, TACKLE } from '../constants.ts';
import { nextRandom } from '../math/random.ts';
import { vec3 } from '../math/vec3.ts';
import { keepPlayerInField } from '../physics/player-body.ts';
import { isStunned, knockDown } from '../player/tackle.ts';
import type { Inputs } from '../simulation.ts';
import type { Clash, ClashWinner, GameState, PlayerState } from '../state.ts';
import { gaugeFull, ULTI_CATEGORY } from './ulti.ts';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * `defender` may counter `attacker`'s ulti: it is an offensive one, still in its warning, and the defender is an
 * opponent standing within `CLASH.range` with their own ulti ready.
 */
export const canCounter = (state: GameState, attacker: PlayerState, defender: PlayerState): boolean =>
  state.clash === null &&
  attacker.ulti !== null &&
  ULTI_CATEGORY[attacker.ulti] === 'offensive' &&
  attacker.ultiPhase === 'windup' &&
  defender.team !== attacker.team &&
  defender.ulti !== null &&
  defender.ultiPhase === 'none' &&
  gaugeFull(defender) &&
  !isStunned(defender) &&
  Math.hypot(defender.position.x - attacker.position.x, defender.position.z - attacker.position.z) <=
    CLASH.range;

/**
 * The clash starts: the game freezes, a burst pushes everybody else away, and both turn toward the goal the
 * attacker attacks, to fight for the rest of the run. The letters are drawn now (seeded: the same everywhere).
 */
export const startClash = (state: GameState, attacker: PlayerState, defender: PlayerState): void => {
  const letters = Array.from(
    { length: CLASH.letters },
    () => LETTERS[Math.floor(nextRandom(state) * LETTERS.length)]!,
  );
  state.clash = {
    attackerId: attacker.id,
    defenderId: defender.id,
    phase: 'intro',
    time: 0,
    letters,
    index: 0,
    letterTime: 0,
    answers: { [attacker.id]: [], [defender.id]: [] },
    settled: null,
    winner: null,
  };
  state.cinematic = null;
  const yaw = attacker.team === 0 ? 0 : Math.PI;
  for (const duelist of [attacker, defender]) {
    duelist.yaw = yaw;
    duelist.velocity = vec3();
    duelist.kickCharge = null;
    duelist.pendingKick = null;
  }
  const centre = attacker.position;
  for (const other of state.players) {
    if (other === attacker || other === defender) continue;
    const dx = other.position.x - centre.x;
    const dz = other.position.z - centre.z;
    const d = Math.hypot(dx, dz);
    if (d >= CLASH.pushRadius) continue;
    const nx = d === 0 ? 1 : dx / d;
    const nz = d === 0 ? 0 : dz / d;
    other.position = vec3(
      centre.x + nx * CLASH.pushRadius,
      other.position.y,
      centre.z + nz * CLASH.pushRadius,
    );
    other.velocity = vec3();
    keepPlayerInField(other, state.field);
  }
  state.events.push({
    type: 'clash',
    attackerId: attacker.id,
    defenderId: defender.id,
    kind: attacker.ulti!,
  });
};

/** The time an answer counts at: what the player saw online (if believable), else the server's own time. */
const reactionTime = (seen: number | undefined, server: number): number =>
  seen !== undefined && seen >= 0 && seen <= server + 0.05 && seen >= server - CLASH.latencyWindow
    ? seen
    : server;

const mistakes = (answers: (number | null)[]) => answers.filter((a) => a === null).length;
const total = (answers: (number | null)[]) => answers.reduce<number>((sum, a) => sum + (a ?? 0), 0);

/** Fewer mistakes wins, then the faster total (a perfect tie goes to the attacker); nobody if both missed all. */
export const clashWinner = (clash: Clash): ClashWinner => {
  const a = clash.answers[clash.attackerId]!;
  const d = clash.answers[clash.defenderId]!;
  if (mistakes(a) === CLASH.letters && mistakes(d) === CLASH.letters) return 'none';
  if (mistakes(a) !== mistakes(d)) return mistakes(a) < mistakes(d) ? 'attacker' : 'defender';
  return total(a) <= total(d) ? 'attacker' : 'defender';
};

/** The game is frozen; only the clash runs: face-off, the letters one by one, the result, then the outcome. */
export const updateClash = (state: GameState, inputs: Inputs, dt: number): void => {
  const clash = state.clash!;
  clash.time += dt;

  if (clash.phase === 'intro') {
    if (clash.time < CLASH.intro) return;
    clash.phase = 'letters';
    clash.time = 0;
    state.events.push({ type: 'clash-letter', index: 0, letter: clash.letters[0]! });
    return;
  }

  if (clash.phase === 'letters') {
    clash.letterTime += dt;
    const letter = clash.letters[clash.index]!;
    for (const id of [clash.attackerId, clash.defenderId]) {
      const answers = clash.answers[id]!;
      const input = inputs[id];
      // Only the first key of each letter counts.
      if (answers.length > clash.index || !input?.clashKey) continue;
      const correct = input.clashKey === letter;
      answers.push(correct ? reactionTime(input.clashTime, clash.letterTime) : null);
      state.events.push({ type: 'clash-hit', playerId: id, index: clash.index, correct });
    }
    const answered = [clash.attackerId, clash.defenderId].every(
      (id) => clash.answers[id]!.length > clash.index,
    );
    if (answered) clash.settled ??= clash.letterTime;
    const timeUp = clash.letterTime >= CLASH.letterTime;
    if (!timeUp && !(clash.settled !== null && clash.letterTime >= clash.settled + CLASH.gap)) return;
    // Too late: no key is a mistake.
    for (const id of [clash.attackerId, clash.defenderId]) {
      const answers = clash.answers[id]!;
      if (answers.length > clash.index) continue;
      answers.push(null);
      state.events.push({ type: 'clash-hit', playerId: id, index: clash.index, correct: false });
    }
    clash.index += 1;
    clash.letterTime = 0;
    clash.settled = null;
    if (clash.index < CLASH.letters) {
      state.events.push({ type: 'clash-letter', index: clash.index, letter: clash.letters[clash.index]! });
      return;
    }
    clash.phase = 'result';
    clash.time = 0;
    clash.winner = clashWinner(clash);
    state.events.push({
      type: 'clash-result',
      winner: clash.winner,
      attackerId: clash.attackerId,
      defenderId: clash.defenderId,
    });
    return;
  }

  if (clash.time >= CLASH.result) endClash(state, clash);
};

/**
 * The loser falls for twice a tackle and loses their ulti. If the attacker won, their ulti goes on; if the
 * defender won, they keep theirs ready. Nobody typed anything: both fall and nothing happens.
 */
const endClash = (state: GameState, clash: Clash): void => {
  const winner = clash.winner ?? clashWinner(clash);
  const attacker = state.players.find((p) => p.id === clash.attackerId)!;
  const defender = state.players.find((p) => p.id === clash.defenderId)!;
  const stun = TACKLE.stunDuration * CLASH.stunFactor;
  const fall = (loser: PlayerState, by: PlayerState) => {
    knockDown(loser, by.id, { x: 0, z: 0 }, state.events, stun, 0);
    loser.gauge = 0;
  };
  if (winner !== 'attacker') {
    attacker.ultiPhase = 'none';
    attacker.ultiTime = 0;
    fall(attacker, defender);
  }
  if (winner !== 'defender') fall(defender, attacker);
  state.clash = null;
  state.events.push({
    type: 'clash-end',
    winner,
    attackerId: clash.attackerId,
    defenderId: clash.defenderId,
  });
};
