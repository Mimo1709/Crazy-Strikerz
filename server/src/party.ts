import {
  DEFAULT_KITS,
  electedStadium,
  STADIUMS,
  matchKits,
  MATCH,
  MAX_TEAM_SIZE,
  TEAM_SIZE,
  ULTI_KINDS,
  type Difficulty,
  type KitId,
  type Mode,
  type UltiKind,
  type LobbyBot,
  type LobbyInfo,
  type LobbyMember,
  type PlayerId,
  type Section,
  type StadiumId,
  type Team,
} from '@crazy-strikerz/shared';
import type { RosterEntry } from './match-host.ts';

export const MAX_SPECTATORS = 5;
/** Two full teams and the spectators. */
export const MAX_MEMBERS = MAX_TEAM_SIZE * 2 + MAX_SPECTATORS;
/** Seats kept for a group on its way stay kept this long (seconds), then free up. */
export const RESERVATION_SECONDS = 20;

/** Seats kept in a team of a quick match for a group of friends who are joining it. */
interface Reservation {
  team: Team;
  seats: number;
  until: number;
}

/**
 * A private party, independently of the network library: who sits in which section (team 1, team 2,
 * spectators), the bots added by the host, and the match settings. The first member is the host.
 *
 * With a `quickMode`, it is a quick match found by matchmaking instead: no host and no spectators,
 * newcomers go to the smaller team, and the match starts as soon as both teams are full.
 */
export class Party {
  readonly members: LobbyMember[] = [];
  readonly bots: LobbyBot[] = [];
  hostId: PlayerId | null = null;
  phase: LobbyInfo['phase'] = 'lobby';
  /** The colours of the two teams: picked by the host of a private party, the usual ones otherwise. */
  kits: [KitId, KitId] = [...DEFAULT_KITS];
  /** Items instead of ultis: the host's choice. */
  fiesta = false;
  private readonly votes = new Map<PlayerId, StadiumId>();
  /** A quick match has no vote: any stadium. A group against bots plays where its leader chose. */
  fixedStadium: StadiumId | null = null;
  private readonly reservations = new Map<string, Reservation>();
  private nextBot = 1;
  private readonly teamLimit: number;

  constructor(
    public duration: number = MATCH.defaultDuration,
    readonly quickMode: Mode | null = null,
    /** A ranked quick match: no bots, the ratings change with the result. */
    readonly ranked = false,
  ) {
    if (quickMode) this.fixedStadium = STADIUMS[Math.floor(Math.random() * STADIUMS.length)]!;
    this.teamLimit = quickMode ? TEAM_SIZE[quickMode] : MAX_TEAM_SIZE;
  }

  /**
   * Seats a newcomer in the first section with room, or returns null when the party is full. A member of a group
   * takes one of the seats kept for the group, next to their friends.
   */
  join(
    id: PlayerId,
    name: string,
    ulti: UltiKind = 'fire-shot',
    level: number | null = null,
    group: string | null = null,
    lead = false,
  ): Section | null {
    const reserved = group ? this.reservations.get(group) : undefined;
    if (reserved && this.phase === 'lobby') {
      reserved.seats -= 1;
      if (reserved.seats <= 0) this.reservations.delete(group!);
      this.members.push({ id, name, section: reserved.team, connected: true, ulti, level });
      return reserved.team;
    }
    // The leader of a group that opened this party is its host, whoever arrives first.
    if (lead && !this.quickMode) this.hostId = id;
    // During a match the teams are locked: newcomers watch.
    const sections: Section[] = this.quickMode
      ? ([0, 1] as const).filter((t) => this.hasRoom(t)).sort((a, b) => this.teamSize(a) - this.teamSize(b))
      : this.phase === 'match'
        ? ['spectators']
        : [0, 1, 'spectators'];
    const section =
      this.phase === 'match' && this.quickMode ? undefined : sections.find((s) => this.hasRoom(s));
    if (section === undefined) return null;
    this.members.push({ id, name, section, connected: true, ulti, level });
    if (!this.quickMode) this.hostId ??= id;
    return section;
  }

  /** Both teams are full: a quick match can start. */
  get full(): boolean {
    return this.teamSize(0) === this.teamLimit && this.teamSize(1) === this.teamLimit;
  }

  /** Players (and bots) still needed for a quick match. */
  get missing(): number {
    return 2 * this.teamLimit - this.teamSize(0) - this.teamSize(1);
  }

  /**
   * Quick match only: keeps seats in one team for a group of friends, so they play together. Returns the team,
   * or null when no team has that many free seats.
   */
  reserve(group: string, seats: number, now: number): Team | null {
    this.expireReservations(now);
    if (!this.quickMode || this.phase !== 'lobby' || seats < 1 || this.reservations.has(group)) return null;
    const team = ([0, 1] as const)
      .filter((t) => this.teamLimit - this.taken(t) >= seats)
      .sort((a, b) => this.taken(a) - this.taken(b))[0];
    if (team === undefined) return null;
    this.reservations.set(group, { team, seats, until: now + RESERVATION_SECONDS });
    return team;
  }

  /** Kept seats nobody came to take free up. */
  expireReservations(now: number): void {
    for (const [group, reservation] of this.reservations)
      if (reservation.until <= now) this.reservations.delete(group);
  }

  /** The host of a private party picks a team's colour; the other team changes if the two are too close. */
  setKit(by: PlayerId, team: Team, kit: KitId): boolean {
    if (!this.isHost(by) || this.phase !== 'lobby') return false;
    const wanted: [KitId, KitId] = [...this.kits];
    wanted[team] = kit;
    this.kits = matchKits(wanted, team);
    return true;
  }

