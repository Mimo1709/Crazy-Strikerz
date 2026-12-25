import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type Room } from '@colyseus/sdk';
import type { Server } from '@colyseus/core';
import {
  neutralInput,
  type LobbyInfo,
  type NoticeMessage,
  type SnapshotMessage,
} from '@crazy-strikerz/shared';
import { startServer } from '../src/app.ts';

const PORT = 25670;
const URL = `http://localhost:${PORT}`;

/** Resolves with the first message of a type that matches a condition. */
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

describe('private party over the network', () => {
  let server: Server;
  beforeAll(async () => {
    server = await startServer({ port: PORT, lan: true });
  });
  afterAll(async () => {
    await server.gracefullyShutdown(false);
  });

  it('tells the game it is a LAN host', async () => {
    const response = await fetch(`${URL}/server-info`);
    expect(await response.json()).toMatchObject({ lan: true });
  });

  it('runs a 2v2 with a bot, created by one player and joined by code by the others', async () => {
    const ana = await new Client(URL).create('party', { name: 'Ana', duration: 60 });
    const lobby = await nextMessage<LobbyInfo>(ana, 'lobby');
    expect(lobby.code).toMatch(/^[A-Z]{5}$/);
    expect(lobby.hostId).toBe(ana.sessionId);

    const ben = await new Client(URL).joinById(lobby.code, { name: 'Ben' });
    const cleo = await new Client(URL).joinById(lobby.code, { name: 'Cléo' });
    await nextMessage<LobbyInfo>(ana, 'lobby', (l) => l.members.length === 3);
    // Ana and Ben are team 1 (they arrived first); Cléo moves to team 2 and gets a bot teammate.
    cleo.send('section', { section: 1 });
    ana.send('add-bot', { team: 1, difficulty: 'easy' });
    // Only the host may add bots.
    ben.send('add-bot', { team: 1, difficulty: 'hard' });
    const ready = await nextMessage<LobbyInfo>(
      ana,
      'lobby',
      (l) => l.bots.length === 1 && l.members.some((m) => m.name === 'Cléo' && m.section === 1),
    );
    expect(ready.bots).toEqual([{ id: 'bot-1', team: 1, difficulty: 'easy', ulti: 'fire-shot' }]);

    const firstSnapshot = nextMessage<SnapshotMessage>(cleo, 'snapshot');
    ana.send('start');
    const snapshot = await firstSnapshot;
    expect(snapshot.players.map((p) => [p.id, p.team])).toEqual([
      [ana.sessionId, 0],
      [ben.sessionId, 0],
      [cleo.sessionId, 1],
      ['bot-1', 1],
    ]);
    expect(snapshot.match.duration).toBe(60);

    // After the countdown, Ben runs forward: the server moves him and acknowledges his inputs.
    const playing = await nextMessage<SnapshotMessage>(ben, 'snapshot', (s) => s.match.phase === 'playing');
    const startX = playing.players.find((p) => p.id === ben.sessionId)!.position.x;
    for (let seq = 1; seq <= 40; seq++) ben.send('input', { ...neutralInput(0), moveZ: 1, seq });
    const later = await nextMessage<SnapshotMessage>(
      ana,
      'snapshot',
      (s) => s.players.find((p) => p.id === ben.sessionId)!.position.x > startX + 2,
    );
    expect(later.acks[ben.sessionId]).toBeGreaterThan(0);

    await Promise.all([ana.leave(), ben.leave(), cleo.leave()]);
  }, 20000);

  it('puts a bot in the place of a player who drops, and gives the seat back when they return', async () => {
    const ana = await new Client(URL).create('party', { name: 'Ana' });
    const { code } = await nextMessage<LobbyInfo>(ana, 'lobby');
    const ben = await new Client(URL).joinById(code, { name: 'Ben' });
    ben.send('section', { section: 1 });
    await nextMessage<LobbyInfo>(ana, 'lobby', (l) => l.members.some((m) => m.section === 1));
    ana.send('start');
    await nextMessage<SnapshotMessage>(ana, 'snapshot');

    // Ben's wifi dies (not a "quit"): everybody is told, and a bot plays for him.
    const dropped = nextMessage<NoticeMessage>(ana, 'notice', (n) => n.text.includes('Ben'));
    const replaced = nextMessage<LobbyInfo>(ana, 'lobby', (l) => l.replaced.includes(ben.sessionId));
    ben.reconnection.enabled = false;
    const token = ben.reconnectionToken;
    void ben.leave(false);
    expect((await dropped).text).toBe("Ben s'est déconnecté : un bot le remplace.");
    await replaced;

    // Ben comes back with his reconnection token: same seat, no more bot.
    const back = nextMessage<LobbyInfo>(ana, 'lobby', (l) => l.replaced.length === 0);
    const returned = nextMessage<NoticeMessage>(ana, 'notice', (n) => n.text.includes('retour'));
    const ben2 = await new Client(URL).reconnect(token);
    expect(ben2.sessionId).toBe(ben.sessionId);
    await back;
    expect((await returned).text).toBe('Ben est de retour !');

    // A real quit: everybody is told, and the bot keeps the seat for the rest of the match.
    const quit = nextMessage<NoticeMessage>(ana, 'notice', (n) => n.text.includes('quitté'));
    await ben2.leave();
    expect((await quit).text).toBe('Ben a quitté la partie.');
    await ana.leave();
  }, 20000);

  it('matchmaking puts players asking for the same mode together, and starts once the teams are full', async () => {
    const ana = await new Client(URL).joinOrCreate('quick', { mode: '1v1', name: 'Ana', ulti: 'wall' });
    const waiting = await nextMessage<LobbyInfo>(ana, 'lobby');
    expect(waiting.quick).toMatchObject({ mode: '1v1', needed: 2 });
    expect(waiting.phase).toBe('lobby');

    // Somebody looking for a 3v3 does not land in Ana's 1v1.
    const other = await new Client(URL).joinOrCreate('quick', { mode: '3v3', name: 'Zoé' });
    expect(other.roomId).not.toBe(ana.roomId);

    const firstSnapshot = nextMessage<SnapshotMessage>(ana, 'snapshot');
    const ben = await new Client(URL).joinOrCreate('quick', { mode: '1v1', name: 'Ben' });
    expect(ben.roomId).toBe(ana.roomId);
    const snapshot = await firstSnapshot;
    expect(snapshot.players.map((p) => p.team).sort()).toEqual([0, 1]);

    // The next 1v1 seeker gets a new room: this match is locked, and the estimate is now known.
    const cleo = await new Client(URL).joinOrCreate('quick', { mode: '1v1', name: 'Cléo' });
    expect(cleo.roomId).not.toBe(ana.roomId);
    const cleoLobby = await nextMessage<LobbyInfo>(cleo, 'lobby');
    expect(cleoLobby.quick?.estimate).not.toBeNull();

    // Alone in a 3v3 queue, Zoé completes it with bots and plays right away, with the ulti she chose.
    const zoeSnapshot = nextMessage<SnapshotMessage>(other, 'snapshot');
    other.send('fill-bots');
    const zoeGame = await zoeSnapshot;
    expect(zoeGame.players).toHaveLength(6);
    expect(zoeGame.ultis).toBe(true);
    expect(zoeGame.players.find((p) => p.id === other.sessionId)?.ulti).toBe('fire-shot');

    await Promise.all([ana.leave(), ben.leave(), cleo.leave(), other.leave()]);
  }, 20000);
});
