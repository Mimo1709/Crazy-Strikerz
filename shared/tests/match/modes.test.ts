import { HALF_LENGTH, HALF_WIDTH } from '../helpers.ts';
import { describe, expect, it } from 'vitest';
import { MODES, TEAM_SIZE } from '../../src/match/modes.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { createGame, step } from '../../src/simulation.ts';

const game = (size: number) =>
  createGame({
    players: Array.from({ length: size * 2 }, (_, i) => ({ id: `p${i}`, team: (i % 2) as 0 | 1 })),
  });

describe('modes', () => {
  it('gives bigger teams a bigger pitch', () => {
    const [one, two, three] = [game(1).field, game(2).field, game(3).field];
    expect(one).toEqual({ length: 50, width: 32 });
    expect(two.length).toBeGreaterThan(one.length);
    expect(two.width).toBeGreaterThan(one.width);
    expect(three.length).toBeGreaterThan(two.length);
    expect(three.width).toBeGreaterThan(two.width);
  });

  it('sizes the pitch after the bigger team when they differ (2 against 1)', () => {
    const state = createGame({
      players: [
        { id: 'a', team: 0 },
        { id: 'b', team: 0 },
        { id: 'c', team: 1 },
      ],
    });
    expect(state.field).toEqual(game(2).field);
  });

  it('plays on the whole bigger pitch: walls and goals are moved out', () => {
    const state = game(3);
    const half = state.field.length / 2;
    // Where the 1v1 end wall stands, the 3v3 ball keeps rolling…
    state.match.phase = 'playing';
    state.ball.position = vec3(HALF_LENGTH - 1, 0.35, 10);
    state.ball.velocity = vec3(10, 0, 0);
    for (let i = 0; i < 30; i++) step(state, {});
    expect(state.ball.position.x).toBeGreaterThan(HALF_LENGTH);
    // …and a goal is scored in the far goal only.
    state.ball.position = vec3(half + 1, 0.35, 0);
    state.ball.velocity = vec3();
    step(state, {});
    expect(state.match.score).toEqual([1, 0]);
  });

  it.each(MODES)('puts every player of a %s in their own half, apart from each other', (mode) => {
    const size = TEAM_SIZE[mode];
    const players = Array.from({ length: size * 2 }, (_, i) => ({ id: `p${i}`, team: (i % 2) as 0 | 1 }));
    const state = createGame({ players });
    expect(state.players).toHaveLength(size * 2);
    for (const p of state.players) {
      expect(Math.sign(p.position.x)).toBe(p.team === 0 ? -1 : 1);
      expect(Math.abs(p.position.x)).toBeLessThan(HALF_LENGTH);
      expect(Math.abs(p.position.z)).toBeLessThan(HALF_WIDTH);
    }
    for (const a of state.players)
      for (const b of state.players)
        if (a !== b)
          expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)).toBeGreaterThan(2);
  });
});
