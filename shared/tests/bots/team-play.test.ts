import { describe, expect, it } from 'vitest';
import { BotBrain } from '../../src/bots/bot-brain.ts';
import { findPass, passCharge, pickChaser, possession, supportSpot } from '../../src/bots/team-play.ts';
import { DT, KICK } from '../../src/constants.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { stepBall } from '../../src/physics/ball.ts';
import { computeKickVelocity } from '../../src/player/kick.ts';
import { createGame, step } from '../../src/simulation.ts';
import type { GameState } from '../../src/state.ts';
import { FIELD_1V1, makeBall } from '../helpers.ts';

/** A 2v2 with every player and the ball placed by hand. */
const place = (
  positions: Record<'a0' | 'a1' | 'b0' | 'b1', [number, number]>,
  ball: [number, number],
): GameState => {
  const state = createGame({
    players: [
      { id: 'a0', team: 0 },
      { id: 'a1', team: 0 },
      { id: 'b0', team: 1 },
      { id: 'b1', team: 1 },
    ],
  });
  for (const p of state.players) {
    const [x, z] = positions[p.id as keyof typeof positions];
    p.position = vec3(x, 0, z);
  }
  state.ball.position = vec3(ball[0], 0.35, ball[1]);
  return state;
};

describe('team play', () => {
  it('sends exactly the closest player of the team to the ball', () => {
    const state = place({ a0: [0, 0], a1: [5, 0], b0: [10, 0], b1: [12, 0] }, [6, 0]);
    expect(pickChaser(state, 0, state.ball.position)?.id).toBe('a1');
    expect(pickChaser(state, 1, state.ball.position)?.id).toBe('b0');
  });

  it('knows who has the ball, and when it is loose', () => {
    expect(possession(place({ a0: [0, 0], a1: [-5, 0], b0: [10, 0], b1: [12, 0] }, [0.5, 0]), 0)).toBe(
      'ours',
    );
    expect(possession(place({ a0: [0, 0], a1: [-5, 0], b0: [10, 0], b1: [12, 0] }, [10.5, 0]), 0)).toBe(
      'theirs',
    );
    expect(possession(place({ a0: [0, 0], a1: [-5, 0], b0: [2, 0], b1: [12, 0] }, [1, 0]), 0)).toBe('loose');
  });

  it('gets the teammate of the carrier open beside them, a bit ahead', () => {
    const state = place({ a0: [0, 3], a1: [-10, -5], b0: [15, 0], b1: [18, 0] }, [0.5, 3]);
    const spot = supportSpot(state, state.players[1]!, state.players[0]);
    expect(spot.x).toBeGreaterThan(0.5);
    expect(Math.abs(spot.z - 3)).toBeGreaterThan(4);
  });

  it('passes to a free teammate further forward, never through an opponent', () => {
    const open = place({ a0: [0, 0], a1: [12, 6], b0: [5, -8], b1: [-6, 0] }, [0.5, 0]);
    expect(findPass(open, open.players[0]!)?.to.id).toBe('a1');
    const blocked = place({ a0: [0, 0], a1: [12, 6], b0: [6, 3], b1: [-6, 0] }, [0.5, 0]);
    expect(findPass(blocked, blocked.players[0]!)).toBeNull();
  });

  it('kicks a pass hard enough to reach the teammate, and harder for a longer pass', () => {
    expect(passCharge(20)).toBeGreaterThan(passCharge(8));
    for (const distance of [8, 15, 22]) {
      const ball = makeBall(vec3(0, 0.35, 0), computeKickVelocity(passCharge(distance), 0, 0));
      for (let t = 0; t < 4; t += DT) stepBall(ball, FIELD_1V1, DT, []);
      expect(ball.position.x).toBeGreaterThan(distance - 1);
    }
    expect(passCharge(1000)).toBeLessThanOrEqual(KICK.maxCharge);
  });

  it('makes bots of the same team pass to each other in a 2v2', () => {
    let passes = 0;
    for (const seed of [1, 2, 3]) {
      const state = createGame({
        players: [
          { id: 'a0', team: 0 },
          { id: 'a1', team: 0 },
          { id: 'b0', team: 1 },
          { id: 'b1', team: 1 },
        ],
        duration: 120,
      });
      const bots = state.players.map((p, i) => new BotBrain(p.id, 'normal', seed * 10 + i));
      let last: string | null = null;
      for (let t = 0; t < 120; t += DT) {
        step(state, Object.fromEntries(bots.map((b) => [b.playerId, b.think(state, DT)])));
        for (const e of state.events) {
          if (e.type !== 'kick') continue;
          if (last && last !== e.playerId && last[0] === e.playerId[0]) passes++;
          last = e.playerId;
        }
      }
    }
    expect(passes).toBeGreaterThan(5);
  });
});
