import { Room, type Client } from '@colyseus/core';
import {
  toStadiumId,
  ChatLimiter,
  cleanChat,
  levelOf,
  partyCode,
  quickChat,
  type ChatMessage,
  type NoticeMessage,
} from '@crazy-strikerz/shared';
import { Group, MAX_GROUP } from '../group.ts';
import {
  field,
  sanitizeDifficulty,
  sanitizeDuration,
  sanitizeMode,
  sanitizeName,
  sanitizeUlti,
} from '../sanitize.ts';
import { services } from '../services.ts';
import { openGroupParty, placeGroup } from './party-room.ts';

/**
 * A group lobby, like in Fortnite or Valorant: friends gather with an invitation code, chat, say they are ready,
 * and the leader starts the matchmaking for everybody. The server then keeps seats in the same team of a quick
 * match and hands each member their seat. The group stays together after the match.
 */
export class GroupRoom extends Room {
  override maxClients = MAX_GROUP;
  private readonly group = new Group();
  private readonly chat = new ChatLimiter();
  private searches = 0;

  override onCreate(): void {
    this.roomId = partyCode();
    this.onMessage('ready', (client: Client, message: unknown) => {
      if (this.group.setReady(client.sessionId, field(message, 'ready') === true)) this.sendGroup();
    });
    this.onMessage('ulti', (client: Client, message: unknown) => {
      if (this.group.setUlti(client.sessionId, sanitizeUlti(field(message, 'ulti')))) this.sendGroup();
    });
    this.onMessage('mode', (client: Client, message: unknown) => {
      const kind = ['quick', 'ranked', 'party', 'bots'].find((k) => k === field(message, 'kind')) as
        'quick' | 'ranked' | 'party' | 'bots' | undefined;
      if (this.group.setMode(client.sessionId, sanitizeMode(field(message, 'mode')), kind)) this.sendGroup();
    });
    this.onMessage('sync', (client: Client) => client.send('group', this.group.info(this.roomId)));
    this.onMessage('chat', (client: Client, message: unknown) => {
      const member = this.group.member(client.sessionId);
      const quick = quickChat(field(message, 'quick'));
      const text = quick ?? cleanChat(field(message, 'text'));
      if (!member || !text || !this.chat.allow(client.sessionId, Date.now() / 1000)) return;
      const line: ChatMessage = { from: member.name, section: null, text, quick: quick !== null };
      this.broadcast('chat', line);
    });
    this.onMessage('search', (client: Client, message: unknown) => void this.search(client, message));
  }

  override async onJoin(client: Client, options: unknown): Promise<void> {
    const token = field(options, 'token');
    const account = await services.accounts.accountOf(token).catch(() => null);
    const joined = this.group.join(
      client.sessionId,
      account?.name ?? sanitizeName(field(options, 'name')),
      sanitizeUlti(field(options, 'ulti')),
      account ? levelOf(account.xp).level : null,
      account && typeof token === 'string' ? token : null,
      account?.tag ?? null,
      account?.rating ?? null,
    );
    if (!joined) throw new Error('Le groupe est complet.');
    this.sendGroup();
  }

  override onLeave(client: Client): void {
    const member = this.group.member(client.sessionId);
    this.group.leave(client.sessionId);
    this.chat.forget(client.sessionId);
    if (member) this.notice(`${member.name} a quitté le groupe.`);
    this.sendGroup();
  }

  /**
   * The leader starts: every member gets a seat in the same team of a quick match (kind "quick"), in a private
   * party hosted by the leader ("party"), or in a match of the group against bots ("bots").
   */
  private async search(client: Client, message: unknown): Promise<void> {
    const kind = field(message, 'kind');
    const blocker = this.group.blocker(client.sessionId, kind === 'ranked');
    if (blocker) {
      client.send('notice', { text: blocker } satisfies NoticeMessage);
      return;
    }
    this.group.status = 'searching';
    this.sendGroup();
    // The leader first: in a private party, the first seat is the host's.
    const members = [...this.group.members].sort((a, b) =>
      a.id === this.group.leaderId ? -1 : b.id === this.group.leaderId ? 1 : 0,
    );
    const seats = members.map((m) => ({ name: m.name, ulti: m.ulti, token: m.token }));
    try {
      const reservations =
        kind === 'party' || kind === 'bots'
          ? await openGroupParty(seats, {
              duration: sanitizeDuration(field(message, 'duration')),
              ...(kind === 'bots'
                ? {
                    botMatch: {
                      mode: this.group.mode,
                      difficulty: sanitizeDifficulty(field(message, 'difficulty')),
                      fiesta: field(message, 'fiesta') === true,
                      stadium: toStadiumId(field(message, 'stadium')) ?? 'classic',
                    },
                  }
                : {}),
            })
          : await placeGroup(this.group.mode, `${this.roomId}-${++this.searches}`, seats, kind === 'ranked');
      members.forEach((member, i) =>
        this.clients.find((c) => c.sessionId === member.id)?.send('match', reservations[i]),
      );
    } catch (error) {
      console.error('Groupe :', (error as Error).message);
      this.notice('Impossible de trouver une partie pour le groupe, réessayez.');
    }
    this.group.reset();
    this.sendGroup();
  }

  private notice(text: string): void {
    this.broadcast('notice', { text } satisfies NoticeMessage);
  }

  private sendGroup(): void {
    this.broadcast('group', this.group.info(this.roomId));
  }
}
