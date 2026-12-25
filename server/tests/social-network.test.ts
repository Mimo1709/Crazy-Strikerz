import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type Room } from '@colyseus/sdk';
import type { Server } from '@colyseus/core';
import type { AuthAnswer, FriendInvite, FriendsInfo } from '@crazy-strikerz/shared';
import { Accounts } from '../src/accounts/accounts.ts';
import { MemoryAccountStore } from '../src/accounts/memory-store.ts';
import { startServer } from '../src/app.ts';

const PORT = 25672;
const URL = `http://localhost:${PORT}`;

const nextMessage = <T>(room: Room, type: string, matches: (message: T) => boolean = () => true) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`pas de message "${type}"`)), 8000);
    const stop = room.onMessage(type, (message: T) => {
      if (!matches(message)) return;
      clearTimeout(timer);
      stop();
      resolve(message);
    });
  });

describe('friends over the network', () => {
  let server: Server;
  const accounts = new Accounts(new MemoryAccountStore());
  beforeAll(async () => {
    server = await startServer({ port: PORT, accounts });
  });
  afterAll(async () => {
    await server.gracefullyShutdown(false);
  });

  it('refuses guests', async () => {
    await expect(new Client(URL).joinOrCreate('social', {})).rejects.toBeTruthy();
  });

  it('adds a friend by ID, sees them online, and invites them into a group', async () => {
    const ana: AuthAnswer = await accounts.register('Ana', 'secret42');
    const ben: AuthAnswer = await accounts.register('Ben', 'secret42');
    const a = await new Client(URL).joinOrCreate('social', { token: ana.token });
    const b = await new Client(URL).joinOrCreate('social', { token: ben.token });
    expect(a.roomId).toBe(b.roomId);

    const request = nextMessage<FriendsInfo>(b, 'friends', (f) => f.incoming.length === 1);
    a.send('add', { tag: ben.profile.tag });
    expect((await request).incoming[0]).toMatchObject({ name: 'Ana', tag: ana.profile.tag });

    const friends = nextMessage<FriendsInfo>(a, 'friends', (f) => f.friends.length === 1);
    b.send('respond', { tag: ana.profile.tag, accept: true });
    expect((await friends).friends[0]).toMatchObject({ name: 'Ben', status: 'online' });

    const invite = nextMessage<FriendInvite>(b, 'invite');
    a.send('invite', { tag: ben.profile.tag, group: 'ABCDE' });
    expect(await invite).toEqual({ from: 'Ana', tag: ana.profile.tag, group: 'ABCDE' });

    // Ben leaves: Ana sees him offline.
    const offline = nextMessage<FriendsInfo>(a, 'friends', (f) => f.friends[0]?.status === 'offline');
    await b.leave();
    await offline;
    await a.leave();
  });
});
