import { describe, expect, it } from 'vitest';
import { createGame, type GameEvent, type SnapshotMessage } from '@crazy-strikerz/shared';
import { SnapshotBuffer, type InterpolatedFrame } from '../../src/session/interpolation.ts';

/** A snapshot whose ball x equals its tick: the drawn ball x tells which tick is on screen. */
const snapshot = (tick: number, events: GameEvent[] = []): SnapshotMessage => {
  const state = createGame({ players: [] });
  state.tick = tick;
  state.ball.position.x = tick;
  return { ...state, events, acks: {} };
};

const drawnTick = ({ from, to, alpha }: InterpolatedFrame) =>
  from.ball.position.x + (to.ball.position.x - from.ball.position.x) * alpha;

/** A tiny seeded random, so the "bad wifi" is the same at every run. */
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('snapshot buffer', () => {
  it('draws nothing before the first snapshot', () => {
    expect(new SnapshotBuffer().advance(1 / 60)).toBeNull();
  });

  it('plays a bad wifi back at a steady pace', () => {
    // Snapshots every 2 ticks (30 Hz), each delayed by 0 to 80 ms at random. The connection keeps them
    // in order, so a late one holds back the next ones: they arrive in bursts.
    const rand = random(7);
    let previous = 0;
    const arrivals = Array.from({ length: 600 }, (_, i) => {
      previous = Math.max(previous, (i * 2) / 60 + rand() * 0.08);
      return { at: previous, tick: i * 2 };
    });

    const buffer = new SnapshotBuffer();
    const frame = 1 / 60;
    const steps: number[] = [];
    let last: number | null = null;
    for (let time = 0, next = 0; time < 18; time += frame) {
      while (next < arrivals.length && arrivals[next]!.at <= time)
        buffer.push(snapshot(arrivals[next++]!.tick));
      const drawn = buffer.advance(frame);
      if (!drawn) continue;
      const tick = drawnTick(drawn);
      if (last !== null && time > 2) steps.push(tick - last);
      last = tick;
    }
    // Never backward, never frozen, never jumping: about one tick per frame.
    expect(Math.min(...steps)).toBeGreaterThan(0.75);
    expect(Math.max(...steps)).toBeLessThan(1.25);
  });

  it('gives each event once, when the drawing reaches its snapshot', () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(0));
    buffer.push(snapshot(2, [{ type: 'kickoff' }]));
    const events: GameEvent[] = [];
    for (let i = 0; i < 30; i++) events.push(...buffer.advance(1 / 60)!.events);
    expect(events).toEqual([{ type: 'kickoff' }]);
  });

  it('ignores a snapshot older than the last one', () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(10));
    buffer.push(snapshot(8));
    expect(buffer.latest!.tick).toBe(10);
  });

  it('starts over when a rematch restarts the ticks from 0', () => {
    const buffer = new SnapshotBuffer();
    for (let tick = 0; tick <= 600; tick += 2) buffer.push(snapshot(tick));
    buffer.advance(1 / 60);
    buffer.push(snapshot(0));
    expect(drawnTick(buffer.advance(1 / 60)!)).toBe(0);
  });
});
