import type { Difficulty } from '../bots/difficulty.ts';
import type { PlayerInput } from '../input.ts';
import type { Mode } from '../match/modes.ts';
import type { MatchResult } from '../progression/xp.ts';
import type { MatchReport, PlayerMatchStats } from '../stats/match-stats.ts';
import type { GameState, PlayerId, Team, UltiKind } from '../state.ts';
import type { StadiumId } from '../stadiums.ts';
import type { KitId } from '../teams/kits.ts';

/**
 * Sent by a client every tick. `seq` numbers the inputs, so the server can say which ones it has applied
 * and the client can replay the others on top of the server state (prediction).
 */
export type InputMessage = PlayerInput & { seq: number };

/** Sent by the server 30 times per second: the whole state, plus the last input applied for each player. */
export type SnapshotMessage = GameState & { acks: Record<PlayerId, number> };

/** Where a member of a private party sits: one of the two teams, or with the spectators. */
export type Section = Team | 'spectators';

export interface LobbyMember {
  id: PlayerId;
  name: string;
  section: Section;
  /** False while the player has lost the connection and may come back. */
  connected: boolean;
  /** The ulti chosen for the next match (used in 2v2 and 3v3). */
  ulti: UltiKind;
  /** The level of a player signed in to an account, null for a guest. */
  level: number | null;
}

export interface LobbyBot {
  id: PlayerId;
  team: Team;
  difficulty: Difficulty;
  ulti: UltiKind;
}

/** Everything the members of a private party see: who sits where, the bots, the host and the settings. */
export interface LobbyInfo {
  /** The code friends type to join. */
  code: string;
  hostId: PlayerId | null;
  members: LobbyMember[];
  bots: LobbyBot[];
  duration: number;
  phase: 'lobby' | 'match';
  /** Players of the match currently played by a bot because they lost the connection. */
  replaced: PlayerId[];
  /** Set for a quick match found by matchmaking (no host, teams filled automatically). */
  quick: QuickMatchInfo | null;
  /** The colours of team 1 and team 2. */
  kits: [KitId, KitId];
  /** The Fiesta mode: items instead of ultis (from 2 players in a team). */
  fiesta: boolean;
  /** Each member's vote for the stadium, and the one the match will be played in. */
  votes: Record<PlayerId, StadiumId>;
  stadium: StadiumId;
}

/** What players waiting in matchmaking see. */
export interface QuickMatchInfo {
  mode: Mode;
  /** The ranked queue: signed-in players only, no bots, the rating changes with the result. */
  ranked: boolean;
  /** Players needed to start (both teams full). */
  needed: number;
  /** Average time recent matches of this mode took to fill, in seconds, or null when unknown yet. */
  estimate: number | null;
}

/** A line shown to everyone in the party for a few seconds ("Léa s'est déconnectée"). */
export interface NoticeMessage {
  text: string;
}

/** A line of chat, as everybody in the room receives it. */
export interface ChatMessage {
  /** Who wrote it (their pseudo). */
  from: string;
  /** Where they sit: their team (the line takes its colour), the spectators, or null in a group. */
  section: Section | null;
  text: string;
  /** A quick message (one key) rather than a typed one. */
  quick: boolean;
}

/** What a player signed in to an account earned with the match that just ended. */
export interface ProgressMessage {
  xp: number;
  /** Total XP before and after the match. */
  before: number;
  after: number;
  /** A ranked match: the rating before and after. */
  rating?: RatingChange;
}

/** A ranked match changed the player's rating. */
export interface RatingChange {
  before: number;
  after: number;
}

/** Sent to everybody at the final whistle: the statistics of the match (the server's), and names for the bots. */
export interface MatchSummaryMessage {
  report: MatchReport;
  names: Record<PlayerId, string>;
}

/** One finished match in a player's history. */
export interface MatchHistoryEntry {
  /** ISO date. */
  at: string;
  mode: Mode;
  ranked: boolean;
  result: MatchResult;
  /** The player's team's goals first. */
  score: [number, number];
  stats: PlayerMatchStats;
  mvp: boolean;
  /** Points won or lost in a ranked match, null otherwise. */
  ratingChange: number | null;
}

/** A line of a leaderboard. */
export interface LeaderboardEntry {
  position: number;
  name: string;
  tag: string;
  rating: number;
  rankedMatches: number;
  /** The player who asked. */
  me: boolean;
}

/** A member of a group lobby (friends who look for a match together). */
export interface GroupMember {
  id: PlayerId;
  name: string;
  /** The player ID of a member signed in (null for a guest). */
  tag: string | null;
  level: number | null;
  /** Ranked rating (signed in), for the rank emblem next to the name; null for a guest. */
  rating: number | null;
  ready: boolean;
}

/** Everything the members of a group see. */
export interface GroupInfo {
  /** The invitation code friends type to join the group. */
  code: string;
  leaderId: PlayerId | null;
  members: GroupMember[];
  /** The mode the group will look for (the leader picks it). */
  mode: Mode;
  /** What the group plays: matchmaking, a private party, or against bots. */
  kind: 'quick' | 'ranked' | 'party' | 'bots';
  /** Set while the server is placing the group in a match, or why it could not. */
  status: 'idle' | 'searching';
}

/** An account as its owner sees it on the profile page (never the password). */
export interface AccountProfile {
  name: string;
  /** The player ID friends type to send a request ("K7Q2PX", shown "#K7Q2PX"). */
  tag: string;
  /** Total experience: the level and the rank come from it. */
  xp: number;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  /** Ranked rating (Elo): the rank Bronze → Légende comes from it. */
  rating: number;
  rankedMatches: number;
  /** Matches where the player was the MVP. */
  mvps: number;
  /** When the account was created (ISO date). */
  since: string;
}

/** The answer of the server to a sign-up or a sign-in. */
export interface AuthAnswer {
  token: string;
  profile: AccountProfile;
}

/** A friend, or a player in a friend request, as the friends list shows them. */
export interface FriendEntry {
  tag: string;
  name: string;
  level: number;
  /** Friends only: connected to the game now, and whether they are in a match. */
  status: 'online' | 'playing' | 'offline';
}

/** The friends list of a player: friends, requests received (to accept or decline), requests sent. */
export interface FriendsInfo {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
}

/** A friend invites this player into their group. */
export interface FriendInvite {
  from: string;
  tag: string;
  /** The code of the group to join. */
  group: string;
}

/** One ulti, measured over many matches. */
export interface UltiBalance {
  uses: number;
  goalsWithin5s: number;
  wins: number;
  losses: number;
  /** Share of the matches won (draws excluded) by a team that used it, 0..1. */
  winRate: number;
  /** Share of its uses followed by a goal of its team within 5 s, 0..1. */
  goalRate: number;
}

/** Bot-against-bot matches simulated on the server, in one mode. */
export interface SimulationResult {
  matches: number;
  mode: Mode;
  duration: number;
  ultis: Record<UltiKind, UltiBalance>;
}

/** What `npm run simulate` saves. */
export interface SimulationFile {
  /** ISO date. */
  at: string;
  results: SimulationResult[];
}

/** GET /balance: the simulation, and the real matches played on this server so far. */
export interface BalanceInfo {
  simulation: SimulationFile | null;
  live: Record<UltiKind, UltiBalance>;
}
