import { matchMaker, Room, type Client } from '@colyseus/core';
import {
  ChatLimiter,
  cleanChat,
  DT,
  levelOf,
  MatchStatsTracker,
  matchResult,
  MODES,
  RATING_START,
  ratingChanges,
  partyCode,
  quickChat,
  TEAM_SIZE,
  TICK_RATE,
  toKitId,
  toStadiumId,
  type Difficulty,
  type ChatMessage,
  type GameEvent,
  type MatchSummaryMessage,
  type Mode,
  type NoticeMessage,
  type PlayerId,
  type ProgressMessage,
  type SnapshotMessage,
  type StadiumId,
  type Team,
  type UltiKind,
} from '@crazy-strikerz/shared';
import type { UserId } from '../accounts/store.ts';
import { MatchHost } from '../match-host.ts';
import { MAX_MEMBERS, Party } from '../party.ts';
import { queueStats } from '../queue-stats.ts';
import { services } from '../services.ts';
import { telemetry, type MatchTelemetry } from '../telemetry.ts';
import {
  field,
  sanitizeDifficulty,
  sanitizeDuration,
  sanitizeInput,
  sanitizeMode,
  sanitizeName,
  sanitizeSection,
  sanitizeSeq,
  sanitizeTeam,
  sanitizeUlti,
} from '../sanitize.ts';

/** Snapshots are sent at 30 Hz: every other tick of the 60 Hz simulation. */
const TICKS_PER_SNAPSHOT = 2;
/** How long a player who lost the connection keeps their place (a bot plays for them meanwhile). */
export const RECONNECT_SECONDS = 60;

/** The quick matches open on this server, to place a group of friends in one of them. */
const quickRooms = new Set<PartyRoom>();

/** A member of a group on its way to a quick match. */
export interface GroupSeat {
  name: string;
  ulti: UltiKind;
  token: string | null;
}

/**
 * Opens a private party for a group of friends (its leader is the host), or a match of the group against bots.
 * Returns one seat reservation per member, in order (the first one is the leader).
 */
export const openGroupParty = async (
  seats: GroupSeat[],
  options: {
    duration: number;
    botMatch?: { mode: Mode; difficulty: Difficulty; fiesta: boolean; stadium: StadiumId };
  },
) => {
  const created = await matchMaker.createRoom('party', {
    duration: options.duration,
    ...(options.botMatch ? { botMatch: { ...options.botMatch, players: seats.length } } : {}),
  });
  const listing = await matchMaker.getRoomById(created.roomId);
  return Promise.all(seats.map((seat, i) => matchMaker.reserveSeatFor(listing, { ...seat, lead: i === 0 })));
};

/**
 * Places a group of friends in the same team of a quick match of this mode: in one still forming when a team
 * has room for all of them, in a new one otherwise. Returns one seat reservation per member, in order.
 */
export const placeGroup = async (mode: Mode, group: string, seats: GroupSeat[], ranked = false) => {
  const now = Date.now() / 1000;
  let room = [...quickRooms].find(
    (r) =>
      r.mode === mode &&
      r.ranked === ranked &&
      !r.locked &&
      r.reserveForGroup(group, seats.length, now) !== null,
  );
  if (!room) {
    const created = await matchMaker.createRoom(ranked ? 'ranked' : 'quick', { mode });
    room = matchMaker.getLocalRoomById(created.roomId) as PartyRoom;
    if (room.reserveForGroup(group, seats.length, now) === null) throw new Error('Groupe trop grand.');
  }
  const listing = await matchMaker.getRoomById(room.roomId);
  return Promise.all(seats.map((seat) => matchMaker.reserveSeatFor(listing, { ...seat, mode, group })));
};

/**
 * A private party: the lobby (teams, spectators, bots) and then its matches. The server is authoritative:
 * players only send their inputs, the room runs the simulation and broadcasts the resulting state.
 * Its id is the short code friends type to join.
 *
 * Created with `quick: true`, the same room is a quick match found by matchmaking: players of the same mode
 * are put together, and the match starts by itself once both teams are full.
 */
