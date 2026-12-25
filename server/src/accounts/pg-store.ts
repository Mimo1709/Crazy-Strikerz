import pg from 'pg';
import { playerTag, type MatchHistoryEntry, type Mode, type PlayerMatchStats } from '@crazy-strikerz/shared';
import { migrate } from '../db/migrations.ts';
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

/** A session lasts this long; signing in again gives a new one. */
const SESSION_DAYS = 90;

interface UserRow {
  id: number;
  name: string;
  tag: string | null;
  password_hash: string;
  xp: number;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  rating: number;
  ranked_matches: number;
  mvps: number;
  created_at: Date;
}

interface MatchRow {
  played_at: Date;
  mode: Mode;
  ranked: boolean;
  result: MatchHistoryEntry['result'];
  score_for: number;
  score_against: number;
  stats: PlayerMatchStats;
  mvp: boolean;
  rating_change: number | null;
}

const toAccount = (row: UserRow): Account => ({
  id: row.id,
  name: row.name,
  tag: row.tag ?? '',
  xp: row.xp,
  matches: row.matches,
  wins: row.wins,
  draws: row.draws,
  losses: row.losses,
  goals: row.goals,
  rating: row.rating,
  rankedMatches: row.ranked_matches,
  mvps: row.mvps,
  since: row.created_at.toISOString(),
});

/** Accounts in PostgreSQL (Neon online). Every query is parameterised: no SQL injection. */
export class PgAccountStore implements AccountStore {
  private constructor(private readonly pool: pg.Pool) {}

