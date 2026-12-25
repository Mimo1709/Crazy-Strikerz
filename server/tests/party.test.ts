import { describe, expect, it } from 'vitest';
import { MAX_SPECTATORS, Party } from '../src/party.ts';

const party = (...names: string[]) => {
  const p = new Party(180);
  for (const name of names) p.join(name, name);
  return p;
};

describe('private party', () => {
  it('makes the first member the host and fills team 1, team 2, then the spectators', () => {
    const p = party('ana', 'ben', 'cleo', 'dan', 'eva', 'fil', 'gus');
    expect(p.hostId).toBe('ana');
    const sections = Object.fromEntries(p.members.map((m) => [m.id, m.section]));
    expect(sections).toEqual({ ana: 0, ben: 0, cleo: 0, dan: 1, eva: 1, fil: 1, gus: 'spectators' });
  });

  it('refuses newcomers once both teams and the spectators are full', () => {
    const p = party(...Array.from({ length: 6 + MAX_SPECTATORS }, (_, i) => `p${i}`));
    expect(p.join('late', 'late')).toBeNull();
  });

  it('lets members change section only where there is room', () => {
    const p = party('ana', 'ben');
    expect(p.move('ben', 1)).toBe(true);
    expect(p.move('ana', 'spectators')).toBe(true);
    expect(p.members.map((m) => m.section)).toEqual(['spectators', 1]);
    p.addBot('ana', 1, 'easy');
    p.addBot('ana', 1, 'easy');
    expect(p.move('ana', 1)).toBe(false);
  });

  it('only lets the host add and remove bots, never beyond 3 per team', () => {
    const p = party('ana', 'ben');
    expect(p.addBot('ben', 1, 'hard')).toBe(false);
    expect(p.addBot('ana', 1, 'hard')).toBe(true);
    expect(p.addBot('ana', 1, 'hard')).toBe(true);
    expect(p.addBot('ana', 1, 'hard')).toBe(true);
    expect(p.addBot('ana', 1, 'hard')).toBe(false);
    expect(p.removeBot('ben', p.bots[0]!.id)).toBe(false);
    expect(p.removeBot('ana', p.bots[0]!.id)).toBe(true);
    expect(p.bots).toHaveLength(2);
  });

  it('needs somebody in each team to start, and builds the roster from members and bots', () => {
    const p = party('ana', 'ben');
    expect(p.canStart).toBe(false);
    p.addBot('ana', 1, 'normal');
    expect(p.canStart).toBe(true);
    p.join('cleo', 'cleo');
    p.move('cleo', 'spectators');
    expect(p.roster()).toEqual([
      { id: 'ana', team: 0, ulti: 'fire-shot' },
      { id: 'ben', team: 0, ulti: 'fire-shot' },
      { id: 'bot-1', team: 1, bot: 'normal', ulti: 'fire-shot' },
    ]);
  });

  it('hands the party over to the next member when the host leaves', () => {
    const p = party('ana', 'ben');
    p.leave('ana');
    expect(p.hostId).toBe('ben');
    p.leave('ben');
    expect(p.hostId).toBeNull();
  });

  it('locks the teams during a match: newcomers watch', () => {
    const p = party('ana');
    p.phase = 'match';
    expect(p.join('ben', 'ben')).toBe('spectators');
    expect(p.move('ben', 1)).toBe(false);
    expect(p.addBot('ana', 1, 'easy')).toBe(false);
  });
});

describe('quick match (matchmaking)', () => {
  it('balances the teams, has no host and no spectators, and is full at 2 × the mode', () => {
    const p = new Party(180, '2v2');
    for (const id of ['ana', 'ben', 'cleo']) p.join(id, id);
    expect(p.members.map((m) => m.section)).toEqual([0, 1, 0]);
    expect(p.hostId).toBeNull();
    expect(p.full).toBe(false);
    expect(p.missing).toBe(1);
    p.join('dan', 'dan');
    expect(p.full).toBe(true);
    expect(p.join('eva', 'eva')).toBeNull();
  });

  it('lets anybody waiting fill the empty seats with bots, mixing their ultis', () => {
    const p = new Party(180, '3v3');
    p.join('ana', 'ana');
    expect(p.fillWithBots('mallory')).toBe(false);
    expect(p.fillWithBots('ana')).toBe(true);
    expect(p.full).toBe(true);
    expect(new Set(p.bots.map((b) => b.ulti)).size).toBe(4);
  });

  it('keeps the ulti each member brings from their profile', () => {
    const p = new Party(180);
    p.join('ana', 'ana', 'wall');
    expect(p.roster()).toEqual([{ id: 'ana', team: 0, ulti: 'wall' }]);
  });
});

