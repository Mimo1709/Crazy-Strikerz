import type { Team } from '../state.ts';

/** Every account starts ranked here. */
export const RATING_START = 1000;
/** How many points a match is worth at most (half of it for an even match). */
export const ELO_K = 32;
/** The rating never goes under this: a bad streak does not bury a player. */
export const RATING_FLOOR = 0;

/** The ranks of the ranked queue, from the rating. */
export interface Tier {
  /** File name of its emblem: `ranks/<id>.png`. */
  id: string;
  name: string;
  icon: string;
  /** First rating of this rank. */
  min: number;
}

export const TIERS: readonly Tier[] = [
  { id: 'bronze', name: 'Bronze', icon: '🥉', min: 0 },
  { id: 'argent', name: 'Argent', icon: '🥈', min: 1100 },
  { id: 'or', name: 'Or', icon: '🥇', min: 1250 },
  { id: 'platine', name: 'Platine', icon: '💠', min: 1400 },
  { id: 'diamant', name: 'Diamant', icon: '💎', min: 1550 },
  { id: 'legende', name: 'Légende', icon: '👑', min: 1700 },
];

export const tierOf = (rating: number): Tier =>
  [...TIERS].reverse().find((t) => rating >= t.min) ?? TIERS[0]!;

/** The chance team A beats team B, from their average ratings (classic Elo, 400 points = 10 to 1). */
export const expectedScore = (a: number, b: number): number => 1 / (1 + 10 ** ((b - a) / 400));

const average = (ratings: readonly number[]): number =>
  ratings.length ? ratings.reduce((sum, r) => sum + r, 0) / ratings.length : RATING_START;

/**
 * The points each team wins (or loses) in a ranked match: team ratings are their players' average, and every
 * player of a team gets the same change. Beating a stronger team earns more, losing to a weaker one costs more.
 */
export const ratingChanges = (
  ratings: Record<Team, readonly number[]>,
  winner: Team | null,
): Record<Team, number> => {
  const expected = expectedScore(average(ratings[0]), average(ratings[1]));
  const score = winner === null ? 0.5 : winner === 0 ? 1 : 0;
  const change = Math.round(ELO_K * (score - expected));
  return { 0: change, 1: -change };
};

/** A rating after a change, never under the floor. */
export const applyChange = (rating: number, change: number): number =>
  Math.max(RATING_FLOOR, rating + change);
