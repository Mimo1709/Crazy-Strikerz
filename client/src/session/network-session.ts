import { Client, type Room } from '@colyseus/sdk';
import {
  clone,
  type ChatMessage,
  type KitId,
  type MatchSummaryMessage,
  type ProgressMessage,
  createGame,
  DT,
  neutralInput,
  type Difficulty,
  type GameEvent,
  type GameState,
  type InputMessage,
  type LobbyInfo,
  type Mode,
  type NoticeMessage,
  type PlayerId,
  type PlayerInput,
  type Section,
  type StadiumId,
  type SnapshotMessage,
  type Team,
  type UltiKind,
  type Vec3,
} from '@crazy-strikerz/shared';
import { BadLink, parseBadNetwork, type BadNetworkSettings } from './bad-network.ts';
import { SnapshotBuffer, type InterpolatedFrame } from './interpolation.ts';
import { LocalPredictor } from './prediction.ts';
import type { SeatReservation } from './group-session.ts';
import { snapshotOf, type Session, type Snapshot } from './session.ts';

export const DEFAULT_PORT = 2567;
const PING_INTERVAL_MS = 1000;
/** A frame longer than this (tab in background) is not caught up tick by tick. */
const MAX_FRAME = 0.25;
/** The server keeps a seat this long for a player who lost the connection (see the server's RECONNECT_SECONDS). */
const RESUME_SECONDS = 60;
const RESUME_KEY = 'crazy-strikerz.resume';

/**
 * Turns what the player typed into a server URL: "192.168.1.23" → "http://192.168.1.23:2567".
 * An empty address means "the server that served this page" (LAN host or online server).
 */
export const normalizeAddress = (address: string, origin: string): string => {
  const trimmed = address.trim().replace(/\/+$/, '');
  if (trimmed === '') return origin;
  const withProtocol = /^https?:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withProtocol);
  if (url.port === '') url.port = String(DEFAULT_PORT);
  return url.origin;
};

/** What is needed to come back to a party after closing the tab or losing the connection. */
interface ResumeTicket {
  serverUrl: string;
  token: string;
  savedAt: number;
}

/** The party this browser was in a moment ago, if its seat may still be waiting. */
export const resumableParty = (): ResumeTicket | null => {
  try {
    const ticket = JSON.parse(localStorage.getItem(RESUME_KEY) ?? 'null') as ResumeTicket | null;
    return ticket && Date.now() - ticket.savedAt < RESUME_SECONDS * 1000 ? ticket : null;
  } catch {
    return null;
  }
};

const saveTicket = (ticket: ResumeTicket | null): void => {
  try {
    if (ticket) localStorage.setItem(RESUME_KEY, JSON.stringify(ticket));
    else localStorage.removeItem(RESUME_KEY);
  } catch {
    // Without storage, coming back after closing the tab is simply not offered.
  }
};

/**
 * A private party hosted by a server (LAN or online): its lobby, then its matches. The server is
 * authoritative: this session sends the player's inputs and draws the snapshots it receives. To feel smooth
 * on a real network, the local player is predicted (it moves at once) and the rest is drawn slightly in the
 * past, between two snapshots.
 */
export class NetworkSession implements Session {
  readonly kind = 'network';
  readonly localPlayerId: PlayerId;
  state: GameState;
  previous: Snapshot;
  alpha = 0;
  ping: number | null = null;
  lobby: LobbyInfo | null = null;
  /** Grows at every lobby change, so the screen knows when to redraw. */
  lobbyVersion = 0;
  /** True while the connection is lost and the game tries to get it back. */
  reconnecting = false;
  readonly badNetwork: BadNetworkSettings | null;
  /** Called when the connection to the server is lost for good. */
  onDisconnect: (() => void) | null = null;
  onNotice: ((text: string) => void) | null = null;
  onChat: ((message: ChatMessage) => void) | null = null;
  /** The XP the account earned with the match that just ended. */
  onProgress: ((progress: ProgressMessage) => void) | null = null;
  /** The statistics and the MVP of the match that just ended (the server's). */
  onSummary: ((summary: MatchSummaryMessage) => void) | null = null;
  /** The last summary received, for an end-of-match screen drawn after it arrived. */
  summary: MatchSummaryMessage | null = null;
  private input: PlayerInput = neutralInput();
  private readonly buffer = new SnapshotBuffer();
  private readonly predictor: LocalPredictor;
  private accumulator = 0;
  private receivedSnapshot = false;
  private readonly pingTimer: ReturnType<typeof setInterval>;
  private leaving = false;
  private readonly toServer: BadLink<InputMessage> | null;
  private readonly fromServer: BadLink<SnapshotMessage> | null;

