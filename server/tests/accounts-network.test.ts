import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type Room } from '@colyseus/sdk';
import type { Server } from '@colyseus/core';
import type { AuthAnswer, ChatMessage, GroupInfo, LobbyInfo, SnapshotMessage } from '@crazy-strikerz/shared';
import { Accounts } from '../src/accounts/accounts.ts';
import { MemoryAccountStore } from '../src/accounts/memory-store.ts';
import { startServer } from '../src/app.ts';

const PORT = 25671;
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

const post = (path: string, body: unknown, token?: string) =>
  fetch(`${URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

describe('accounts, chat and groups over the network', () => {
  let server: Server;
  beforeAll(async () => {
    server = await startServer({ port: PORT, accounts: new Accounts(new MemoryAccountStore()) });
  });
  afterAll(async () => {
    await server.gracefullyShutdown(false);
  });

  it('signs up, reads the profile, refuses a wrong password, signs out', async () => {
    const signup = await post('/api/register', { name: 'Zidane', password: 'roulette' });
    expect(signup.status).toBe(200);
    const { token, profile } = (await signup.json()) as AuthAnswer;
    expect(profile.name).toBe('Zidane');

    const me = await fetch(`${URL}/api/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect(await me.json()).toMatchObject({ name: 'Zidane', xp: 0 });

    const wrong = await post('/api/login', { name: 'zidane', password: 'mauvais!' });
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as { error: string }).error).toMatch(/incorrect/);

    await post('/api/logout', {}, token);
    const after = await fetch(`${URL}/api/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect(after.status).toBe(401);
  });

  it('plays under the account name and level, whatever pseudo is typed', async () => {
    const { token } = (await (
      await post('/api/register', { name: 'Marta', password: 'dribble10' })
    ).json()) as AuthAnswer;
    const room = await new Client(URL).create('party', { name: 'Imposteur', token });
    const lobby = await nextMessage<LobbyInfo>(room, 'lobby');
    expect(lobby.members[0]).toMatchObject({ name: 'Marta', level: 1 });
    const guest = await new Client(URL).joinById(lobby.code, { name: 'Invité' });
    const both = await nextMessage<LobbyInfo>(room, 'lobby', (l) => l.members.length === 2);
    expect(both.members[1]).toMatchObject({ name: 'Invité', level: null });

    // The chat: a quick message and a typed one reach everybody, cleaned up.
    const heard = nextMessage<ChatMessage>(guest, 'chat', (m) => !m.quick);
    room.send('chat', { quick: 1 });
    room.send('chat', { text: '  on   y va ' });
    expect(await heard).toEqual({ from: 'Marta', section: 0, text: 'on y va', quick: false });
    await Promise.all([room.leave(), guest.leave()]);
  });

  it('puts a whole group in the same team of a quick match', async () => {
    const leader = await new Client(URL).create('group', { name: 'Ana', ulti: 'wall' });
    const created = await nextMessage<GroupInfo>(leader, 'group');
    const friend = await new Client(URL).joinById(created.code, { name: 'Ben', ulti: 'freeze' });
    await nextMessage<GroupInfo>(leader, 'group', (g) => g.members.length === 2);
    expect(created.mode).toBe('2v2');

    // Not everybody is ready yet: the leader is told who is missing.
    const notice = nextMessage<{ text: string }>(leader, 'notice');
    leader.send('search');
    expect((await notice).text).toMatch(/Ben/);

    // A stranger is already waiting for a 2v2.
    const stranger = await new Client(URL).joinOrCreate('quick', { mode: '2v2', name: 'Inconnu' });
    friend.send('ready', { ready: true });
    await nextMessage<GroupInfo>(leader, 'group', (g) => g.members[1]!.ready);
    const seats = [nextMessage<unknown>(leader, 'match'), nextMessage<unknown>(friend, 'match')];
    leader.send('search');
    const [seatA, seatB] = await Promise.all(seats);
    const ana = await new Client(URL).consumeSeatReservation(seatA as never);
    const ben = await new Client(URL).consumeSeatReservation(seatB as never);
    expect(ana.roomId).toBe(stranger.roomId);
    expect(ben.roomId).toBe(stranger.roomId);

    ana.send('sync');
    const lobby = await nextMessage<LobbyInfo>(ana, 'lobby', (l) => l.members.length === 3);
    const team = (name: string) => lobby.members.find((m) => m.name === name)!.section;
    expect(team('Ana')).toBe(team('Ben'));
    expect(team('Inconnu')).not.toBe(team('Ana'));
    await Promise.all([leader.leave(), friend.leave(), stranger.leave(), ana.leave(), ben.leave()]);
  }, 20000);

  it('plays a whole group against bots, and opens a private party hosted by the leader', async () => {
    const leader = await new Client(URL).create('group', { name: 'Lea' });
    const created = await nextMessage<GroupInfo>(leader, 'group');
    const friend = await new Client(URL).joinById(created.code, { name: 'Max' });
    friend.send('ready', { ready: true });
    await nextMessage<GroupInfo>(leader, 'group', (g) => g.members.length === 2 && g.members[1]!.ready);

    // Against bots, in 2v2: the two friends in team 1, bots everywhere else, and the match starts.
    let seats = [nextMessage<unknown>(leader, 'match'), nextMessage<unknown>(friend, 'match')];
    leader.send('search', { kind: 'bots', difficulty: 'easy', duration: 60 });
    let [a, b] = await Promise.all(seats);
    const lea = await new Client(URL).consumeSeatReservation(a as never);
    const max = await new Client(URL).consumeSeatReservation(b as never);
    const snapshot = await nextMessage<SnapshotMessage>(lea, 'snapshot');
    expect(snapshot.players.map((p) => p.team)).toEqual([0, 0, 1, 1]);
    expect(
      snapshot.players
        .filter((p) => p.team === 0)
        .map((p) => p.id)
        .sort(),
    ).toEqual([lea.sessionId, max.sessionId].sort());
    await Promise.all([lea.leave(), max.leave()]);

    // A private party: the leader hosts it, the friend is in it too.
    friend.send('ready', { ready: true });
    await nextMessage<GroupInfo>(leader, 'group', (g) => g.members[1]!.ready);
    seats = [nextMessage<unknown>(leader, 'match'), nextMessage<unknown>(friend, 'match')];
    leader.send('search', { kind: 'party', duration: 180 });
    [a, b] = await Promise.all(seats);
    // The friend arrives first: the leader is still the host.
    const max2 = await new Client(URL).consumeSeatReservation(b as never);
    const lea2 = await new Client(URL).consumeSeatReservation(a as never);
    lea2.send('sync');
    const lobby = await nextMessage<LobbyInfo>(lea2, 'lobby', (l) => l.members.length === 2);
    expect(lobby.hostId).toBe(lea2.sessionId);
    await Promise.all([leader.leave(), friend.leave(), lea2.leave(), max2.leave()]);
  }, 20000);
});
