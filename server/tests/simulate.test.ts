import { describe, expect, it } from 'vitest';
import { ULTI_KINDS } from '@crazy-strikerz/shared';
import { balanceOf, drawUltis, readSimulation, seededRandom, simulate } from '../src/balance/simulate.ts';

describe('ulti balance simulation', () => {
  it('gives every team different ultis', () => {
    const random = seededRandom(7);
    for (let i = 0; i < 20; i++) {
      const ultis = drawUltis(3, random);
      expect(new Set(ultis).size).toBe(3);
    }
  });

  it('plays bot matches to the end and measures the ultis, the same way for the same seed', () => {
    const a = simulate({ matches: 3, mode: '2v2', duration: 60, seed: 3 });
    const b = simulate({ matches: 3, mode: '2v2', duration: 60, seed: 3 });
    expect(a).toEqual(b);
    const uses = ULTI_KINDS.reduce((sum, kind) => sum + a.ultis[kind].uses, 0);
    expect(uses).toBeGreaterThan(0);
    for (const kind of ULTI_KINDS) {
      expect(a.ultis[kind].winRate).toBeGreaterThanOrEqual(0);
      expect(a.ultis[kind].winRate).toBeLessThanOrEqual(1);
    }
  }, 30_000);

  it('turns totals into rates', () => {
    const empty = { uses: 0, goalsWithin5s: 0, wins: 0, losses: 0 };
    const balance = balanceOf({
      'fire-shot': { uses: 10, goalsWithin5s: 4, wins: 3, losses: 1 },
      'flash-dribble': empty,
      wall: empty,
      freeze: empty,
    });
    expect(balance['fire-shot']).toMatchObject({ goalRate: 0.4, winRate: 0.75 });
    expect(balance.wall.winRate).toBe(0);
  });

  it('reads the saved simulation, or nothing when there is none', async () => {
    expect(await readSimulation(new URL('./nope.json', import.meta.url))).toBeNull();
    const saved = await readSimulation();
    expect(saved?.results.map((r) => r.mode)).toEqual(['2v2', '3v3']);
  });
});
