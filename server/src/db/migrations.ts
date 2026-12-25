import type pg from 'pg';

/**
 * The database schema, version by version. A migration is never changed once it ran online: a change is a new
 * migration at the end. At start-up the server runs, in order, the ones the database has not seen yet.
 */
export const MIGRATIONS: readonly { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'comptes et sessions',
    sql: `
      CREATE TABLE users (
        id            SERIAL PRIMARY KEY,
        name          TEXT NOT NULL,
        name_key      TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        xp            INTEGER NOT NULL DEFAULT 0,
        matches       INTEGER NOT NULL DEFAULT 0,
        wins          INTEGER NOT NULL DEFAULT 0,
        draws         INTEGER NOT NULL DEFAULT 0,
        losses        INTEGER NOT NULL DEFAULT 0,
        goals         INTEGER NOT NULL DEFAULT 0,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX sessions_user ON sessions (user_id);
    `,
  },
  {
    version: 2,
    name: 'ID joueur et amis',
    sql: `
      ALTER TABLE users ADD COLUMN tag TEXT UNIQUE;
      CREATE TABLE friendships (
        requester_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        addressee_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        accepted     BOOLEAN NOT NULL DEFAULT false,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (requester_id, addressee_id),
        CHECK (requester_id <> addressee_id)
      );
      CREATE INDEX friendships_addressee ON friendships (addressee_id);
    `,
  },
  {
    version: 3,
    name: 'classé, MVP et historique des matchs',
    sql: `
      ALTER TABLE users ADD COLUMN rating INTEGER NOT NULL DEFAULT 1000;
      ALTER TABLE users ADD COLUMN ranked_matches INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN mvps INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX users_rating ON users (rating DESC) WHERE ranked_matches > 0;
      CREATE TABLE matches (
        id            SERIAL PRIMARY KEY,
        user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        played_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        mode          TEXT NOT NULL,
        ranked        BOOLEAN NOT NULL DEFAULT false,
        result        TEXT NOT NULL,
        score_for     INTEGER NOT NULL,
        score_against INTEGER NOT NULL,
        stats         JSONB NOT NULL,
        mvp           BOOLEAN NOT NULL DEFAULT false,
        rating_change INTEGER
      );
      CREATE INDEX matches_user ON matches (user_id, played_at DESC);
    `,
  },
];

/** Brings the database up to date. Safe to run at every start, and by two servers at once (a lock). */
export const migrate = async (pool: pg.Pool): Promise<number[]> => {
  const client = await pool.connect();
  const applied: number[] = [];
  try {
    await client.query('BEGIN');
    // Only one server migrates at a time; the other waits, then sees the work done.
    await client.query('SELECT pg_advisory_xact_lock(424242)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    INTEGER PRIMARY KEY,
        name       TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    const done = new Set(
      (await client.query<{ version: number }>('SELECT version FROM schema_migrations')).rows.map(
        (r) => r.version,
      ),
    );
    for (const migration of MIGRATIONS) {
      if (done.has(migration.version)) continue;
      await client.query(migration.sql);
      await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [
        migration.version,
        migration.name,
      ]);
      applied.push(migration.version);
    }
    await client.query('COMMIT');
    return applied;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};
