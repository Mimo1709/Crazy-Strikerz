import { describe, expect, it } from 'vitest';
import { BotBrain } from '../../src/bots/bot-brain.ts';
import { CLASH, DT, TACKLE, ULTI } from '../../src/constants.ts';
import type { PlayerInput } from '../../src/input.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { step } from '../../src/simulation.ts';
import type { GameEvent, GameState, UltiKind } from '../../src/state.ts';
import { input } from '../helpers.ts';
import { duel, player, run } from './setup.ts';

/**
 * a0 (team 0) starts an offensive ulti with b0 right next to them, whose gauge is full too: b0 presses F during
 * the warning to counter it.
 */
const countered = (
  attacker: UltiKind = 'flash-dribble',
  defender: UltiKind = 'wall',
  gap = 1.5,
): GameState => {
  const state = duel({ a0: attacker, b0: defender });
  player(state, 'a0').position = vec3(0, 0, 0);
  player(state, 'b0').position = vec3(gap, 0, 0);
  player(state, 'a1').position = vec3(-4, 0, 3);
  state.ball.position = vec3(0.8, 0.35, 0.5);
  player(state, 'a0').gauge = ULTI.gaugeMax;
  player(state, 'b0').gauge = ULTI.gaugeMax;
  run(state, 2 * DT, { a0: input({ ulti: true }) });
  run(state, 2 * DT, { a0: input({ ulti: true }), b0: input({ ulti: true }) });
  return state;
};

/** How each player answers a letter: the key they press and when (seconds after it appeared), or null for nothing. */
type Plan = (letter: string, index: number) => { key: string; at: number } | null;

const right =
  (at: number): Plan =>
  (letter) => ({ key: letter, at });
const wrong: Plan = (letter) => ({ key: letter === 'Z' ? 'A' : 'Z', at: 0.3 });
const silent: Plan = () => null;

/** Plays the whole clash with a plan per player, and returns the events until it is over. */
const play = (state: GameState, plans: Record<string, Plan>): GameEvent[] => {
  const events: GameEvent[] = [];
  for (let t = 0; t < 20 && state.clash; t += DT) {
    const clash = state.clash;
    const inputs: Record<string, PlayerInput> = {};
    if (clash.phase === 'letters')
      for (const [id, plan] of Object.entries(plans)) {
        const answer = plan(clash.letters[clash.index]!, clash.index);
        if (answer && clash.letterTime >= answer.at)
          inputs[id] = input({ clashKey: answer.key, clashTime: clash.letterTime });
      }
    step(state, inputs);
    events.push(...state.events);
  }
  return events;
};