  /** `ulti` is the one chosen in the vestiaire; `token`, the account's session (null as a guest). */
  static async create(
    serverUrl: string,
    name: string,
    duration: number,
    ulti: UltiKind,
    token: string | null,
  ): Promise<NetworkSession> {
    return new NetworkSession(
      await new Client(serverUrl).create('party', { name, duration, ulti, token }),
      serverUrl,
    );
  }

  static async join(
    serverUrl: string,
    code: string,
    name: string,
    ulti: UltiKind,
    token: string | null,
  ): Promise<NetworkSession> {
    return new NetworkSession(await new Client(serverUrl).joinById(code, { name, ulti, token }), serverUrl);
  }

  /** Matchmaking: joins a quick match of this mode that still has room, or opens a new one. */
  static async quick(
    serverUrl: string,
    mode: Mode,
    name: string,
    ulti: UltiKind,
    token: string | null,
    ranked = false,
  ): Promise<NetworkSession> {
    return new NetworkSession(
      await new Client(serverUrl).joinOrCreate(ranked ? 'ranked' : 'quick', { mode, name, ulti, token }),
      serverUrl,
    );
  }

  /** The seat the server kept for this player of a group, next to their friends. */
  static async fromReservation(serverUrl: string, reservation: SeatReservation): Promise<NetworkSession> {
    return new NetworkSession(await new Client(serverUrl).consumeSeatReservation(reservation), serverUrl);
  }

  /** Comes back to the party left a moment ago (closed tab, lost wifi): same seat, same team. */
  static async resume({ serverUrl, token }: ResumeTicket): Promise<NetworkSession> {
    return new NetworkSession(await new Client(serverUrl).reconnect(token), serverUrl);
  }

  private constructor(
    private readonly room: Room,
    readonly serverUrl: string,
  ) {
    this.localPlayerId = room.sessionId;
    this.predictor = new LocalPredictor(room.sessionId);
    this.state = createGame({ players: [] });
    this.previous = snapshotOf(this.state);

    this.badNetwork = parseBadNetwork(location.search);
    this.toServer = this.badNetwork ? new BadLink(this.badNetwork, (m) => this.room.send('input', m)) : null;
    this.fromServer = this.badNetwork ? new BadLink(this.badNetwork, (s) => this.receive(s)) : null;

    room.onMessage('snapshot', (snapshot: SnapshotMessage) => {
      if (this.fromServer) this.fromServer.send(snapshot, performance.now());
      else this.receive(snapshot);
    });
    room.onMessage('lobby', (lobby: LobbyInfo) => {
      const backToLobby = this.lobby?.phase === 'match' && lobby.phase === 'lobby';
      this.lobby = lobby;
      this.lobbyVersion += 1;
      if (backToLobby) this.clearMatch();
      this.keepTicket();
    });
    room.onMessage('notice', (notice: NoticeMessage) => this.onNotice?.(notice.text));
    room.onMessage('chat', (message: ChatMessage) => this.onChat?.(message));
    room.onMessage('progress', (progress: ProgressMessage) => this.onProgress?.(progress));
    room.onMessage('summary', (summary: MatchSummaryMessage) => {
      this.summary = summary;
      this.onSummary?.(summary);
    });
    room.onDrop(() => {
      this.reconnecting = true;
    });
    room.onReconnect(() => {
      this.reconnecting = false;
      this.keepTicket();
    });
    room.onLeave(() => {
      if (this.leaving) return;
      saveTicket(null);
      this.onDisconnect?.();
    });
    // Everything is listening now: ask for the lobby again, in case it came while joining.
    room.send('sync');
    this.pingTimer = setInterval(() => {
      room.ping((ms) => (this.ping = Math.round(ms)));
      if (!this.reconnecting) this.keepTicket();
    }, PING_INTERVAL_MS);
    this.keepTicket();
  }

  /** 'lobby' until the host starts the match and the first snapshot arrives. */
  get status(): 'lobby' | 'playing' {
    return this.lobby?.phase === 'match' && this.receivedSnapshot ? 'playing' : 'lobby';
  }

  get isHost(): boolean {
    return this.lobby?.hostId === this.localPlayerId;
  }