export class PartyRoom extends Room {
  override maxClients = MAX_MEMBERS;
  private party!: Party;
  private host: MatchHost | null = null;
  private matchTelemetry: MatchTelemetry | null = null;
  /** The statistics of the match being played (MVP, history). */
  private stats = new MatchStatsTracker();
  private pendingEvents: GameEvent[] = [];
  private ticksSinceSnapshot = 0;
  /** A group playing against bots: how many friends are coming, the mode and the bots' level. */
  private botMatch: { players: number; size: number; difficulty: Difficulty } | null = null;
  /** When the first player started waiting for a quick match. */
  private waitingSince = Date.now();
  /** The account of each member signed in. */
  private readonly users = new Map<PlayerId, UserId>();
  /** Goals of each player in the current match, for their XP. */
  private goals = new Map<PlayerId, number>();
  private readonly chat = new ChatLimiter();

  /** The mode of a quick match, null for a private party. */
  get mode(): Mode | null {
    return this.party.quickMode;
  }

  /** The ranked queue (signed-in players only, no bots). */
  get ranked(): boolean {
    return this.party.ranked;
  }

  /** Keeps seats for a group of friends (see `placeGroup`). */
  reserveForGroup(group: string, seats: number, now: number): Team | null {
    return this.party.reserve(group, seats, now);
  }

  override onCreate(options: unknown): void {
    this.roomId = partyCode();
    const quickMode = field(options, 'quick') === true ? sanitizeMode(field(options, 'mode')) : null;
    const ranked = quickMode !== null && field(options, 'ranked') === true;
    this.party = new Party(sanitizeDuration(field(options, 'duration')), quickMode, ranked);
    if (quickMode) {
      this.maxClients = this.party.missing;
      quickRooms.add(this);
    }
    const bots = field(options, 'botMatch');
    if (bots && typeof field(bots, 'players') === 'number') {
      this.botMatch = {
        players: Math.max(1, Math.min(3, Number(field(bots, 'players')))),
        size: TEAM_SIZE[sanitizeMode(field(bots, 'mode'))],
        difficulty: sanitizeDifficulty(field(bots, 'difficulty')),
      };
    }

    if (bots) {
      this.party.fiesta = field(bots, 'fiesta') === true;
      this.party.fixedStadium = toStadiumId(field(bots, 'stadium'));
    }

    this.onMessage('input', (client: Client, message: unknown) => {
      this.host?.setInput(client.sessionId, sanitizeInput(message), sanitizeSeq(message));
    });
    this.onMessage('section', (client: Client, message: unknown) => {
      const section = sanitizeSection(field(message, 'section'));
      if (section !== null && this.party.move(client.sessionId, section)) this.sendLobby();
    });
    this.onMessage('add-bot', (client: Client, message: unknown) => {
      const team = sanitizeTeam(field(message, 'team'));
      const difficulty = sanitizeDifficulty(field(message, 'difficulty'));
      if (team !== null && this.party.addBot(client.sessionId, team, difficulty)) this.sendLobby();
    });
    this.onMessage('remove-bot', (client: Client, message: unknown) => {
      if (this.party.removeBot(client.sessionId, String(field(message, 'id')))) this.sendLobby();
    });
    this.onMessage('duration', (client: Client, message: unknown) => {
      if (this.party.setDuration(client.sessionId, sanitizeDuration(field(message, 'duration'))))
        this.sendLobby();
    });
    this.onMessage('kit', (client: Client, message: unknown) => {
      const team = sanitizeTeam(field(message, 'team'));
      const kit = toKitId(field(message, 'kit'));
      if (team !== null && kit && this.party.setKit(client.sessionId, team, kit)) this.sendLobby();
    });
    this.onMessage('fiesta', (client: Client, message: unknown) => {
      if (this.party.setFiesta(client.sessionId, field(message, 'fiesta') === true)) this.sendLobby();
    });
    this.onMessage('vote', (client: Client, message: unknown) => {
      const stadium = toStadiumId(field(message, 'stadium'));
      if (stadium && this.party.vote(client.sessionId, stadium)) this.sendLobby();
    });
    this.onMessage('chat', (client: Client, message: unknown) => this.onChat(client, message));
    this.onMessage('ulti', (client: Client, message: unknown) => {
      if (this.party.setUlti(client.sessionId, sanitizeUlti(field(message, 'ulti')))) this.sendLobby();
    });
    // A client asks again for the lobby once its handlers are ready: the one sent while it was joining
    // may arrive before it listens (and a quick match can start right at that moment).
    this.onMessage('sync', (client: Client) => client.send('lobby', this.lobbyInfo()));
    this.onMessage('start', (client: Client) => {
      if (this.party.isHost(client.sessionId) && this.party.phase === 'lobby' && this.party.canStart)
        this.startMatch();
    });
    // Waiting too long for a quick match: complete it with bots and play now.
    this.onMessage('fill-bots', (client: Client) => {
      if (this.party.fillWithBots(client.sessionId)) this.startMatch();
    });
    this.onMessage('rematch', (client: Client) => {
      if (!this.party.isHost(client.sessionId) || !this.host) return;
      this.host.restart();
      this.goals = new Map();
      this.stats = new MatchStatsTracker();
      this.matchTelemetry = telemetry.match();
      this.sendLobby();
    });
    this.onMessage('lobby', (client: Client) => {
      if (!this.party.isHost(client.sessionId)) return;
      this.backToLobby();
    });
    // Colyseus runs the fixed 60 Hz step and catches up on its own after a slow frame.
    this.setFixedTimestep(() => this.runTick(), TICK_RATE);
  }

