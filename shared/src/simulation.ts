import { DT, MATCH } from './constants.ts';
import { fieldForTeamSize } from './physics/field.ts';
import { neutralInput, type PlayerInput } from './input.ts';
import { createMatch, updateMatch } from './match/match.ts';
import { createPlayer, resetForKickoff } from './match/kickoff.ts';
import { createBall, stepBall } from './physics/ball.ts';
import {
  collideBallWithPlayer,
  integratePlayer,
  keepPlayerInField,
  separatePlayers,
} from './physics/player-body.ts';
import { applyHeader } from './player/header.ts';
import { applyJump } from './player/jump.ts';
import { applyKick } from './player/kick.ts';
import { applyMovement, freezePlayer } from './player/movement.ts';
import { applyTackle, isStunned, resolveTackles, updateStun } from './player/tackle.ts';
import {
  blockPlayerWithWalls,
  bounceBallOnWalls,
  timeScale,
  updateCinematic,
  updateUltis,
  updateUltiWorld,
} from './ultis/effects.ts';
import { updateClash } from './ultis/clash.ts';
import { flyRocket } from './ultis/fire-shot.ts';
import { chargeGauges } from './ultis/gauge.ts';
import { isDashing, updateDash } from './ultis/dash.ts';
import { createBoxes, motionOf, updateFiesta, type Motion } from './fiesta/fiesta.ts';
import type { StadiumId } from './stadiums.ts';
import type {
  BallState,
  FieldSize,
  GameEvent,
  GameState,
  MatchPhase,
  PlayerId,
  PlayerState,
  Team,
  UltiKind,
  Wall,
} from './state.ts';

export interface GameOptions {
  /** `ulti`: the ulti chosen before the match (only used in 2v2 and 3v3). */
  players: { id: PlayerId; team: Team; ulti?: UltiKind | null }[];
  /** Match length in seconds. */
  duration?: number;
  /** Pitch size; by default it grows with the size of the biggest team. */
  field?: FieldSize;
  /** Ultis are on by default in 2v2 and 3v3, never in 1v1. */
  ultis?: boolean;
  /** The Fiesta mode: items instead of ultis (2v2 and 3v3 only, 1v1 stays pure football). */
  fiesta?: boolean;
  stadium?: StadiumId;
  /** Seed of the game's random numbers (clash letters, Frappe de feu). */
  seed?: number;
}

export const createGame = ({
  players,
  duration = MATCH.defaultDuration,
  field,
  ultis,
  fiesta = false,
  stadium = 'classic',
  seed,
}: GameOptions): GameState => {
  const teamSize = (team: Team) => players.filter((p) => p.team === team).length;
  const biggestTeam = Math.max(teamSize(0), teamSize(1));
  // On by default from 2v2; `ultis: true` forces them (the tutorial teaches the ulti one against one).
  // Items and ultis are never in the same match.
  const withItems = fiesta && biggestTeam >= 2;
  const withUltis = !withItems && (ultis ?? biggestTeam >= 2);
  const pitch = field ?? fieldForTeamSize(biggestTeam);
  const indexInTeam = (i: number) => players.slice(0, i).filter((p) => p.team === players[i]!.team).length;
  const state: GameState = {
    tick: 0,
    field: pitch,
    players: players.map((p, i) => ({
      ...createPlayer(p.id, p.team, indexInTeam(i), teamSize(p.team)),
      ulti: withUltis ? (p.ulti ?? null) : null,
    })),
    ball: createBall(),
    match: createMatch(duration),
    ultis: withUltis,
    fiesta: withItems,
    boxes: withItems ? createBoxes(pitch) : [],
    hazards: [],
    stadium,
    walls: [],
    cinematic: null,
    clash: null,
    dash: null,
    seed: seed ?? 1,
    events: [],
  };
  resetForKickoff(state);
  return state;
};

export type Inputs = Readonly<Record<PlayerId, PlayerInput>>;

/**
 * One player's own part of a tick: stun, tackle, movement, jump, kick, then the body.
 * Online, the client runs it ahead of the server to move its own player without waiting (prediction).
 */
export const stepPlayer = (
  player: PlayerState,
  input: PlayerInput,
  phase: MatchPhase,
  ball: BallState,
  field: FieldSize,
  walls: readonly Wall[],
  dt: number,
  events: GameEvent[],
  /** Slower during somebody else's Gel blizzard, faster with a turbo, sliding on ice. */
  motion: Motion = { speed: 1, grip: 1 },
): void => {
  const ballInPlay = phase === 'playing' || phase === 'goal';
  let canKick = phase === 'playing';
  if (isStunned(player)) {
    updateStun(player, dt);
    canKick = false;
  } else if (ballInPlay) {
    const sliding = phase === 'playing' && applyTackle(player, input, dt, events);
    if (sliding) {
      canKick = false;
    } else {
      applyMovement(player, input, dt, motion.speed, motion.grip);
      applyJump(player, input.jump);
    }
  } else {
    freezePlayer(player, input, dt);
  }
  if (canKick) {
    applyKick(player, ball, input, dt, events);
    applyHeader(player, ball, input, events);
  } else {
    player.kickCharge = null;
    player.pendingKick = null;
    player.aimPitch = input.aimPitch;
  }
  integratePlayer(player, dt);
  keepPlayerInField(player, field);
  blockPlayerWithWalls(player, walls);
};

/**
 * Advances the game by one tick. This is the only entry point of the game logic:
 * the browser (solo), the LAN host and the online server all call it the same way.
 */
export const step = (state: GameState, inputs: Inputs, realDt: number = DT): GameState => {
  state.events = [];
  state.tick += 1;
  // A clash freezes the game (and the clock) until it is decided.
  if (state.clash) {
    updateClash(state, inputs, realDt);
    return state;
  }
  // During an ulti's cinematic, the whole game runs in slow motion (the tick rate does not change).
  const dt = realDt * timeScale(state);

  const phase = state.match.phase;
  const ballInPlay = phase === 'playing' || phase === 'goal';
  const touchedBefore = state.ball.lastTouchedBy;
  const kickedBefore = state.ball.lastKickedBy;

  if (state.fiesta) updateFiesta(state, inputs, dt);
  else updateUltis(state, inputs, dt);
  for (const player of state.players) {
    // A Dribble éclair runs the player along its zigzag instead of the keys.
    if (isDashing(state, player.id)) continue;
    stepPlayer(
      player,
      inputs[player.id] ?? neutralInput(player.yaw),
      phase,
      state.ball,
      state.field,
      state.walls,
      dt,
      state.events,
      motionOf(state, player),
    );
  }

  const dashing = state.dash !== null;
  if (state.dash) updateDash(state, dt);
  if (phase === 'playing') resolveTackles(state.players, state.events);

  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i]!;
      const b = state.players[j]!;
      // The dashing player goes through everybody.
      if (isDashing(state, a.id) || isDashing(state, b.id)) continue;
      separatePlayers(a, b);
    }
  }

  if (dashing) {
    // The ball is glued to the dashing player's foot (placed by the dash).
  } else if (ballInPlay && state.ball.rocket) {
    flyRocket(state, dt);
  } else if (ballInPlay) {
    stepBall(state.ball, state.field, dt, state.events);
    bounceBallOnWalls(state.ball, state.walls, state.events);
    // A body on the way stops a Frappe de feu (its counter).
    for (const player of state.players)
      if (collideBallWithPlayer(state.ball, player)) state.ball.fireTime = 0;
  }

  updateUltiWorld(state, dt);
  updateCinematic(state, dt);
  chargeGauges(state, touchedBefore, kickedBefore);
  updateMatch(state, dt);
  return state;
};
