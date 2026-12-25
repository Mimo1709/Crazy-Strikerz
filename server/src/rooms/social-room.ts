import { Room, type Client } from '@colyseus/core';
import {
  ChatLimiter,
  levelOf,
  normalizeCode,
  type FriendEntry,
  type FriendInvite,
  type FriendsInfo,
  type NoticeMessage,
} from '@crazy-strikerz/shared';
import { AccountError } from '../accounts/accounts.ts';
import { Friends } from '../accounts/friends.ts';
import type { Account, UserId } from '../accounts/store.ts';
import { field } from '../sanitize.ts';
import { services } from '../services.ts';

/** What each connected player is doing, for their friends' lists. */
type Presence = 'online' | 'playing';

/**
 * The social side of the game, for players signed in: who is connected, the friends lists, friend requests and
 * invitations into a group. Every signed-in player keeps one connection to it while the game is open; changes
 * reach the friends concerned at once.
 */
export class SocialRoom extends Room {
  override maxClients = 5000;
  private readonly clientsOf = new Map<UserId, Set<Client>>();
  private readonly statusOf = new Map<UserId, Presence>();
  private readonly limiter = new ChatLimiter();

  private get friends(): Friends {
    return new Friends(services.accounts.store);
  }

  override onCreate(): void {
    // Kept open even when nobody is there: there is only one, everybody meets in it.
    this.autoDispose = false;
    this.onMessage('add', (client: Client, message: unknown) =>
      this.act(client, async (me) => {
        const { kind, other } = await this.friends.request(me, field(message, 'tag'));
        this.notice(
          client,
          kind === 'sent' ? `Demande envoyée à ${other.name} !` : `${other.name} et toi êtes amis !`,
        );
        if (kind === 'sent') this.noticeUser(other.id, `Nouvelle demande d’ami de ${this.nameOf(client)} !`);
        else this.noticeUser(other.id, `${this.nameOf(client)} a accepté ta demande d’ami !`);
        await this.refresh(me, other.id);
      }),
    );
    this.onMessage('respond', (client: Client, message: unknown) =>
      this.act(client, async (me) => {
        const accept = field(message, 'accept') === true;
        const other = await this.friends.respond(me, field(message, 'tag'), accept);
        if (accept) this.noticeUser(other.id, `${this.nameOf(client)} a accepté ta demande d’ami !`);
        await this.refresh(me, other.id);
      }),
    );
    this.onMessage('remove', (client: Client, message: unknown) =>
      this.act(client, async (me) => {
        const other = await this.friends.remove(me, field(message, 'tag'));
        await this.refresh(me, other.id);
      }),
    );
    this.onMessage('invite', (client: Client, message: unknown) =>
      this.act(client, async (me) => {
        const other = await this.friends.byTag(field(message, 'tag'));
        const group = normalizeCode(String(field(message, 'group') ?? ''));
        if (!group || !(await this.friends.areFriends(me, other.id)))
          throw new AccountError('Tu ne peux inviter que tes amis.');
        const targets = this.clientsOf.get(other.id);
        if (!targets?.size) throw new AccountError(`${other.name} n’est pas connecté.`);
        const invite: FriendInvite = { from: this.nameOf(client), tag: this.tagOf(client), group };
        for (const target of targets) target.send('invite', invite);
        this.notice(client, `Invitation envoyée à ${other.name}.`);
      }),
    );
    // In a match or back in the menus: friends see it.
    this.onMessage('status', (client: Client, message: unknown) => {
      const me = this.userOf(client);
      if (me === null) return;
      const status: Presence = field(message, 'playing') === true ? 'playing' : 'online';
      if (this.statusOf.get(me) === status) return;
      this.statusOf.set(me, status);
      void this.refreshFriendsOf(me);
    });
  }

  /** Only players signed in: the session token gives the account. */
  override async onJoin(client: Client, options: unknown): Promise<void> {
    const account = await services.accounts.accountOf(field(options, 'token'));
    if (!account) throw new Error('Connecte-toi pour avoir des amis.');
    client.userData = { id: account.id, name: account.name, tag: account.tag };
    const first = !this.clientsOf.has(account.id);
    if (first) this.clientsOf.set(account.id, new Set());
    this.clientsOf.get(account.id)!.add(client);
    if (first) this.statusOf.set(account.id, 'online');
    await this.sendList(account.id);
    // Friends see them come online.
    if (first) await this.refreshFriendsOf(account.id);
  }

  override async onLeave(client: Client): Promise<void> {
    const me = this.userOf(client);
    if (me === null) return;
    const clients = this.clientsOf.get(me);
    clients?.delete(client);
    if (clients && clients.size === 0) {
      this.clientsOf.delete(me);
      this.statusOf.delete(me);
      this.limiter.forget(String(me));
      await this.refreshFriendsOf(me).catch(() => undefined);
    }
  }

  /** Runs a player's action; a refusal (unknown ID, not friends…) is told to them in words. */
  private act(client: Client, work: (me: UserId) => Promise<void>): void {
    const me = this.userOf(client);
    if (me === null) return;
    if (!this.limiter.allow(String(me), Date.now() / 1000)) {
      this.notice(client, 'Doucement ! Réessaie dans quelques secondes.');
      return;
    }
    work(me).catch((error: unknown) => {
      if (error instanceof AccountError) this.notice(client, error.message);
      else {
        console.error('Amis :', error);
        this.notice(client, 'Le serveur des amis ne répond pas, réessaie dans un instant.');
      }
    });
  }

  /** Sends their friends list again to these players (those connected). */
  private async refresh(...users: UserId[]): Promise<void> {
    await Promise.all(users.map((user) => this.sendList(user)));
  }

  private async refreshFriendsOf(user: UserId): Promise<void> {
    const { friends } = await this.friends.list(user);
    await this.refresh(...friends.map((f) => f.id).filter((id) => this.clientsOf.has(id)));
  }

  private async sendList(user: UserId): Promise<void> {
    const clients = this.clientsOf.get(user);
    if (!clients?.size) return;
    const relations = await this.friends.list(user);
    const entry = (account: Account, withStatus: boolean): FriendEntry => ({
      tag: account.tag,
      name: account.name,
      level: levelOf(account.xp).level,
      status: withStatus ? (this.statusOf.get(account.id) ?? 'offline') : 'offline',
    });
    const order = { online: 0, playing: 1, offline: 2 } as const;
    const info: FriendsInfo = {
      friends: relations.friends
        .map((a) => entry(a, true))
        .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name)),
      incoming: relations.incoming.map((a) => entry(a, false)),
      outgoing: relations.outgoing.map((a) => entry(a, false)),
    };
    for (const client of clients) client.send('friends', info);
  }

  private notice(client: Client, text: string): void {
    client.send('notice', { text } satisfies NoticeMessage);
  }

  private noticeUser(user: UserId, text: string): void {
    for (const client of this.clientsOf.get(user) ?? []) this.notice(client, text);
  }

  private userOf(client: Client): UserId | null {
    return (client.userData as { id?: UserId } | undefined)?.id ?? null;
  }

  private nameOf(client: Client): string {
    return (client.userData as { name?: string } | undefined)?.name ?? 'Un joueur';
  }

  private tagOf(client: Client): string {
    return (client.userData as { tag?: string } | undefined)?.tag ?? '';
  }
}