  override async onJoin(client: Client, options: unknown): Promise<void> {
    // Signed in: the account's pseudo and level (nobody can play under somebody else's account name).
    const account = await services.accounts.accountOf(field(options, 'token')).catch(() => null);
    if (this.party.ranked && !account) throw new Error('Connecte-toi pour jouer en classé.');
    const name = account?.name ?? sanitizeName(field(options, 'name'));
    const level = account ? levelOf(account.xp).level : null;
    const group = field(options, 'group');
    const seat = this.party.join(
      client.sessionId,
      name,
      sanitizeUlti(field(options, 'ulti')),
      level,
      typeof group === 'string' ? group : null,
      field(options, 'lead') === true,
    );
    if (seat === null) throw new Error('La partie est pleine.');
    if (account) this.users.set(client.sessionId, account.id);
    if (this.party.quickMode && this.party.full) this.startMatch();
    else if (this.botMatch && this.party.members.length >= this.botMatch.players) {
      // The whole group is here: bots complete the teams and the match starts.
      this.party.fillForBotMatch(this.botMatch.size, this.botMatch.difficulty);
      this.botMatch = null;
      this.startMatch();
    } else this.sendLobby();
  }

  override onDispose(): void {
    quickRooms.delete(this);
  }

  private startMatch(): void {
    this.host = new MatchHost(this.party.roster(), this.party.duration, {
      fiesta: this.party.fiesta,
      stadium: this.party.stadium,
    });
    this.goals = new Map();
    this.stats = new MatchStatsTracker();
    // Somebody who left while away from the lobby is played by a bot from the start.
    for (const member of this.party.members) if (!member.connected) this.host.replaceWithBot(member.id);
    this.party.phase = 'match';
    this.matchTelemetry = telemetry.match();
    if (this.party.quickMode) {
      // The match is found: nobody else joins it, and its waiting time improves the next estimates.
      void this.lock();
      queueStats.record(this.party.quickMode, (Date.now() - this.waitingSince) / 1000);
    }
    this.sendLobby();
  }

  /** The connection dropped (wifi, closed tab): a bot plays meanwhile, and the seat waits for a while. */
  override onDrop(client: Client): void {
    const member = this.party.member(client.sessionId);
    if (!member) return;
    this.party.setConnected(client.sessionId, false);
    this.host?.replaceWithBot(client.sessionId);
    const inMatch = this.host?.roster.some((seat) => seat.id === client.sessionId) ?? false;
    this.notice(
      inMatch ? `${member.name} s'est déconnecté : un bot le remplace.` : `${member.name} s'est déconnecté.`,
    );
    this.sendLobby();
    void this.allowReconnection(client, RECONNECT_SECONDS);
  }

  override onReconnect(client: Client): void {
    const member = this.party.member(client.sessionId);
    if (!member) return;
    this.party.setConnected(client.sessionId, true);
    this.host?.giveBack(client.sessionId);
    this.notice(`${member.name} est de retour !`);
    this.sendLobby();
  }

  /** Gone for good (quit, or did not come back in time). In a match, the bot keeps the seat. */
  override onLeave(client: Client): void {
    const member = this.party.member(client.sessionId);
    if (!member) return;
    this.host?.replaceWithBot(client.sessionId);
    this.party.leave(client.sessionId);
    this.users.delete(client.sessionId);
    this.chat.forget(client.sessionId);
    this.notice(`${member.name} a quitté la partie.`);
    this.sendLobby();
  }

  private backToLobby(): void {
    this.host = null;
    this.party.phase = 'lobby';
    this.pendingEvents = [];
    this.sendLobby();
  }

