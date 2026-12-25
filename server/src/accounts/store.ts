import type { AccountProfile, MatchHistoryEntry, MatchResult } from '@crazy-strikerz/shared';

export type UserId = number;

export interface Account extends AccountProfile {
  id: UserId;
}

/** What one match adds to an account. */
export interface MatchOutcome {
  result: MatchResult;
  goals: number;
  xp: number;
  /** The line of the match in the player's history (the date is the store's). */
  history?: Omit<MatchHistoryEntry, 'at'>;
}

/** How many matches a history keeps per player (the oldest ones are not shown). */
export const HISTORY_SIZE = 20;

/**
 * Where accounts live. Online, a PostgreSQL database (`PgAccountStore`); without one (LAN, development, tests),
 * in memory (`MemoryAccountStore`): the game works the same, the accounts just end with the server.
 */
export interface AccountStore {
  /** Null when the pseudo is already taken (whatever its case). */
  create(name: string, passwordHash: string): Promise<Account | null>;
  /** The account and its password hash, to check a sign-in. */
  findByName(name: string): Promise<{ account: Account; passwordHash: string } | null>;
  findById(id: UserId): Promise<Account | null>;
  addSession(tokenHash: string, userId: UserId): Promise<void>;
  /** The account a session belongs to, or null (unknown or expired). */
  sessionUser(tokenHash: string): Promise<UserId | null>;
  removeSession(tokenHash: string): Promise<void>;
  /** Adds a finished match to the account's statistics and XP, and returns the account afterwards. */
  recordMatch(id: UserId, outcome: MatchOutcome): Promise<Account | null>;
  /** The latest matches of an account, newest first. */
  history(id: UserId, limit: number): Promise<MatchHistoryEntry[]>;
  /** The best ratings among players who played ranked, best first. */
  leaderboard(limit: number): Promise<Account[]>;
  /** How many ranked players have a better rating (a position in the global leaderboard is this + 1). */
  betterThan(rating: number): Promise<number>;
  /** The account with this player ID. */
  findByTag(tag: string): Promise<Account | null>;
  /** How two accounts are linked, seen from the first one. */
  relation(a: UserId, b: UserId): Promise<Relation>;
  /** A friend request from one account to another. */
  addRequest(from: UserId, to: UserId): Promise<void>;
  /** The request from `from` to `to` is accepted: they are friends. */
  acceptRequest(from: UserId, to: UserId): Promise<void>;
  /** Removes a friendship or a request, in both directions. */
  removeRelation(a: UserId, b: UserId): Promise<void>;
  /** Everybody linked to an account: friends, requests received, requests sent. */
  relations(id: UserId): Promise<Relations>;
  close(): Promise<void>;
}

/** Two accounts: friends, a request sent by the first one (outgoing), received by it (incoming), or nothing. */
export type Relation = 'friends' | 'outgoing' | 'incoming' | 'none';

export interface Relations {
  friends: Account[];
  incoming: Account[];
  outgoing: Account[];
}

/** The statistics columns a match outcome increments. */
export const resultColumn = (result: MatchResult): 'wins' | 'draws' | 'losses' =>
  result === 'win' ? 'wins' : result === 'draw' ? 'draws' : 'losses';