describe('the clash: the counter of an offensive ulti', () => {
  it('starts when an opponent within 2 m, ulti ready, presses F during the warning', () => {
    const state = countered();
    expect(state.clash).toMatchObject({ attackerId: 'a0', defenderId: 'b0', phase: 'intro' });
  });

  it('is not possible from further than 2 m, without a full gauge, or against a defensive ulti', () => {
    expect(countered('flash-dribble', 'wall', 2.6).clash).toBeNull();
    expect(countered('wall', 'wall').clash).toBeNull();
    const state = duel({ a0: 'flash-dribble', b0: 'wall' });
    // b0 is close enough, but their gauge is empty.
    player(state, 'a0').position = vec3(0, 0, 0);
    player(state, 'b0').position = vec3(1.5, 0, 0);
    state.ball.position = vec3(0.8, 0.35, 0.5);
    player(state, 'a0').gauge = ULTI.gaugeMax;
    run(state, 2 * DT, { a0: input({ ulti: true }) });
    run(state, 2 * DT, { b0: input({ ulti: true }) });
    expect(state.clash).toBeNull();
  });

  it('freezes the game, pushes everybody else away, and turns both toward the goal the attacker attacks', () => {
    const state = countered();
    const ball = { ...state.ball.position };
    const clock = state.match.clock;
    run(state, CLASH.intro);
    expect(state.match.clock).toBe(clock);
    expect(state.ball.position).toEqual(ball);
    const a1 = player(state, 'a1').position;
    expect(Math.hypot(a1.x, a1.z)).toBeGreaterThanOrEqual(CLASH.pushRadius - 0.01);
    // Team 0 attacks +x: yaw 0.
    expect(player(state, 'a0').yaw).toBe(0);
    expect(player(state, 'b0').yaw).toBe(0);
  });

  it('shows the same five letters to both, only letters from A to Z', () => {
    const state = countered();
    expect(state.clash!.letters).toHaveLength(CLASH.letters);
    for (const letter of state.clash!.letters) expect(letter).toMatch(/^[A-Z]$/);
  });

  it('the attacker wins with fewer mistakes: the defender falls for twice a tackle and loses their ulti', () => {
    const state = countered();
    const events = play(state, { a0: right(0.6), b0: wrong });
    expect(events.some((e) => e.type === 'clash-result' && e.winner === 'attacker')).toBe(true);
    expect(player(state, 'b0').stunTime).toBeGreaterThan(TACKLE.stunDuration * 2 - 0.5);
    expect(player(state, 'b0').gauge).toBe(0);
    // And the attacker's ulti goes off.
    events.push(...run(state, 2));
    expect(events.some((e) => e.type === 'ulti' && e.playerId === 'a0')).toBe(true);
  });

  it('with no mistakes on either side, the fastest wins: the attacker falls and loses their ulti, the defender keeps theirs', () => {
    const state = countered();
    const events = play(state, { a0: right(0.7), b0: right(0.4) });
    expect(events.some((e) => e.type === 'clash-result' && e.winner === 'defender')).toBe(true);
    expect(player(state, 'a0').stunTime).toBeGreaterThan(TACKLE.stunDuration * 2 - 0.5);
    expect(player(state, 'a0').gauge).toBe(0);
    expect(player(state, 'a0').ultiPhase).toBe('none');
    expect(player(state, 'b0').gauge).toBe(ULTI.gaugeMax);
    expect(run(state, 2).some((e) => e.type === 'ulti')).toBe(false);
  });

  it('a letter not typed in 1.5 s is a mistake, and the next one comes', () => {
    const state = countered();
    run(state, CLASH.intro + DT);
    expect(state.clash!.phase).toBe('letters');
    run(state, CLASH.letterTime + DT);
    expect(state.clash!.index).toBe(1);
    expect(state.clash!.answers['a0']![0]).toBeNull();
  });

  it('if nobody types anything, both fall for a long time and no ulti goes off', () => {
    const state = countered();
    const events = play(state, { a0: silent, b0: silent });
    expect(events.some((e) => e.type === 'clash-result' && e.winner === 'none')).toBe(true);
    expect(player(state, 'a0').stunTime).toBeGreaterThan(TACKLE.stunDuration * 2 - 0.5);
    expect(player(state, 'b0').stunTime).toBeGreaterThan(TACKLE.stunDuration * 2 - 0.5);
    expect(run(state, 2).some((e) => e.type === 'ulti')).toBe(false);
  });

  it('online, counts the reaction time the player saw, if believable', () => {
    const state = countered();
    run(state, CLASH.intro + DT);
    const letter = state.clash!.letters[0]!;
    run(state, 0.3);
    // The key arrives late (network) but the player reacted in 0.2 s on their screen.
    step(state, { a0: input({ clashKey: letter, clashTime: 0.2 }) });
    expect(state.clash!.answers['a0']![0]).toBeCloseTo(0.2);
  });

  it('is played by bots too: a hard bot beats an easy one most of the time', () => {
    let hardWins = 0;
    for (let round = 0; round < 10; round++) {
      const state = countered();
      const hard = new BotBrain('a0', 'hard', round + 1);
      const easy = new BotBrain('b0', 'easy', round + 100);
      const events: GameEvent[] = [];
      for (let t = 0; t < 20 && state.clash; t += DT) {
        step(state, { a0: hard.think(state, DT), b0: easy.think(state, DT) });
        events.push(...state.events);
      }
      if (events.some((e) => e.type === 'clash-result' && e.winner === 'attacker')) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(7);
  });

  it('bots counter an offensive ulti started right next to them', () => {
    const state = duel({ a0: 'flash-dribble', b0: 'wall' });
    player(state, 'a0').position = vec3(0, 0, 0);
    player(state, 'b0').position = vec3(1.5, 0, 0);
    state.ball.position = vec3(0.8, 0.35, 0.5);
    player(state, 'a0').gauge = ULTI.gaugeMax;
    player(state, 'b0').gauge = ULTI.gaugeMax;
    const bot = new BotBrain('b0', 'hard', 3);
    for (let t = 0; t < 1 && !state.clash; t += DT)
      step(state, { a0: input({ ulti: true }), b0: bot.think(state, DT) });
    expect(state.clash).not.toBeNull();
  });
});
