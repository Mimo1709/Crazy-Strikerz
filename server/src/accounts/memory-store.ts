import { playerTag, RATING_START, type MatchHistoryEntry } from '@crazy-strikerz/shared';
import { nameKey } from './validation.ts';
import {
  resultColumn,
  type Account,
  type AccountStore,
  type MatchOutcome,
  type Relation,
  type Relations,
  type UserId,
} from './store.ts';

/** Accounts kept in memory: for the LAN, development and tests (they end with the server). */
export class MemoryAccountStore implements AccountStore {
  private readonly accounts = new Map<UserId, { account: Account; passwordHash: string }>();
  private readonly sessions = new Map<string, UserId>();
  /** Requests and friendships: "from>to" → accepted or not. */
  private readonly links = new Map<string, boolean>();
  private nextId = 1;
  private readonly histories = new Map<UserId, MatchHistoryEntry[]>();

  async create(name: string, passwordHash: string): Promise<Account | null> {
    if (await this.findByName(name)) return null;
    const account: Account = {
      id: this.nextId++,
      name,
      tag: this.freeTag(),
      xp: 0,
      matches: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goals: 0,
      rating: RATING_START,
      rankedMatches: 0,
      mvps: 0,
      since: new Date().toISOString(),
    };
    this.accounts.set(account.id, { account, passwordHash });
    return { ...account };
  }

  async findByName(name: string) {
    const key = nameKey(name);
    for (const entry of this.accounts.values())
      if (nameKey(entry.account.name) === key)
        return { account: { ...entry.account }, passwordHash: entry.passwordHash };
    return null;
  }

  async findById(id: UserId): Promise<Account | null> {
    const entry = this.accounts.get(id);
    return entry ? { ...entry.account } : null;
  }

  async addSession(tokenHash: string, userId: UserId): Promise<void> {
    this.sessions.set(tokenHash, userId);
  }

  async sessionUser(tokenHash: string): Promise<UserId | null> {
    return this.sessions.get(tokenHash) ?? null;
  }

  async removeSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async recordMatch(id: UserId, { result, goals, xp, history }: MatchOutcome): Promise<Account | null> {
    const entry = this.accounts.get(id);
    if (!entry) return null;
    const account = entry.account;
    account.matches += 1;
    account[resultColumn(result)] += 1;
    account.goals += goals;
    account.xp += xp;
    if (history) {
      if (history.mvp) account.mvps += 1;
      if (history.ratingChange !== null) {
        account.rankedMatches += 1;
        account.rating = Math.max(0, account.rating + history.ratingChange);
      }
      const list = this.histories.get(id) ?? [];
      list.unshift({ ...history, at: new Date().toISOString() });
      this.histories.set(id, list);
    }
    return { ...account };
  }

  async history(id: UserId, limit: number): Promise<MatchHistoryEntry[]> {
    return (this.histories.get(id) ?? []).slice(0, limit);
  }

  private ranked(): Account[] {
    return [...this.accounts.values()].map((e) => e.account).filter((a) => a.rankedMatches > 0);
  }

  async leaderboard(limit: number): Promise<Account[]> {
    return this.ranked()
      .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((a) => ({ ...a }));
  }

  async betterThan(rating: number): Promise<number> {
    return this.ranked().filter((a) => a.rating > rating).length;
  }

  async findByTag(tag: string): Promise<Account | null> {
    for (const entry of this.accounts.values()) if (entry.account.tag === tag) return { ...entry.account };
    return null;
  }

  async relation(a: UserId, b: UserId): Promise<Relation> {
    const out = this.links.get(`${a}>${b}`);
    const back = this.links.get(`${b}>${a}`);
    if (out || back) return 'friends';
    if (out === false) return 'outgoing';
    if (back === false) return 'incoming';
    return 'none';
  }

  async addRequest(from: UserId, to: UserId): Promise<void> {
    if (!this.links.has(`${from}>${to}`)) this.links.set(`${from}>${to}`, false);
  }

  async acceptRequest(from: UserId, to: UserId): Promise<void> {
    if (this.links.has(`${from}>${to}`)) this.links.set(`${from}>${to}`, true);
  }

  async removeRelation(a: UserId, b: UserId): Promise<void> {
    this.links.delete(`${a}>${b}`);
    this.links.delete(`${b}>${a}`);
  }

  async relations(id: UserId): Promise<Relations> {
    const result: Relations = { friends: [], incoming: [], outgoing: [] };
    for (const [key, accepted] of this.links) {
      const [from, to] = key.split('>').map(Number) as [number, number];
      if (from !== id && to !== id) continue;
      const other = this.accounts.get(from === id ? to : from)?.account;
      if (!other) continue;
      const list = accepted ? result.friends : from === id ? result.outgoing : result.incoming;
      list.push({ ...other });
    }
    return result;
  }

  private freeTag(): string {
    const used = new Set([...this.accounts.values()].map((e) => e.account.tag));
    let tag = playerTag();
    while (used.has(tag)) tag = playerTag();
    return tag;
  }

  async close(): Promise<void> {}
}
