import express, { type Request, type Response } from 'express';
import { DIFFICULTIES, MODES } from '@crazy-strikerz/shared';
import { AccountError, type Accounts } from './accounts.ts';

/** Sign-in attempts allowed per address and per minute: guessing passwords one after the other is too slow. */
const ATTEMPTS_PER_MINUTE = 10;

/** The session token sent by the game: "Authorization: Bearer <token>". */
const bearer = (req: Request): string | null => {
  const header = req.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
};

/** Counts the attempts of each address over the last minute. */
export class AttemptLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly limit = ATTEMPTS_PER_MINUTE,
    private readonly now: () => number = () => Date.now(),
  ) {}

  allow(key: string): boolean {
    const now = this.now();
    const recent = (this.attempts.get(key) ?? []).filter((at) => now - at < 60_000);
    const allowed = recent.length < this.limit;
    if (allowed) recent.push(now);
    this.attempts.set(key, recent);
    return allowed;
  }
}

/**
 * The account API used by the game:
 * - POST /api/register  { name, password }  → { token, profile }
 * - POST /api/login     { name, password }  → { token, profile }
 * - GET  /api/me        (token)             → profile
 * - POST /api/logout    (token)
 * - POST /api/bot-match (token) { result, goals, difficulty, duration, mode?, score? } → XP earned
 * - GET  /api/history   (token)             → the latest matches
 * - GET  /api/leaderboard?scope=global|friends (token optional for global) → leaderboard lines
 */
export const accountRoutes = (accounts: Accounts, limiter = new AttemptLimiter()) => {
  const router = express.Router();
  router.use(express.json({ limit: '4kb' }));
  // The application calls from its own address. Safe: the session is a token the game sends itself, not a cookie.
  router.use((req, res, next) => {
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
    });
    if (req.method === 'OPTIONS') res.sendStatus(204);
    else next();
  });
  router.use((_req, res, next) => {
    // Never kept in a cache: these answers belong to one player.
    res.set('Cache-Control', 'no-store');
    next();
  });

  const handle =
    (work: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
      try {
        res.json(await work(req, res));
      } catch (error) {
        if (error instanceof AccountError) res.status(error.status).json({ error: error.message });
        else {
          console.error('Comptes :', error);
          res.status(503).json({ error: 'Le serveur des comptes ne répond pas, réessaie dans un instant.' });
        }
      }
    };

  const limited = (req: Request) => {
    if (!limiter.allow(req.ip ?? 'unknown'))
      throw new AccountError('Trop d’essais : attends une minute avant de recommencer.', 429);
  };

  router.post(
    '/register',
    handle(async (req) => {
      limited(req);
      return accounts.register(req.body?.name, req.body?.password);
    }),
  );
  router.post(
    '/login',
    handle(async (req) => {
      limited(req);
      return accounts.login(req.body?.name, req.body?.password);
    }),
  );
  router.get(
    '/me',
    handle(async (req) => {
      const profile = await accounts.profileOf(bearer(req));
      if (!profile) throw new AccountError('Session expirée : reconnecte-toi.', 401);
      return profile;
    }),
  );
  router.post(
    '/logout',
    handle(async (req) => {
      await accounts.logout(bearer(req));
      return { ok: true };
    }),
  );
  router.post(
    '/bot-match',
    handle(async (req) => {
      const body = req.body ?? {};
      const result = ['win', 'draw', 'loss'].find((r) => r === body.result) as
        'win' | 'draw' | 'loss' | undefined;
      const difficulty = DIFFICULTIES.find((d) => d === body.difficulty);
      if (!result || !difficulty || typeof body.goals !== 'number' || typeof body.duration !== 'number')
        throw new AccountError('Match invalide.');
      return accounts.recordBotMatch(bearer(req), {
        result,
        difficulty,
        goals: body.goals,
        duration: body.duration,
        mode: MODES.find((m) => m === body.mode),
        score:
          Array.isArray(body.score) &&
          body.score.length === 2 &&
          body.score.every((n: unknown) => typeof n === 'number')
            ? [body.score[0], body.score[1]]
            : undefined,
      });
    }),
  );
  router.get(
    '/history',
    handle(async (req) => accounts.historyOf(bearer(req))),
  );
  router.get(
    '/leaderboard',
    handle(async (req) =>
      accounts.leaderboard(bearer(req), req.query.scope === 'friends' ? 'friends' : 'global'),
    ),
  );
  return router;
};