  /** A quick message ({ quick: 0..3 }) or a typed one ({ text }), sent to everybody in the room. */
  private onChat(client: Client, message: unknown): void {
    const member = this.party.member(client.sessionId);
    if (!member) return;
    const quick = quickChat(field(message, 'quick'));
    const text = quick ?? cleanChat(field(message, 'text'));
    if (!text || !this.chat.allow(client.sessionId, Date.now() / 1000)) return;
    const line: ChatMessage = { from: member.name, section: member.section, text, quick: quick !== null };
    this.broadcast('chat', line);
  }

  /**
   * The final whistle: every player signed in gets the XP of the match (and its statistics), and is told how much.
   * A player replaced by a bot after losing the connection still gets it: the seat was theirs.
   */
  private async rewardMatch(winner: Team | null): Promise<void> {
    const host = this.host;
    if (!host) return;
    const seats = host.roster;
    const report = this.stats.report(winner);
    const names: Record<PlayerId, string> = {};
    for (const seat of seats) names[seat.id] = this.party.member(seat.id)?.name ?? 'Bot';
    this.broadcast('summary', { report, names } satisfies MatchSummaryMessage);

    const score = host.state.match.score;
    const size = Math.max(...([0, 1] as const).map((t) => seats.filter((s) => s.team === t).length));
    const mode = MODES[size - 1] ?? '1v1';
    // Ranked: every player's rating before the match, for the points won or lost.
    const changes = this.party.ranked ? await this.rankedChanges(winner) : null;
    await Promise.all(
      seats.map(async (seat) => {
        const userId = this.users.get(seat.id);
        if (userId === undefined) return;
        const result = matchResult(winner, seat.team);
        const stats = report.players.find((p) => p.id === seat.id)?.stats;
        const progress = await services.accounts
          .recordMatch(
            userId,
            result,
            this.goals.get(seat.id) ?? 0,
            null,
            stats && {
              mode,
              ranked: this.party.ranked,
              result,
              score: seat.team === 0 ? [score[0], score[1]] : [score[1], score[0]],
              stats,
              mvp: report.mvp === seat.id,
              ratingChange: changes ? changes[seat.team] : null,
            },
          )
          .catch((error: Error) => {
            console.error('XP non enregistrée :', error.message);
            return null;
          });
        const client = this.clients.find((c) => c.sessionId === seat.id);
        if (progress && client) client.send('progress', progress satisfies ProgressMessage);
      }),
    );
  }

  /** The points each team wins or loses, from the ratings of its players (a guest counts as a new player). */
  private async rankedChanges(winner: Team | null): Promise<Record<Team, number>> {
    const ratings: Record<Team, number[]> = { 0: [], 1: [] };
    for (const seat of this.host?.roster ?? []) {
      const userId = this.users.get(seat.id);
      const rating = userId === undefined ? null : await services.accounts.ratingOf(userId).catch(() => null);
      ratings[seat.team].push(rating ?? RATING_START);
    }
    return ratingChanges(ratings, winner);
  }

  private notice(text: string): void {
    const message: NoticeMessage = { text };
    this.broadcast('notice', message);
  }

  private lobbyInfo() {
    const replaced: PlayerId[] = this.host?.replaced ?? [];
    const mode = this.party.quickMode;
    return this.party.info(this.roomId, replaced, mode ? queueStats.estimate(mode) : null);
  }

  private sendLobby(): void {
    this.broadcast('lobby', this.lobbyInfo());
  }

  private runTick(): void {
    const host = this.host;
    if (!host) return;
    const events = host.tick(DT);
    this.matchTelemetry?.observe(host.state, events);
    this.stats.observe(host.state, events);
    for (const event of events) {
      if (event.type === 'goal' && event.scorerId) {
        // An own goal is no goal for the XP.
        const scorer = host.state.players.find((p) => p.id === event.scorerId);
        if (scorer?.team === event.team)
          this.goals.set(event.scorerId, (this.goals.get(event.scorerId) ?? 0) + 1);
      }
      if (event.type === 'end') void this.rewardMatch(event.winner);
    }
    this.pendingEvents.push(...events);
    this.ticksSinceSnapshot += 1;
    if (this.ticksSinceSnapshot < TICKS_PER_SNAPSHOT) return;
    const snapshot: SnapshotMessage = {
      ...host.state,
      events: this.pendingEvents,
      acks: Object.fromEntries(host.acks),
    };
    this.broadcast('snapshot', snapshot);
    this.pendingEvents = [];
    this.ticksSinceSnapshot = 0;
  }
}