  /** Connects, then creates or updates the tables. */
  static async connect(connectionString: string): Promise<PgAccountStore> {
    const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 30_000 });
    // A connection lost while idle (the database going to sleep) must not crash the server.
    pool.on('error', (error) => console.error('Base de données :', error.message));
    await migrate(pool);
    const store = new PgAccountStore(pool);
    await store.giveMissingTags();
    return store;
  }

  /** Accounts created before the player IDs get one. */
  private async giveMissingTags(): Promise<void> {
    const { rows } = await this.pool.query<{ id: number }>('SELECT id FROM users WHERE tag IS NULL');
    for (const { id } of rows)
      await this.withFreeTag((tag) => this.pool.query('UPDATE users SET tag = $2 WHERE id = $1', [id, tag]));
  }

  /** Runs a query with a new player ID, drawing another one in the (rare) case it is already taken. */
  private async withFreeTag<T>(run: (tag: string) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await run(playerTag());
      } catch (error) {
        const taken =
          (error as { code?: string; constraint?: string }).code === '23505' &&
          (error as { constraint?: string }).constraint === 'users_tag_key';
        if (!taken || attempt > 5) throw error;
      }
    }
  }

  async create(name: string, passwordHash: string): Promise<Account | null> {
    const { rows } = await this.withFreeTag((tag) =>
      this.pool.query<UserRow>(
        `INSERT INTO users (name, name_key, password_hash, tag) VALUES ($1, $2, $3, $4)
         ON CONFLICT (name_key) DO NOTHING RETURNING *`,
        [name, nameKey(name), passwordHash, tag],
      ),
    );
    return rows[0] ? toAccount(rows[0]) : null;
  }

  async findByTag(tag: string): Promise<Account | null> {
    const { rows } = await this.pool.query<UserRow>('SELECT * FROM users WHERE tag = $1', [tag]);
    return rows[0] ? toAccount(rows[0]) : null;
  }

  async relation(a: UserId, b: UserId): Promise<Relation> {
    const { rows } = await this.pool.query<{ requester_id: number; accepted: boolean }>(
      `SELECT requester_id, accepted FROM friendships
       WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)`,
      [a, b],
    );
    if (rows.some((r) => r.accepted)) return 'friends';
    if (rows.some((r) => r.requester_id === a)) return 'outgoing';
    return rows.length ? 'incoming' : 'none';
  }

  async addRequest(from: UserId, to: UserId): Promise<void> {
    await this.pool.query(
      'INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [from, to],
    );
  }

  async acceptRequest(from: UserId, to: UserId): Promise<void> {
    await this.pool.query(
      'UPDATE friendships SET accepted = true WHERE requester_id = $1 AND addressee_id = $2',
      [from, to],
    );
  }

  async removeRelation(a: UserId, b: UserId): Promise<void> {
    await this.pool.query(
      `DELETE FROM friendships
       WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)`,
      [a, b],
    );
  }

  async relations(id: UserId): Promise<Relations> {
    const { rows } = await this.pool.query<UserRow & { requester_id: number; accepted: boolean }>(
      `SELECT u.*, f.requester_id, f.accepted FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
       WHERE f.requester_id = $1 OR f.addressee_id = $1
       ORDER BY u.name_key`,
      [id],
    );
    const result: Relations = { friends: [], incoming: [], outgoing: [] };
    for (const row of rows) {
      const list = row.accepted
        ? result.friends
        : row.requester_id === id
          ? result.outgoing
          : result.incoming;
      list.push(toAccount(row));
    }
    return result;
  }

  async findByName(name: string) {
    const { rows } = await this.pool.query<UserRow>('SELECT * FROM users WHERE name_key = $1', [
      nameKey(name),
    ]);
    return rows[0] ? { account: toAccount(rows[0]), passwordHash: rows[0].password_hash } : null;
  }

  async findById(id: UserId): Promise<Account | null> {
    const { rows } = await this.pool.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0] ? toAccount(rows[0]) : null;
  }

  async addSession(tokenHash: string, userId: UserId): Promise<void> {
    await this.pool.query('INSERT INTO sessions (token_hash, user_id) VALUES ($1, $2)', [tokenHash, userId]);
  }

  async sessionUser(tokenHash: string): Promise<UserId | null> {
    const { rows } = await this.pool.query<{ user_id: number }>(
      `SELECT user_id FROM sessions WHERE token_hash = $1 AND created_at > now() - make_interval(days => $2)`,
      [tokenHash, SESSION_DAYS],
    );
    return rows[0]?.user_id ?? null;
  }

  async removeSession(tokenHash: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async recordMatch(id: UserId, { result, goals, xp, history }: MatchOutcome): Promise<Account | null> {
    // The column name comes from a fixed list, never from the player.
    const column = resultColumn(result);
    const ranked = history?.ratingChange ?? null;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<UserRow>(
        `UPDATE users SET matches = matches + 1, ${column} = ${column} + 1, goals = goals + $2, xp = xp + $3,
           mvps = mvps + $4,
           ranked_matches = ranked_matches + $5,
           rating = GREATEST(0, rating + $6)
         WHERE id = $1 RETURNING *`,
        [id, goals, xp, history?.mvp ? 1 : 0, ranked === null ? 0 : 1, ranked ?? 0],
      );
      if (rows[0] && history)
        await client.query(
          `INSERT INTO matches (user_id, mode, ranked, result, score_for, score_against, stats, mvp, rating_change)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            id,
            history.mode,
            history.ranked,
            history.result,
            history.score[0],
            history.score[1],
            JSON.stringify(history.stats),
            history.mvp,
            history.ratingChange,
          ],
        );
      await client.query('COMMIT');
      return rows[0] ? toAccount(rows[0]) : null;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async history(id: UserId, limit: number): Promise<MatchHistoryEntry[]> {
    const { rows } = await this.pool.query<MatchRow>(
      'SELECT * FROM matches WHERE user_id = $1 ORDER BY played_at DESC, id DESC LIMIT $2',
      [id, limit],
    );
    return rows.map((row) => ({
      at: row.played_at.toISOString(),
      mode: row.mode,
      ranked: row.ranked,
      result: row.result,
      score: [row.score_for, row.score_against],
      stats: row.stats,
      mvp: row.mvp,
      ratingChange: row.rating_change,
    }));
  }

  async leaderboard(limit: number): Promise<Account[]> {
    const { rows } = await this.pool.query<UserRow>(
      'SELECT * FROM users WHERE ranked_matches > 0 ORDER BY rating DESC, name_key LIMIT $1',
      [limit],
    );
    return rows.map(toAccount);
  }

  async betterThan(rating: number): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      'SELECT count(*) FROM users WHERE ranked_matches > 0 AND rating > $1',
      [rating],
    );
    return Number(rows[0]?.count ?? 0);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
