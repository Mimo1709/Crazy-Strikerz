import { describe, expect, it } from 'vitest';
import { createGame, type SnapshotMessage } from '@crazy-strikerz/shared';
import { BadLink, parseBadNetwork } from '../../src/session/bad-network.ts';
import { SnapshotBuffer } from '../../src/session/interpolation.ts';

/** A tiny seeded random, so the bad connection is the same at every run. */
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('bad connection simulator', () => {
  it('is off unless the address asks for it', () => {
    expect(parseBadNetwork('')).toBeNull();
    expect(parseBadNetwork('?partie=ABCDE')).toBeNull();
    expect(parseBadNetwork('?lag=150&loss=10')).toEqual({ lag: 150, jitter: 0, loss: 0.1 });
    expect(parseBadNetwork('?lag=-5&loss=500')).toEqual({ lag: 0, jitter: 0, loss: 0.9 });
  });

  it('delays messages, loses some, and keeps the others in order', () => {
    const received: number[] = [];
    const link = new BadLink({ lag: 100, jitter: 80, loss: 0.2 }, (m: number) => received.push(m), random(3));
    for (let i = 0; i < 200; i++) link.send(i, i * 10);
    link.flush(1000);
    expect(received.every((m) => m * 10 + 100 <= 1000)).toBe(true);
    link.flush(10_000);
    expect(received.length).toBeGreaterThan(130);
    expect(received.length).toBeLessThan(190);
    expect([...received].sort((a, b) => a - b)).toEqual(received);
  });

  it('keeps the opponent and the ball moving forward on a very bad connection', () => {
    // 150 ms of lag, ± 60 ms, 10 % of the snapshots lost.
    const buffer = new SnapshotBuffer();
    const link = new BadLink(
      { lag: 150, jitter: 60, loss: 0.1 },
      (s: SnapshotMessage) => buffer.push(s),
      random(11),
    );
    const steps: number[] = [];
    let last: number | null = null;
    for (let frame = 0; frame < 60 * 20; frame++) {
      const now = (frame * 1000) / 60;
      if (frame % 2 === 0) {
        const state = createGame({ players: [] });
        state.tick = frame;
        state.ball.position.x = frame;
        link.send({ ...state, acks: {} }, now);
      }
      link.flush(now);
      const drawn = buffer.advance(1 / 60);
      if (!drawn) continue;
      const tick =
        drawn.from.ball.position.x + (drawn.to.ball.position.x - drawn.from.ball.position.x) * drawn.alpha;
      if (last !== null && frame > 120) steps.push(tick - last);
      last = tick;
    }
    // Never backward, no jumps, and frozen on fewer than 2 % of the frames.
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(2.5);
    expect(steps.filter((s) => s === 0).length / steps.length).toBeLessThan(0.02);
  });
});
