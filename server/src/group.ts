import {
  MAX_TEAM_SIZE,
  TEAM_SIZE,
  type GroupInfo,
  type Mode,
  type PlayerId,
  type UltiKind,
} from '@crazy-strikerz/shared';

/** A group is at most a full team of 3v3. */
export const MAX_GROUP = MAX_TEAM_SIZE;

interface Member {
  id: PlayerId;
  name: string;
  level: number | null;
  rating: number | null;
  ready: boolean;
  ulti: UltiKind;
  /** The member's session token (signed in), to keep their account in the match. Never sent to others. */
  token: string | null;
  tag: string | null;
}

/**
 * A group lobby, independently of the network library: friends gathered with an invitation code, each saying
 * they are ready, then the leader starts the search and the whole group plays in the same team.
 * The first member is the leader.
 */
export class Group {
  readonly members: Member[] = [];
  leaderId: PlayerId | null = null;
  mode: Mode = '2v2';
  kind: GroupInfo['kind'] = 'quick';
  status: GroupInfo['status'] = 'idle';

  join(
    id: PlayerId,
    name: string,
    ulti: UltiKind,
    level: number | null,
    token: string | null,
    tag: string | null = null,
    rating: number | null = null,
  ): boolean {
    if (this.members.length >= MAX_GROUP) return false;
    this.members.push({ id, name, level, rating, ready: false, ulti, token, tag });
    this.leaderId ??= id;
    this.fitMode();
    return true;
  }

  /** The leader leaving hands the group over to the next member. */
  leave(id: PlayerId): void {
    const index = this.members.findIndex((m) => m.id === id);
    if (index === -1) return;
    this.members.splice(index, 1);
    if (this.leaderId === id) this.leaderId = this.members[0]?.id ?? null;
  }

  member(id: PlayerId): Member | undefined {
    return this.members.find((m) => m.id === id);
  }

  setReady(id: PlayerId, ready: boolean): boolean {
    const member = this.member(id);
    if (!member || this.status !== 'idle') return false;
    member.ready = ready;
    return true;
  }

  setUlti(id: PlayerId, ulti: UltiKind): boolean {
    const member = this.member(id);
    if (!member || this.status !== 'idle') return false;
    member.ulti = ulti;
    return true;
  }

  /** Only the leader picks what the group plays, and only a mode where the whole group fits in a team. */
  setMode(by: PlayerId, mode: Mode, kind: GroupInfo['kind'] = 'quick'): boolean {
    if (by !== this.leaderId || this.status !== 'idle' || TEAM_SIZE[mode] < this.members.length) return false;
    this.mode = mode;
    this.kind = kind;
    return true;
  }

  /** Why the leader cannot start the search yet, or null when everybody is ready. */
  blocker(by: PlayerId, ranked = false): string | null {
    if (by !== this.leaderId) return 'Seul le chef du groupe lance la recherche.';
    const guests = this.members.filter((m) => m.token === null);
    if (ranked && guests.length)
      return `Le classé demande un compte : ${guests.map((m) => m.name).join(', ')} doit se connecter.`;
    if (this.status !== 'idle') return 'La recherche est déjà lancée.';
    if (TEAM_SIZE[this.mode] < this.members.length)
      return `Vous êtes ${this.members.length} : choisissez un mode plus grand.`;
    const waiting = this.members.filter((m) => !m.ready && m.id !== this.leaderId);
    if (waiting.length) return `En attente : ${waiting.map((m) => m.name).join(', ')} pas encore prêt.`;
    return null;
  }

  /** The search is over (match found or failed): everybody says again when they are ready. */
  reset(): void {
    this.status = 'idle';
    for (const member of this.members) member.ready = false;
  }

  info(code: string): GroupInfo {
    return {
      code,
      leaderId: this.leaderId,
      members: this.members.map(({ id, name, tag, level, rating, ready }) => ({
        id,
        name,
        tag,
        level,
        rating,
        ready,
      })),
      mode: this.mode,
      kind: this.kind,
      status: this.status,
    };
  }

  /** A newcomer may make the group too big for its mode: it moves up to the next mode that fits. */
  private fitMode(): void {
    if (TEAM_SIZE[this.mode] >= this.members.length) return;
    this.mode = (['1v1', '2v2', '3v3'] as const).find((m) => TEAM_SIZE[m] >= this.members.length) ?? '3v3';
  }
}
