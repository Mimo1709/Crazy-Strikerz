import { describe, expect, it } from 'vitest';
import { DT, MATCH, neutralInput } from '@crazy-strikerz/shared';
import { MatchHost, type RosterEntry } from '../src/match-host.ts';

const tickFor = (host: MatchHost, seconds: number) => {
  const events = [];
  for (let t = 0; t < seconds; t += DT) events.push(...host.tick(DT));
  return events;
};

const duel: RosterEntry[] = [
  { id: 'alice', team: 0 },
  { id: 'bob', team: 1 },
];

/** A match whose countdown is over. */
const ready = (roster: RosterEntry[] = duel) => {
  const host = new MatchHost(roster, 180);
  tickFor(host, MATCH.countdown + 0.1);
  return host;
};

const player = (host: MatchHost, id: string) => host.state.players.find((p) => p.id === id)!;

describe('match host', () => {
  it('seats every player of the roster in their team', () => {
    const host = new MatchHost(
      [...duel, { id: 'carol', team: 0 }, { id: 'bot-1', team: 1, bot: 'easy' }],
      180,
    );
    expect(host.state.players.map((p) => [p.id, p.team])).toEqual([
      ['alice', 0],
      ['bob', 1],
      ['carol', 0],
      ['bot-1', 1],
    ]);
  });

  it('applies each player their own inputs', () => {
    const host = ready();
    const start = player(host, 'alice').position.x;
    host.setInput('alice', { ...neutralInput(0), moveZ: 1 });
    tickFor(host, 0.5);
    expect(player(host, 'alice').position.x).toBeGreaterThan(start + 2);
    expect(player(host, 'bob').position.x).toBeCloseTo(6);
  });

  it('ignores inputs from someone who is not playing', () => {
    const host = ready();
    host.setInput('mallory', { ...neutralInput(), moveZ: 1 });
    tickFor(host, 0.5);
    expect(host.state.players.every((p) => Math.abs(p.position.x) === 6)).toBe(true);
  });

  it('plays the bots of the roster', () => {
    const host = ready([
      { id: 'alice', team: 0 },
      { id: 'bot-1', team: 1, bot: 'hard' },
    ]);
    tickFor(host, 1);
    expect(player(host, 'bot-1').position.x).toBeLessThan(5);
  });

  it('restarts a fresh match with the same players', () => {
    const host = new MatchHost(duel, 60);
    tickFor(host, 10);
    host.restart();
    expect(host.state.match.clock).toBe(60);
    expect(host.state.match.phase).toBe('countdown');
  });
});

describe('match host disconnections', () => {
  it('lets a bot play for a player who lost the connection, ignoring their old inputs', () => {
    const host = ready();
    host.setInput('alice', neutralInput(0));
    host.replaceWithBot('alice');
    host.setInput('alice', { ...neutralInput(0), moveZ: -1 });
    expect(host.replaced).toEqual(['alice']);
    const start = player(host, 'alice').position.x;
    tickFor(host, 1.5);
    // The stand-in runs toward the ball (x = 0), not backward.
    expect(player(host, 'alice').position.x).toBeGreaterThan(start + 1);
  });

  it('gives the seat back when the player returns', () => {
    const host = ready();
    host.replaceWithBot('alice');
    tickFor(host, 1);
    host.giveBack('alice');
    expect(host.replaced).toEqual([]);
    const before = { ...player(host, 'alice').position };
    host.setInput('alice', { ...neutralInput(Math.PI / 2), moveZ: 1 }, 7);
    tickFor(host, 0.5);
    expect(player(host, 'alice').position.z).toBeGreaterThan(before.z + 1.5);
    expect(host.acks.get('alice')).toBe(7);
  });

  it('never replaces a roster bot or an unknown player', () => {
    const host = ready([
      { id: 'alice', team: 0 },
      { id: 'bot-1', team: 1, bot: 'easy' },
    ]);
    host.replaceWithBot('bot-1');
    host.replaceWithBot('mallory');
    expect(host.replaced).toEqual([]);
  });
});

describe('match host inputs over a bad network', () => {
  it('applies inputs that arrive in a burst one per tick, in order, and acknowledges them', () => {
    const host = ready();
    host.setInput('alice', { ...neutralInput(0), moveZ: 1 }, 1);
    host.setInput('alice', { ...neutralInput(0), moveZ: 1 }, 2);
    host.setInput('alice', neutralInput(0), 3);
    host.tick(DT);
    expect(host.acks.get('alice')).toBe(1);
    host.tick(DT);
    expect(host.acks.get('alice')).toBe(2);
    host.tick(DT);
    expect(host.acks.get('alice')).toBe(3);
  });

  it('keeps the last input while none arrives', () => {
    const host = ready();
    host.setInput('alice', { ...neutralInput(0), moveZ: 1 }, 1);
    const start = player(host, 'alice').position.x;
    tickFor(host, 0.5);
    expect(player(host, 'alice').position.x).toBeGreaterThan(start + 2);
    expect(host.acks.get('alice')).toBe(1);
  });

  it('drops the oldest inputs of a huge burst, so the player does not stay late', () => {
    const host = ready();
    for (let seq = 1; seq <= 30; seq++) host.setInput('alice', neutralInput(0), seq);
    for (let i = 0; i < 4; i++) host.tick(DT);
    expect(host.acks.get('alice')).toBe(30);
  });
});
