import { DT, ULTI } from '../../src/constants.ts';
import type { PlayerInput } from '../../src/input.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { createGame, step } from '../../src/simulation.ts';
import type { GameEvent, GameState, UltiKind } from '../../src/state.ts';
import { input } from '../helpers.ts';

/** A 2v2 already in play: a0 and a1 (team 0, attacking +x) against b0 and b1, all far apart. */
export const duel = (
  ultis: Partial<Record<'a0' | 'a1' | 'b0' | 'b1', UltiKind>> = {},
  size = 2,
): GameState => {
  const ids = size === 3 ? ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'] : ['a0', 'a1', 'b0', 'b1'];
  const state = createGame({
    players: ids.map((id) => ({ id, team: id[0] === 'a' ? 0 : 1, ulti: ultis[id as 'a0'] ?? 'wall' })),
  });
  state.match.phase = 'playing';
  state.match.phaseTime = 0;
  const spots: Record<string, [number, number]> = {
    a0: [-5, 0],
    a1: [-15, 10],
    a2: [-15, -10],
    b0: [15, 0],
    b1: [20, 10],
    b2: [20, -10],
  };
  for (const p of state.players) p.position = vec3(spots[p.id]![0], 0, spots[p.id]![1]);
  state.ball.position = vec3(30, 0.35, 15);
  return state;
};

export const player = (state: GameState, id: string) => state.players.find((p) => p.id === id)!;

export const run = (
  state: GameState,
  seconds: number,
  inputs: Record<string, PlayerInput> = {},
): GameEvent[] => {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    step(state, inputs);
    events.push(...state.events);
  }
  return events;
};

/** The 0.5 s warning is played in slow motion: this is how long it lasts in real time. */
export const WARNING = ULTI.windup / ULTI.cinematic.slowdown;

/** Fills the gauge, presses the button and waits for the warning to end. */
export const trigger = (state: GameState, id: string, aim: Partial<PlayerInput> = {}): GameEvent[] => {
  player(state, id).gauge = ULTI.gaugeMax;
  return run(state, WARNING + 2 * DT, { [id]: input({ ...aim, ulti: true }) });
};