  /** Spectators, and players who joined during a match, watch without a player. */
  /** A quick match found by matchmaking (rather than a private party). */
  get quick(): LobbyInfo['quick'] {
    return this.lobby?.quick ?? null;
  }

  get isSpectator(): boolean {
    return this.lobby?.members.find((m) => m.id === this.localPlayerId)?.section === 'spectators';
  }

  // ── Lobby commands (the server checks who may do what) ─────────────────────

  moveTo(section: Section): void {
    this.room.send('section', { section });
  }

  addBot(team: Team, difficulty: Difficulty): void {
    this.room.send('add-bot', { team, difficulty });
  }

  removeBot(id: PlayerId): void {
    this.room.send('remove-bot', { id });
  }

  /** Picks another ulti in the lobby. */
  setUlti(ulti: UltiKind): void {
    this.room.send('ulti', { ulti });
  }

  /** The host picks a team's colours. */
  setKit(team: Team, kit: KitId): void {
    this.room.send('kit', { team, kit });
  }

  /** The host turns the Fiesta mode on or off. */
  setFiesta(fiesta: boolean): void {
    this.room.send('fiesta', { fiesta });
  }

  /** Votes for the stadium of the next match. */
  vote(stadium: StadiumId): void {
    this.room.send('vote', { stadium });
  }

  /** A typed message, or a quick one by its number. */
  sendChat(message: { text: string } | { quick: number }): void {
    this.room.send('chat', message);
  }

  setDuration(duration: number): void {
    this.room.send('duration', { duration });
  }

  /** Quick match: stop waiting, complete the teams with bots. */
  fillWithBots(): void {
    this.room.send('fill-bots');
  }

  startMatch(): void {
    this.room.send('start');
  }

  backToLobby(): void {
    this.room.send('lobby');
  }

  restart(): void {
    this.room.send('rematch');
  }

  // ── Match ─────────────────────────────────────────────────────────────────

  setInput(input: PlayerInput): void {
    this.input = input;
  }

  update(frameSeconds: number): GameEvent[] {
    const now = performance.now();
    this.fromServer?.flush(now);
    // Like the server, the local player moves in fixed 60 Hz ticks: one numbered input sent per tick.
    if (this.status === 'playing' && !this.isSpectator) {
      this.accumulator += Math.min(frameSeconds, MAX_FRAME);
      while (this.accumulator >= DT) {
        const message = this.predictor.tick(this.input);
        if (this.toServer) this.toServer.send(message, now);
        else this.room.send('input', message);
        this.accumulator -= DT;
      }
    }
    this.toServer?.flush(now);
    this.predictor.smooth(frameSeconds);

    const frame = this.buffer.advance(frameSeconds);
    if (!frame) return [];
    this.show(frame);
    return frame.events;
  }

  /** Online, the match does not stop when a player opens the menu. */
  setPaused(): void {}

  /** Leaves the party for good. */
  dispose(): void {
    this.leaving = true;
    saveTicket(null);
    clearInterval(this.pingTimer);
    void this.room.leave();
  }

  private receive(snapshot: SnapshotMessage): void {
    // A late snapshot of a match the host has just left behind.
    if (this.lobby?.phase !== 'match') return;
    this.buffer.push(snapshot);
    this.predictor.reconcile(snapshot);
    this.receivedSnapshot = true;
  }

  private clearMatch(): void {
    this.buffer.reset();
    this.predictor.reset();
    this.receivedSnapshot = false;
    this.state = createGame({ players: [] });
    this.previous = snapshotOf(this.state);
  }

  /** Remembered so that a closed tab or a page reload can come back to the same seat. */
  private keepTicket(): void {
    saveTicket({ serverUrl: this.serverUrl, token: this.room.reconnectionToken, savedAt: Date.now() });
  }

  /** The interpolated server state, with the local player replaced by its prediction. */
  private show({ from, to, alpha }: InterpolatedFrame): void {
    const predicted = this.predictor.player;
    const position = this.predictor.position(this.accumulator / DT);
    const players = new Map<PlayerId, Vec3>(from.players.map((p) => [p.id, clone(p.position)]));
    if (predicted && position && !this.predictor.serverDriven) {
      this.state = {
        ...to,
        players: to.players.map((p) => (p.id === this.localPlayerId ? { ...predicted, position } : p)),
      };
      players.set(this.localPlayerId, position);
    } else {
      this.state = to;
    }
    this.previous = { ball: clone(from.ball.position), players };
    this.alpha = alpha;
  }
}
