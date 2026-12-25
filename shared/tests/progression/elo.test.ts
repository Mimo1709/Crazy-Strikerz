import { describe, expect, it } from 'vitest';
import {
  applyChange,
  ELO_K,
  expectedScore,
  RATING_START,
  ratingChanges,
  tierOf,
  TIERS,
} from '../../src/progression/elo.ts';

describe('ranked rating (Elo)', () => {
  it('gives an even match a 50 % chance', () => {
    expect(expectedScore(1200, 1200)).toBe(0.5);
    expect(expectedScore(1400, 1000)).toBeCloseTo(10 / 11);
  });

  it('moves the winners up and the losers down by the same points', () => {
    const changes = ratingChanges({ 0: [1000, 1000], 1: [1000, 1000] }, 0);
    expect(changes).toEqual({ 0: ELO_K / 2, 1: -ELO_K / 2 });
  });

  it('pays more for beating a stronger team than a weaker one', () => {
    const upset = ratingChanges({ 0: [900], 1: [1300] }, 0)[0];
    const expected = ratingChanges({ 0: [1300], 1: [900] }, 0)[0];
    expect(upset).toBeGreaterThan(expected);
  });

  it('changes nothing on a draw between equals, and takes team averages', () => {
    expect(ratingChanges({ 0: [1000], 1: [1000] }, null)[0]).toBe(0);
    expect(ratingChanges({ 0: [800, 1200], 1: [1000] }, null)[0]).toBe(0);
  });

  it('never drops under zero', () => {
    expect(applyChange(10, -30)).toBe(0);
  });
});

describe('ranks', () => {
  it('go from Bronze to Légende, a new player starting in Bronze', () => {
    expect(TIERS[0]!.name).toBe('Bronze');
    expect(TIERS.at(-1)!.name).toBe('Légende');
    expect(tierOf(RATING_START).name).toBe('Bronze');
    expect(tierOf(1250).name).toBe('Or');
    expect(tierOf(5000).name).toBe('Légende');
  });
});