describe('ulti chosen in the lobby', () => {
  it('lets every member change their own ulti while in the lobby', () => {
    const p = party('ana', 'ben');
    expect(p.setUlti('ben', 'freeze')).toBe(true);
    expect(p.member('ben')?.ulti).toBe('freeze');
    expect(p.roster().find((seat) => seat.id === 'ben')?.ulti).toBe('freeze');
  });

  it('refuses a change during a match or from somebody outside the party', () => {
    const p = party('ana', 'ben');
    expect(p.setUlti('zoe', 'wall')).toBe(false);
    p.phase = 'match';
    expect(p.setUlti('ana', 'wall')).toBe(false);
    expect(p.member('ana')?.ulti).toBe('fire-shot');
  });
});

describe('team colours', () => {
  it('are blue and red until the host picks others', () => {
    const p = party('ana', 'ben');
    expect(p.info('ABCDE').kits).toEqual(['blue', 'red']);
    expect(p.setKit('ben', 0, 'green')).toBe(false);
    expect(p.setKit('ana', 0, 'green')).toBe(true);
    expect(p.info('ABCDE').kits).toEqual(['green', 'red']);
  });

  it('never end up the same or too close: the other team changes', () => {
    const p = party('ana');
    p.setKit('ana', 1, 'blue');
    expect(p.kits).toEqual(['red', 'blue']);
  });
});

describe('a group of friends in matchmaking', () => {
  it('gets seats kept in the same team, that nobody else takes', () => {
    const p = new Party(180, '3v3');
    p.join('solo', 'Solo');
    const team = p.reserve('g1', 3, 0);
    expect(team).toBe(1);
    // Strangers go to the other team: the kept seats are not for them.
    p.join('x', 'X');
    p.join('y', 'Y');
    expect(p.join('z', 'Z')).toBeNull();
    for (const id of ['a', 'b', 'c']) expect(p.join(id, id, 'wall', 2, 'g1')).toBe(1);
    expect(p.full).toBe(true);
  });

  it('is refused when no team has room for the whole group', () => {
    const p = new Party(180, '2v2');
    p.join('a', 'A');
    p.join('b', 'B');
    expect(p.reserve('g1', 2, 0)).toBeNull();
    expect(p.reserve('g2', 1, 0)).not.toBeNull();
  });

  it('frees the kept seats when the group does not come', () => {
    const p = new Party(180, '2v2');
    expect(p.reserve('g1', 2, 0)).toBe(0);
    expect(p.reserve('g2', 2, 1)).toBe(1);
    expect(p.reserve('g3', 2, 2)).toBeNull();
    expect(p.reserve('g3', 2, 100)).not.toBeNull();
  });

  it('keeps the bots out while friends are on their way', () => {
    const p = new Party(180, '2v2');
    p.join('a', 'A');
    p.reserve('g1', 2, 0);
    expect(p.fillWithBots('a')).toBe(false);
  });

  it('shows the level of members signed in, none for guests', () => {
    const p = new Party(180);
    p.join('a', 'A', 'wall', 7);
    p.join('b', 'B');
    expect(p.info('ABCDE').members.map((m) => m.level)).toEqual([7, null]);
  });
});

describe('ranked quick match', () => {
  it('never fills the seats with bots', () => {
    const p = new Party(180, '1v1', true);
    p.join('ana', 'Ana', 'fire-shot', 2);
    expect(p.fillWithBots('ana')).toBe(false);
    expect(p.info('CODE').quick?.ranked).toBe(true);
  });
});

describe('Party: Fiesta and stadium', () => {
  const party = () => {
    const p = new Party();
    p.join('host', 'Léa');
    p.join('guest', 'Max');
    return p;
  };

  it('only the host turns the Fiesta mode on', () => {
    const p = party();
    expect(p.setFiesta('guest', true)).toBe(false);
    expect(p.setFiesta('host', true)).toBe(true);
    expect(p.info('ABCDE').fiesta).toBe(true);
  });

  it('everybody votes for the stadium, and a vote leaves with its member', () => {
    const p = party();
    expect(p.info('ABCDE').stadium).toBe('classic');
    p.vote('guest', 'beach');
    expect(p.info('ABCDE').stadium).toBe('beach');
    p.vote('host', 'snow');
    expect(p.info('ABCDE').stadium).toBe('snow');
    p.leave('host');
    expect(p.info('ABCDE').stadium).toBe('beach');
  });

  it('no vote once the match has started, nor from a stranger', () => {
    const p = party();
    expect(p.vote('stranger', 'beach')).toBe(false);
    p.phase = 'match';
    expect(p.vote('host', 'beach')).toBe(false);
  });
});
