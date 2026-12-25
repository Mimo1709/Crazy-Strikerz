import type { Difficulty } from '../bots/difficulty.ts';
import type { Team } from '../state.ts';

/** How much experience each part of a match is worth, and how the levels grow. */
export const XP = {
  /** Every match finished, even lost: playing is what makes progress. */
  played: 40,
  win: 60,
  draw: 25,
  perGoal: 10,
  /** Goals beyond this one bring nothing more (no farming against an empty goal). */
  maxGoals: 5,
  /** Against bots, the XP is multiplied by this: less than against real players. */
  botFactor: { easy: 0.3, normal: 0.5, hard: 0.7 } satisfies Record<Difficulty, number>,
  /** XP from level 1 to level 2… */
  firstLevel: 100,
  /** …and each next level asks for this much more. */
  stepPerLevel: 50,
} as const;

export type MatchResult = 'win' | 'draw' | 'loss';

/** What a finished match says about one player, to reward it. */
export interface MatchRecord {
  result: MatchResult;
  goals: number;
  /** The level of the bots for a match against them, null against real players. */
  vsBots: Difficulty | null;
}

/** The result of a match for one team, from the winner (null = draw). */
export const matchResult = (winner: Team | null, team: Team): MatchResult =>
  winner === null ? 'draw' : winner === team ? 'win' : 'loss';

export const xpForMatch = ({ result, goals, vsBots }: MatchRecord): number => {
  const scored = Math.min(Math.max(0, Math.floor(goals)), XP.maxGoals);
  const base =
    XP.played + (result === 'win' ? XP.win : result === 'draw' ? XP.draw : 0) + scored * XP.perGoal;
  return Math.round(base * (vsBots ? XP.botFactor[vsBots] : 1));
};

export interface Level {
  level: number;
  /** XP earned since the start of this level. */
  into: number;
  /** XP this level asks for to reach the next one. */
  needed: number;
}

/** The level reached with this much XP in total. */
export const levelOf = (xp: number): Level => {
  let left = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  let level = 1;
  let needed: number = XP.firstLevel;
  while (left >= needed) {
    left -= needed;
    level += 1;
    needed += XP.stepPerLevel;
  }
  return { level, into: left, needed };
};

export interface Rank {
  name: string;
  icon: string;
  /** First level of this rank. */
  min: number;
}

/** A title for each stage of progression, shown next to the level. */
export const RANKS: readonly Rank[] = [
  { name: 'Débutant', icon: '🥚', min: 1 },
  { name: 'Amateur', icon: '👟', min: 5 },
  { name: 'Semi-pro', icon: '⚽', min: 10 },
  { name: 'Pro', icon: '🏅', min: 20 },
  { name: 'Star', icon: '⭐', min: 35 },
  { name: 'Légende', icon: '👑', min: 50 },
];

export const rankOf = (level: number): Rank =>
  [...RANKS].reverse().find((rank) => level >= rank.min) ?? RANKS[0]!;
