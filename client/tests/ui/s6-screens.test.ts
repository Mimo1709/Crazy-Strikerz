import { describe, expect, it } from 'vitest';
import {
  emptyStats,
  type LeaderboardEntry,
  type MatchHistoryEntry,
  type UltiBalance,
} from '@crazy-strikerz/shared';
import { percent, verdict } from '../../src/ui/screens/balance.ts';
import { historyLine, playedAgo } from '../../src/ui/screens/history.ts';
import { withGaps } from '../../src/ui/screens/leaderboard.ts';
import { formatDistance, summaryRows } from '../../src/ui/screens/match-summary.ts';

describe('end-of-match summary', () => {
  it('lists team 1 then team 2, the best first, with the MVP and the local player', () => {
    const stats = emptyStats();
    const rows = summaryRows(
      {
        players: [
          { id: 'b', team: 1, stats, score: 3 },
          { id: 'a2', team: 0, stats, score: 2 },
          { id: 'a1', team: 0, stats, score: 9 },
        ],
        mvp: 'a1',
      },
      (id) => id.toUpperCase(),
      'b',
    );
    expect(rows.map((r) => r.id)).toEqual(['a1', 'a2', 'b']);
    expect(rows[0]).toMatchObject({ name: 'A1', mvp: true, me: false });
    expect(rows[2]!.me).toBe(true);
  });

  it('shows distances in metres, then kilometres', () => {
    expect(formatDistance(850.4)).toBe('850 m');
    expect(formatDistance(1234)).toBe('1,2 km');
  });
});

describe('match history', () => {
  const now = Date.parse('2026-12-17T10:00:00Z');
  const entry: MatchHistoryEntry = {
    at: '2026-12-17T09:55:00Z',
    mode: '2v2',
    ranked: true,
    result: 'win',
    score: [3, 1],
    stats: { ...emptyStats(), goals: 2, tackles: 1 },
    mvp: true,
    ratingChange: 18,
  };

  it('says how long ago a match was played', () => {
    expect(playedAgo('2026-12-17T09:59:40Z', now)).toBe('à l’instant');
    expect(playedAgo(entry.at, now)).toBe('il y a 5 min');
    expect(playedAgo('2026-12-17T07:00:00Z', now)).toBe('il y a 3 h');
  });

  it('sums a match up in one line', () => {
    expect(historyLine(entry, now)).toMatchObject({
      result: 'Victoire',
      score: '3 - 1',
      kind: 'Classé 2v2',
      details: '2 buts · 1 tacle',
      rating: '+18 pts',
      mvp: true,
    });
    expect(historyLine({ ...entry, ranked: false, ratingChange: null }, now).rating).toBeNull();
  });
});

describe('leaderboard', () => {
  const line = (position: number): LeaderboardEntry => ({
    position,
    name: `J${position}`,
    tag: 'X',
    rating: 1000,
    rankedMatches: 1,
    me: false,
  });

  it('marks the gap before a player far down the leaderboard', () => {
    expect(withGaps([line(1), line(2), line(40)]).map((e) => e?.position ?? null)).toEqual([1, 2, null, 40]);
  });
});

describe('ulti balance', () => {
  const ulti = (wins: number, losses: number): UltiBalance => ({
    uses: 10,
    goalsWithin5s: 0,
    wins,
    losses,
    winRate: wins + losses ? wins / (wins + losses) : 0,
    goalRate: 0,
  });

  it('calls an ulti balanced between 45 and 55 % of wins', () => {
    expect(verdict(ulti(5, 5))).toBe('équilibré');
    expect(verdict(ulti(7, 3))).toBe('trop fort');
    expect(verdict(ulti(3, 7))).toBe('trop faible');
    expect(verdict(ulti(0, 0))).toBe('—');
    expect(percent(0.474)).toBe('47 %');
  });
});
