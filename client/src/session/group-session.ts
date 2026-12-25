import { Client, type Room } from '@colyseus/sdk';
import type { ChatMessage, GroupInfo, Mode, NoticeMessage, UltiKind } from '@crazy-strikerz/shared';

/** What a member needs to join the match the server found for the group. */
export type SeatReservation = Parameters<Client['consumeSeatReservation']>[0];

/**
 * A group lobby on the server: friends gathered with an invitation code. It stays open during the matches, so the
 * group finds itself again afterwards.
 */
export class GroupSession {
  info: GroupInfo | null = null;
  /** Grows at every change, so the screen knows when to redraw. */
  version = 0;
  onMatch: ((reservation: SeatReservation) => void) | null = null;
  onChat: ((message: ChatMessage) => void) | null = null;
  onNotice: ((text: string) => void) | null = null;
  /** The connection to the group was lost. */
  onLost: (() => void) | null = null;
  private leaving = false;

  static async create(serverUrl: string, options: GroupJoinOptions): Promise<GroupSession> {
    return new GroupSession(await new Client(serverUrl).create('group', options), serverUrl);
  }

  static async join(serverUrl: string, code: string, options: GroupJoinOptions): Promise<GroupSession> {
    return new GroupSession(await new Client(serverUrl).joinById(code, options), serverUrl);
  }

  private constructor(
    private readonly room: Room,
    readonly serverUrl: string,
  ) {
    room.onMessage('group', (info: GroupInfo) => {
      this.info = info;
      this.version += 1;
    });
    room.onMessage('match', (reservation: SeatReservation) => this.onMatch?.(reservation));
    room.onMessage('chat', (message: ChatMessage) => this.onChat?.(message));
    room.onMessage('notice', (notice: NoticeMessage) => this.onNotice?.(notice.text));
    room.onLeave(() => {
      if (!this.leaving) this.onLost?.();
    });
    room.send('sync');
  }

  get me(): string {
    return this.room.sessionId;
  }

  get isLeader(): boolean {
    return this.info?.leaderId === this.me;
  }

  setReady(ready: boolean): void {
    this.room.send('ready', { ready });
  }

  /** The leader picks what the group plays. */
  setMode(mode: Mode, kind: GroupInfo['kind'] = 'quick'): void {
    this.room.send('mode', { mode, kind });
  }

  setUlti(ulti: UltiKind): void {
    this.room.send('ulti', { ulti });
  }

  /** The leader starts: matchmaking, a private party, or a match against bots (with their settings). */
  search(
    options: {
      kind: GroupInfo['kind'];
      difficulty?: string;
      duration?: number;
      fiesta?: boolean;
      stadium?: string;
    } = { kind: 'quick' },
  ): void {
    this.room.send('search', options);
  }

  sendChat(message: { text: string } | { quick: number }): void {
    this.room.send('chat', message);
  }

  leave(): void {
    this.leaving = true;
    void this.room.leave();
  }
}

export interface GroupJoinOptions {
  name: string;
  ulti: UltiKind;
  token: string | null;
}
