import { DT } from '../src/constants.ts';
import { neutralInput, type PlayerInput } from '../src/input.ts';
import { vec3, type Vec3 } from '../src/math/vec3.ts';
import { createPlayer } from '../src/match/kickoff.ts';
import { fieldForTeamSize, halfLength, halfWidth } from '../src/physics/field.ts';
import { createGame, step } from '../src/simulation.ts';
import type { BallState, GameEvent, GameState, PlayerState } from '../src/state.ts';

/** The 1v1 pitch, used by the tests that do not care about the mode. */
export const FIELD_1V1 = fieldForTeamSize(1);
export const HALF_LENGTH = halfLength(FIELD_1V1);
export const HALF_WIDTH = halfWidth(FIELD_1V1);

export const makeBall = (position: Vec3, velocity: Vec3 = vec3()): BallState => ({
  position,
  velocity,
  onGround: false,
  lastTouchedBy: null,
  lastKickedBy: null,
  fireTime: 0,
  rocket: null,
});

export const makePlayer = (overrides: Partial<PlayerState> = {}): PlayerState => ({
  ...createPlayer('p1', 0, 0, 1),
  position: vec3(),
  yaw: 0,
  ...overrides,
});

export const input = (overrides: Partial<PlayerInput> = {}): PlayerInput => ({
  ...neutralInput(0),
  ...overrides,
});

/** Repeats a function for a number of seconds, one tick at a time. */
export const forSeconds = (seconds: number, fn: (dt: number) => void): void => {
  const ticks = Math.round(seconds / DT);
  for (let i = 0; i < ticks; i++) fn(DT);
};

/** A 1v0 game where the countdown is already over. */
export const playingGame = (duration = 180): GameState => {
  const state = createGame({ players: [{ id: 'p1', team: 0 }], duration });
  runFor(state, 3.05);
  return state;
};

/** Steps the game and collects every event produced. */
export const runFor = (
  state: GameState,
  seconds: number,
  inputs: Record<string, PlayerInput> = {},
): GameEvent[] => {
  const events: GameEvent[] = [];
  forSeconds(seconds, () => {
    step(state, inputs);
    events.push(...state.events);
  });
  return events;
};
