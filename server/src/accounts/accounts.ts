import {
  emptyStats,
  MATCH_DURATIONS,
  xpForMatch,
  type LeaderboardEntry,
  type MatchHistoryEntry,
  type Mode,
  type AccountProfile,
  type AuthAnswer,
  type Difficulty,
  type MatchResult,
  type ProgressMessage,
} from '@crazy-strikerz/shared';
import { hashPassword, hashToken, newToken, verifyPassword } from './password.ts';
import { HISTORY_SIZE, type Account, type AccountStore, type MatchOutcome, type UserId } from './store.ts';
import { cleanName, nameProblem, passwordProblem } from './validation.ts';

/** Why a sign-up or a sign-in was refused, in words the player understands. */
export class AccountError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** What the player sees of their account: everything but the internal id. */
const profile = (account: Account): AccountProfile => {
  const { id, ...rest } = account;
  void id;
  return rest;
};

/** A match against bots, as the player's game reports it. */
export interface BotMatchReport {
  result: MatchResult;
  goals: number;
  difficulty: Difficulty;
  duration: number;
  /** For the history (older games did not send them). */
  mode?: Mode;
  score?: [number, number];
}

/** How many players the global leaderboard shows. */
export const LEADERBOARD_SIZE = 50;

/**
 * Accounts: sign-up, sign-in, sessions, and the XP and statistics of finished matches. Works on any store
 * (PostgreSQL online, memory in LAN and tests).
 */
export class Accounts {
  /** When each account last reported a match against bots (seconds), to refuse impossible rates. */
  private readonly lastBotMatch = new Map<UserId, number>();

  constructor(
    readonly store: AccountStore,
    private readonly now: () => number = () => Date.now() / 1000,
  ) {}

  async register(rawName: unknown, rawPassword: unknown): Promise<AuthAnswer> {
    const name = cleanName(rawName);
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    const problem = nameProblem(name) ?? passwordProblem(password);
    if (problem) throw new AccountError(problem);
    const account = await this.store.create(name, await hashPassword(password));
    if (!account) throw new AccountError('Ce pseudo est déjà pris : choisis-en un autre.', 409);
    return this.openSession(account);
  }

  async login(rawName: unknown, rawPassword: unknown): Promise<AuthAnswer> {
    const found = await this.store.findByName(cleanName(rawName));
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    // The same message whether the pseudo exists or not: it does not tell which accounts exist.
    if (!found || !(await verifyPassword(password, found.passwordHash)))
      throw new AccountError('Pseudo ou mot de passe incorrect.', 401);
    return this.openSession(found.account);
  }

  /** The account of a session token, or null. */
  async accountOf(token: unknown): Promise<Account | null> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const userId = await this.store.sessionUser(hashToken(token));
    return userId === null ? null : this.store.findById(userId);
  }

  async profileOf(token: unknown): Promise<AccountProfile | null> {
    const account = await this.accountOf(token);
    return account ? profile(account) : null;
  }

  async logout(token: unknown): Promise<void> {
    if (typeof token === 'string') await this.store.removeSession(hashToken(token));
  }

  /** A finished match: adds the XP it earned and its statistics. */
  async recordMatch(
    userId: UserId,
    result: MatchResult,
    goals: number,
    vsBots: Difficulty | null = null,
    history?: MatchOutcome['history'],
  ): Promise<ProgressMessage | null> {
    const xp = xpForMatch({ result, goals, vsBots });
    const before = history?.ratingChange != null ? await this.store.findById(userId) : null;
    const after = await this.store.recordMatch(userId, { result, goals, xp, history });
    if (!after) return null;
    return {
      xp,
      before: after.xp - xp,
      after: after.xp,
      ...(before ? { rating: { before: before.rating, after: after.rating } } : {}),
    };
  }

  /** The ratings of signed-in players (for the points of a ranked match). */
  async ratingOf(userId: UserId): Promise<number | null> {
    return (await this.store.findById(userId))?.rating ?? null;
  }

  /** The latest matches of the player signed in. */
  async historyOf(token: unknown): Promise<MatchHistoryEntry[]> {
    const account = await this.accountOf(token);
    if (!account) throw new AccountError('Connecte-toi pour voir ton historique.', 401);
    return this.store.history(account.id, HISTORY_SIZE);
  }

  /**
   * A leaderboard by ranked rating: everybody ("global", the best ones, and the player's own place when they
   * are further down), or the player and their friends ("friends").
   */
  async leaderboard(token: unknown, scope: 'global' | 'friends'): Promise<LeaderboardEntry[]> {
    const account = await this.accountOf(token);
    const line = (a: Account, position: number): LeaderboardEntry => ({
      position,
      name: a.name,
      tag: a.tag,
      rating: a.rating,
      rankedMatches: a.rankedMatches,
      me: a.id === account?.id,
    });
    if (scope === 'friends') {
      if (!account) throw new AccountError('Connecte-toi pour comparer avec tes amis.', 401);
      const { friends } = await this.store.relations(account.id);
      return [account, ...friends]
        .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name))
        .map((a, i) => line(a, i + 1));
    }
    const top = (await this.store.leaderboard(LEADERBOARD_SIZE)).map((a, i) => line(a, i + 1));
    if (account && account.rankedMatches > 0 && !top.some((e) => e.me))
      top.push(line(account, (await this.store.betterThan(account.rating)) + 1));
    return top;
  }

  /**
   * A match against bots runs in the player's browser: the server cannot watch it, so it checks what it can.
   * The duration must be a real one, and two matches cannot end closer than the shorter of them.
   */
  async recordBotMatch(token: unknown, report: BotMatchReport): Promise<ProgressMessage> {
    const account = await this.accountOf(token);
    if (!account) throw new AccountError('Connecte-toi pour gagner de l’XP.', 401);
    if (!MATCH_DURATIONS.some((d) => d === report.duration)) throw new AccountError('Match invalide.');
    const now = this.now();
    const last = this.lastBotMatch.get(account.id);
    if (last !== undefined && now - last < report.duration * 0.9)
      throw new AccountError('Match trop court pour compter.', 429);
    this.lastBotMatch.set(account.id, now);
    const goals = Math.max(0, Math.min(Math.floor(report.goals) || 0, 30));
    const score = report.score?.map((n) => Math.max(0, Math.min(Math.floor(n) || 0, 30))) as
      [number, number] | undefined;
    const progress = await this.recordMatch(account.id, report.result, goals, report.difficulty, {
      mode: report.mode ?? '1v1',
      ranked: false,
      result: report.result,
      score: score ?? [goals, 0],
      stats: { ...emptyStats(), goals },
      mvp: false,
      ratingChange: null,
    });
    if (!progress) throw new AccountError('Compte introuvable.', 404);
    return progress;
  }

  private async openSession(account: Account): Promise<AuthAnswer> {
    const token = newToken();
    await this.store.addSession(hashToken(token), account.id);
    return { token, profile: profile(account) };
  }
}
