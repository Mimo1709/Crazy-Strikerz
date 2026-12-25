import type {
  AccountProfile,
  AuthAnswer,
  BalanceInfo,
  Difficulty,
  LeaderboardEntry,
  MatchHistoryEntry,
  MatchResult,
  Mode,
  ProgressMessage,
} from '@crazy-strikerz/shared';

const TOKEN_KEY = 'crazy-strikerz.session';

const readToken = (): string | null => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

const writeToken = (token: string | null): void => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Without storage, the player stays signed in until the page is closed.
  }
};

/** Something the server refused, with its message for the player. */
export class AccountRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * The player's account, from the game server that served the page (online or LAN). The session token is kept in
 * the browser: the player stays signed in from one visit to the next. Without a server (development with
 * `npm run dev`), accounts are not available and the game is played as a guest.
 */
export class AccountClient {
  profile: AccountProfile | null = null;
  private token: string | null = readToken();
  /** Called whenever the player signs in, out, or their profile changes. */
  onChange: (() => void) | null = null;

  constructor(private base: string | null = null) {}

  /** The game server is known (or not) once the page asked it. */
  setServer(base: string | null): void {
    this.base = base;
  }

  get available(): boolean {
    return this.base !== null;
  }

  get signedIn(): boolean {
    return this.profile !== null;
  }

  /** The token to give the game rooms, so they know the account (null as a guest). */
  get sessionToken(): string | null {
    return this.profile ? this.token : null;
  }

  /** At start: the session kept from the last visit, if it is still valid. */
  async restore(): Promise<void> {
    if (!this.token || !this.base) return;
    try {
      this.setProfile(await this.request<AccountProfile>('GET', '/api/me'));
    } catch (error) {
      // An expired session is forgotten; a server that does not answer keeps it for next time.
      if (error instanceof AccountRequestError && error.status === 401) this.forget();
    }
  }

  async register(name: string, password: string): Promise<void> {
    this.signIn(await this.request<AuthAnswer>('POST', '/api/register', { name, password }));
  }

  async login(name: string, password: string): Promise<void> {
    this.signIn(await this.request<AuthAnswer>('POST', '/api/login', { name, password }));
  }

  async logout(): Promise<void> {
    const request = this.request('POST', '/api/logout').catch(() => undefined);
    this.forget();
    await request;
  }

  /** Reads the profile again (after a match: new XP and statistics). */
  async refresh(): Promise<void> {
    if (!this.profile) return;
    await this.restore();
  }

  /** A match against bots, played in the browser, reported to earn its XP. */
  async reportBotMatch(report: {
    result: MatchResult;
    goals: number;
    difficulty: Difficulty;
    duration: number;
    mode?: Mode;
    score?: [number, number];
  }): Promise<ProgressMessage> {
    const progress = await this.request<ProgressMessage>('POST', '/api/bot-match', report);
    void this.refresh();
    return progress;
  }

  /** The balance figures of the ultis (simulated and live). */
  balance(): Promise<BalanceInfo> {
    return this.request<BalanceInfo>('GET', '/balance');
  }

  /** The latest matches of the player signed in. */
  history(): Promise<MatchHistoryEntry[]> {
    return this.request<MatchHistoryEntry[]>('GET', '/api/history');
  }

  /** The ranked leaderboard: everybody, or the player and their friends. */
  leaderboard(scope: 'global' | 'friends'): Promise<LeaderboardEntry[]> {
    return this.request<LeaderboardEntry[]>('GET', `/api/leaderboard?scope=${scope}`);
  }

  private signIn({ token, profile }: AuthAnswer): void {
    this.token = token;
    writeToken(token);
    this.setProfile(profile);
  }

  private forget(): void {
    this.token = null;
    writeToken(null);
    this.setProfile(null);
  }

  private setProfile(profile: AccountProfile | null): void {
    this.profile = profile;
    this.onChange?.();
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    if (!this.base) throw new AccountRequestError('Les comptes demandent le serveur du jeu.', 0);
    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new AccountRequestError('Le serveur ne répond pas. Vérifie ta connexion.', 0);
    }
    const data = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok)
      throw new AccountRequestError(data.error ?? 'Erreur inattendue, réessaie.', response.status);
    return data;
  }
}
