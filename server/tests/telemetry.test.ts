import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createGame, TICK_RATE, type GameEvent } from '@crazy-strikerz/shared';
import { Telemetry } from '../src/telemetry.ts';

const game = () =>
  createGame({
    players: [
      { id: 'a', team: 0 },
      { id: 'b', team: 0 },
      { id: 'c', team: 1 },
      { id: 'd', team: 1 },
    ],
  });

describe('ulti telemetry', () => {
  it('counts the uses, the goals within 5 s, and the results of the teams that used each ulti', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'crazy-strikerz-')), 'ultis.jsonl');
    const telemetry = new Telemetry(file);
    const match = telemetry.match();
    const state = game();
    const at = (tick: number, events: GameEvent[]) => {
      state.tick = tick;
      match.observe(state, events);
    };
    at(100, [{ type: 'ulti', playerId: 'a', kind: 'fire-shot', team: 0 }]);
    at(100 + 3 * TICK_RATE, [{ type: 'goal', team: 0, scorerId: 'a' }]);
    at(1000, [{ type: 'ulti', playerId: 'c', kind: 'wall', team: 1 }]);
    // A goal more than 5 s later is not credited to the wall.
    at(1000 + 8 * TICK_RATE, [{ type: 'goal', team: 1, scorerId: 'c' }]);
    at(5000, [{ type: 'end', winner: 0 }]);

    expect(telemetry.summary()['fire-shot']).toEqual({
      uses: 1,
      goalsWithin5s: 1,
      wins: 1,
      losses: 0,
      goalRate: 1,
    });
    expect(telemetry.summary().wall).toMatchObject({ uses: 1, goalsWithin5s: 0, wins: 0, losses: 1 });

    await telemetry.flush();
    const lines = (await readFile(file, 'utf8'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    expect(lines.map((l) => l.type)).toEqual(['ulti', 'goal-after-ulti', 'ulti', 'match']);
    expect(lines[1]).toMatchObject({ kind: 'fire-shot', seconds: 3, mode: '2v' });
  });
});