  /**
   * A group playing against bots: the friends are in team 1, bots complete it and make the other team, in the mode
   * asked (the friends' team is never bigger than the mode).
   */
  fillForBotMatch(size: number, difficulty: Difficulty): void {
    for (const member of this.members) member.section = 0;
    while (this.teamSize(0) < size) this.pushBot(0, difficulty);
    while (this.teamSize(1) < size) this.pushBot(1, difficulty);
  }

  /** Quick match only: anybody waiting may fill the empty seats with bots, to play right away. */
  fillWithBots(by: PlayerId, difficulty: Difficulty = 'normal'): boolean {
    // Friends are on their way to kept seats: no bots in their place.
    // Ranked: only real players, the result changes their rating.
    if (
      !this.quickMode ||
      this.ranked ||
      this.phase !== 'lobby' ||
      !this.member(by) ||
      this.reservations.size > 0
    )
      return false;
    for (const team of [0, 1] as const) while (this.hasRoom(team)) this.pushBot(team, difficulty);
    return true;
  }

  /** The host leaving hands the party over to the next member. */
  leave(id: PlayerId): void {
    const index = this.members.findIndex((m) => m.id === id);
    if (index === -1) return;
    this.members.splice(index, 1);
    this.votes.delete(id);
    if (this.hostId === id) this.hostId = this.members[0]?.id ?? null;
  }

  member(id: PlayerId): LobbyMember | undefined {
    return this.members.find((m) => m.id === id);
  }

  setConnected(id: PlayerId, connected: boolean): void {
    const member = this.member(id);
    if (member) member.connected = connected;
  }

  /** A member changes section, if it has room. Teams are locked during a match. */
  move(id: PlayerId, section: Section): boolean {
    const member = this.member(id);
    if (!member || this.phase !== 'lobby' || member.section === section || !this.hasRoom(section))
      return false;
    member.section = section;
    return true;
  }

  addBot(by: PlayerId, team: Team, difficulty: Difficulty): boolean {
    if (!this.isHost(by) || this.phase !== 'lobby' || !this.hasRoom(team)) return false;
    this.pushBot(team, difficulty);
    return true;
  }

  /** Bots get the ultis in turn, so a team of bots mixes offensive and defensive ones. */
  private pushBot(team: Team, difficulty: Difficulty): void {
    const number = this.nextBot++;
    this.bots.push({
      id: `bot-${number}`,
      team,
      difficulty,
      ulti: ULTI_KINDS[(number - 1) % ULTI_KINDS.length]!,
    });
  }

  removeBot(by: PlayerId, botId: PlayerId): boolean {
    const index = this.bots.findIndex((b) => b.id === botId);
    if (!this.isHost(by) || this.phase !== 'lobby' || index === -1) return false;
    this.bots.splice(index, 1);
    return true;
  }

  setDuration(by: PlayerId, duration: number): boolean {
    if (!this.isHost(by) || this.phase !== 'lobby') return false;
    this.duration = duration;
    return true;
  }

  setFiesta(by: PlayerId, fiesta: boolean): boolean {
    if (!this.isHost(by) || this.phase !== 'lobby') return false;
    this.fiesta = fiesta;
    return true;
  }

  /** Everybody votes for the stadium, spectators too; a new vote replaces the previous one. */
  vote(by: PlayerId, stadium: StadiumId): boolean {
    if (this.quickMode || this.phase !== 'lobby' || !this.member(by)) return false;
    this.votes.set(by, stadium);
    return true;
  }

  /** Where the match is played: the stadium with the most votes. */
  get stadium(): StadiumId {
    return this.fixedStadium ?? electedStadium(Object.fromEntries(this.votes), this.hostId);
  }

  /** Every member picks their own ulti in the lobby (the "vestiaire" before the match). */
  setUlti(by: PlayerId, ulti: UltiKind): boolean {
    const member = this.member(by);
    if (!member || this.phase !== 'lobby') return false;
    member.ulti = ulti;
    return true;
  }

  /** A match needs at least one player or bot in each team. */
  get canStart(): boolean {
    return this.teamSize(0) > 0 && this.teamSize(1) > 0;
  }

  /** The seats of the match: the members of both teams, then the bots. */
  roster(): RosterEntry[] {
    return [
      ...this.members
        .filter((m) => m.section !== 'spectators')
        .map((m) => ({ id: m.id, team: m.section as Team, ulti: m.ulti })),
      ...this.bots.map((b) => ({ id: b.id, team: b.team, bot: b.difficulty, ulti: b.ulti })),
    ];
  }

  isHost(id: PlayerId): boolean {
    return this.hostId === id;
  }

  info(code: string, replaced: PlayerId[] = [], estimate: number | null = null): LobbyInfo {
    return {
      code,
      hostId: this.hostId,
      members: this.members.map((m) => ({ ...m })),
      bots: this.bots.map((b) => ({ ...b })),
      duration: this.duration,
      phase: this.phase,
      replaced,
      quick: this.quickMode
        ? { mode: this.quickMode, ranked: this.ranked, needed: 2 * this.teamLimit, estimate }
        : null,
      kits: [...this.kits],
      fiesta: this.fiesta,
      votes: Object.fromEntries(this.votes),
      stadium: this.stadium,
    };
  }

  teamSize(team: Team): number {
    return (
      this.members.filter((m) => m.section === team).length + this.bots.filter((b) => b.team === team).length
    );
  }

  /** Seats of a team taken by players, bots, or kept for a group on its way. */
  private taken(team: Team): number {
    let kept = 0;
    for (const r of this.reservations.values()) if (r.team === team) kept += r.seats;
    return this.teamSize(team) + kept;
  }

  private hasRoom(section: Section): boolean {
    if (section === 'spectators')
      return this.members.filter((m) => m.section === 'spectators').length < MAX_SPECTATORS;
    return this.taken(section) < this.teamLimit;
  }
}
