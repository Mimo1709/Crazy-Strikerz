import { Client, type Room } from '@colyseus/sdk';
import type { FriendInvite, FriendsInfo, NoticeMessage } from '@crazy-strikerz/shared';

/**
 * The player's link to their friends, while signed in: the friends list (who is online), requests, and
 * invitations into groups. One connection kept open as long as the game is.
 */
export class SocialSession {
  info: FriendsInfo = { friends: [], incoming: [], outgoing: [] };
  /** Grows at every change of the list. */
  version = 0;
  onChange: (() => void) | null = null;
  onInvite: ((invite: FriendInvite) => void) | null = null;
  onNotice: ((text: string) => void) | null = null;
  private closing = false;

  static async connect(serverUrl: string, token: string): Promise<SocialSession> {
    return new SocialSession(await new Client(serverUrl).joinOrCreate('social', { token }));
  }

  private constructor(private readonly room: Room) {
    room.onMessage('friends', (info: FriendsInfo) => {
      this.info = info;
      this.version += 1;
      this.onChange?.();
    });
    room.onMessage('invite', (invite: FriendInvite) => this.onInvite?.(invite));
    room.onMessage('notice', (notice: NoticeMessage) => this.onNotice?.(notice.text));
    room.onLeave(() => {
      if (!this.closing) this.onNotice?.('Liste d’amis déconnectée.');
    });
  }

  add(tag: string): void {
    this.room.send('add', { tag });
  }

  respond(tag: string, accept: boolean): void {
    this.room.send('respond', { tag, accept });
  }

  remove(tag: string): void {
    this.room.send('remove', { tag });
  }

  invite(tag: string, group: string): void {
    this.room.send('invite', { tag, group });
  }

  /** In a match or not: shown to friends. */
  setPlaying(playing: boolean): void {
    this.room.send('status', { playing });
  }

  close(): void {
    this.closing = true;
    void this.room.leave();
  }
}
