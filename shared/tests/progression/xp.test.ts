import { describe, expect, it } from 'vitest';
import { levelOf, matchResult, rankOf, xpForMatch, XP, type MatchRecord } from '../../src/progression/xp.ts';

const record = (patch: Partial<MatchRecord> = {}): MatchRecord => ({
  result: 'loss',
  goals: 0,
  vsBots: null,
  ...patch,
});

describe('XP earned by a match', () => {
  it('always rewards playing, even a defeat', () => {
    expect(xpForMatch(record())).toBe(XP.played);
  });

  it('rewards a win more than a draw, and a draw more than a defeat', () => {
    const loss = xpForMatch(record({ result: 'loss' }));
    const draw = xpForMatch(record({ result: 'draw' }));
    const win = xpForMatch(record({ result: 'win' }));
    expect(draw).toBeGreaterThan(loss);
    expect(win).toBeGreaterThan(draw);
  });

  it('adds a bonus per goal, up to a limit', () => {
    expect(xpForMatch(record({ goals: 2 }))).toBe(XP.played + 2 * XP.perGoal);
    expect(xpForMatch(record({ goals: 50 }))).toBe(XP.played + XP.maxGoals * XP.perGoal);
  });

  it('gives less against bots, and more against harder ones', () => {
    const online = xpForMatch(record({ result: 'win', goals: 3 }));
    const easy = xpForMatch(record({ result: 'win', goals: 3, vsBots: 'easy' }));
    const hard = xpForMatch(record({ result: 'win', goals: 3, vsBots: 'hard' }));
    expect(easy).toBeLessThan(hard);
    expect(hard).toBeLessThan(online);
    expect(Number.isInteger(easy)).toBe(true);
  });
});

describe('result of a match for a team', () => {
  it('is a win, a draw or a loss', () => {
    expect(matchResult(0, 0)).toBe('win');
    expect(matchResult(1, 0)).toBe('loss');
    expect(matchResult(null, 1)).toBe('draw');
  });
});

describe('levels', () => {
  it('starts at level 1 with no XP', () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, needed: XP.firstLevel });
  });

  it('goes up a level once enough XP is earned, the next one asking a bit more', () => {
    expect(levelOf(XP.firstLevel - 1).level).toBe(1);
    const two = levelOf(XP.firstLevel);
    expect(two).toEqual({ level: 2, into: 0, needed: XP.firstLevel + XP.stepPerLevel });
    expect(levelOf(XP.firstLevel + 30)).toMatchObject({ level: 2, into: 30 });
  });

  it('never goes below level 1, whatever it is given', () => {
    expect(levelOf(-50).level).toBe(1);
    expect(levelOf(Number.NaN).level).toBe(1);
  });

  it('keeps climbing for a long time', () => {
    expect(levelOf(100_000).level).toBeGreaterThan(30);
  });
});

describe('ranks', () => {
  it('goes from Débutant to Légende as the level grows', () => {
    expect(rankOf(1).name).toBe('Débutant');
    expect(rankOf(5).name).toBe('Amateur');
    expect(rankOf(99).name).toBe('Légende');
  });

  it('never goes down a rank when the level goes up', () => {
    let previous = rankOf(1).min;
    for (let level = 1; level < 80; level++) {
      expect(rankOf(level).min).toBeGreaterThanOrEqual(previous);
      previous = rankOf(level).min;
    }
  });
});
