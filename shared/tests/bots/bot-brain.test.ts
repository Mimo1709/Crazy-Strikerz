import { describe, expect, it } from 'vitest';
import { BotBrain } from '../../src/bots/bot-brain.ts';
import { BOT_SKILLS, DIFFICULTIES, type Difficulty } from '../../src/bots/difficulty.ts';
import { DT } from '../../src/constants.ts';
import type { PlayerInput } from '../../src/input.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { createGame, step } from '../../src/simulation.ts';
import type { GameEvent, GameState } from '../../src/state.ts';
import { input } from '../helpers.ts';

const distXZ = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Runs a game where some players are bots and the others send fixed inputs. */
const simulate = (
  state: GameState,
  bots: BotBrain[],
  seconds: number,
  humans: Record<string, PlayerInput> = {},
  until?: (state: GameState, events: GameEvent[]) => boolean,
): { events: GameEvent[]; time: number } => {
  const events: GameEvent[] = [];
  let time = 0;
  for (; time < seconds; time += DT) {
    const inputs: Record<string, PlayerInput> = { ...humans };
    for (const bot of bots) inputs[bot.playerId] = bot.think(state, DT);
    step(state, inputs);
    events.push(...state.events);
    if (until?.(state, state.events)) break;
  }
  return { events, time };
};

const soloBotGame = (difficulty: Difficulty, seed = 1) => {
  const state = createGame({ players: [{ id: 'bot', team: 1 }], duration: 600 });
  return { state, bot: new BotBrain('bot', difficulty, seed) };
};

const timeToFirstGoal = (difficulty: Difficulty, seed: number) => {
  const { state, bot } = soloBotGame(difficulty, seed);
  return simulate(state, [bot], 120, {}, (s) => s.match.score[1] > 0).time;
};

describe('bot', () => {
  it('waits during the countdown, facing the goal it attacks', () => {
    const { state, bot } = soloBotGame('normal');
    const first = bot.think(state, DT);
    expect(first.moveZ).toBe(0);
    expect(first.aimYaw).toBe(Math.PI);
  });

  it('runs to the ball after the kick-off', () => {
    const { state, bot } = soloBotGame('normal');
    simulate(state, [bot], 3.05);
    const before = distXZ(state.players[0]!.position, state.ball.position);
    simulate(state, [bot], 0.5);
    expect(distXZ(state.players[0]!.position, state.ball.position)).toBeLessThan(before - 2);
  });

  it.each(DIFFICULTIES)('scores alone in the right goal (%s)', (difficulty) => {
    const { state, bot } = soloBotGame(difficulty);
    simulate(state, [bot], 60, {}, (s) => s.match.score[1] > 0);
    expect(state.match.score).toEqual([0, 1]);
  });

  it('is quicker to score in hard than in easy', () => {
    const seeds = [1, 2, 3, 4, 5];
    const average = (d: Difficulty) =>
      seeds.reduce((sum, s) => sum + timeToFirstGoal(d, s), 0) / seeds.length;
    expect(average('hard')).toBeLessThan(average('easy'));
  });

  it('comes back to defend between the ball and its goal', () => {
    const state = createGame({
      players: [
        { id: 'human', team: 0 },
        { id: 'bot', team: 1 },
      ],
    });
    const bot = new BotBrain('bot', 'normal');
    simulate(state, [bot], 3.05);
    // The human has the ball deep in the bot's half (the bot defends the +x goal).
    state.players[0]!.position = vec3(13, 0, 4);
    state.ball.position = vec3(14, 0.35, 4);
    state.players[1]!.position = vec3(-5, 0, 0);
    simulate(state, [bot], 3, { human: input() });
    expect(state.players[1]!.position.x).toBeGreaterThan(14);
  });

  it('tackles an opponent running at its goal, more often in hard than in easy', () => {
    const tackles = (difficulty: Difficulty) =>
      [1, 2, 3, 4, 5, 6].filter((seed) => {
        const state = createGame({
          players: [
            { id: 'human', team: 0 },
            { id: 'bot', team: 1 },
          ],
        });
        const bot = new BotBrain('bot', difficulty, seed);
        simulate(state, [bot], 3.05);
        state.players[0]!.position = vec3(6, 0, 0);
        state.ball.position = vec3(7, 0.35, 0);
        state.players[1]!.position = vec3(18, 0, 0);
        const { events } = simulate(state, [bot], 5, { human: input({ moveZ: 1, aimYaw: 0 }) }, (_, e) =>
          e.some((x) => x.type === 'stun'),
        );
        return events.some((e) => e.type === 'stun' && e.by === 'bot' && e.playerId === 'human');
      }).length;
    const hard = tackles('hard');
    expect(hard).toBeGreaterThanOrEqual(3);
    expect(hard).toBeGreaterThanOrEqual(tackles('easy'));
  });

  it('in hard, slides at once at an opponent who has the ball nearby', () => {
    const state = createGame({
      players: [
        { id: 'human', team: 0 },
        { id: 'bot', team: 1 },
      ],
    });
    const bot = new BotBrain('bot', 'hard');
    simulate(state, [bot], 3.05);
    state.players[0]!.position = vec3(5, 0, 2);
    state.ball.position = vec3(5.8, 0.35, 2);
    state.players[1]!.position = vec3(8, 0, 2);
    const { events, time } = simulate(state, [bot], 2, { human: input({ moveZ: 1, aimYaw: 0 }) }, (_, e) =>
      e.some((x) => x.type === 'stun'),
    );
    expect(events).toContainEqual({ type: 'stun', playerId: 'human', by: 'bot' });
    expect(time).toBeLessThan(0.5);
  });

  it('in hard, shoots at the side of the goal the opponent does not cover', () => {
    const state = createGame({
      players: [
        { id: 'human', team: 0 },
        { id: 'bot', team: 1 },
      ],
    });
    const bot = new BotBrain('bot', 'hard');
    simulate(state, [bot], 3.05);
    // The bot attacks the -x goal; the human stands in front of its left half (z < 0).
    state.players[0]!.position = vec3(-20, 0, -2);
    state.players[1]!.position = vec3(-8, 0, 0);
    state.ball.position = vec3(-9, 0.35, 0);
    const { events } = simulate(state, [bot], 3, { human: input({ aimYaw: Math.PI }) }, (_, e) =>
      e.some((x) => x.type === 'kick'),
    );
    expect(events.some((e) => e.type === 'kick')).toBe(true);
    expect(state.ball.velocity.z).toBeGreaterThan(0);
  });

  it('wins every match against a normal bot in hard', () => {
    for (const seed of [1, 2, 3]) {
      const state = createGame({
        players: [
          { id: 'normal', team: 0 },
          { id: 'hard', team: 1 },
        ],
        duration: 60,
      });
      simulate(
        state,
        [new BotBrain('normal', 'normal', seed), new BotBrain('hard', 'hard', seed + 10)],
        200,
        {},
        (s) => s.match.phase === 'ended',
      );
      expect(state.match.score[1]).toBeGreaterThan(state.match.score[0]);
    }
  });

  it('gets better with the difficulty', () => {
    const [easy, normal, hard] = [BOT_SKILLS.easy, BOT_SKILLS.normal, BOT_SKILLS.hard];
    expect(easy.reactionTime).toBeGreaterThan(normal.reactionTime);
    expect(normal.reactionTime).toBeGreaterThan(hard.reactionTime);
    expect(easy.aimError).toBeGreaterThan(hard.aimError);
    expect(easy.speed).toBeLessThan(hard.speed);
  });
});
