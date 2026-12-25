import { describe, expect, it } from 'vitest';
import { Group, MAX_GROUP } from '../src/group.ts';

const groupOf = (...names: string[]) => {
  const group = new Group();
  names.forEach((name) => group.join(name.toLowerCase(), name, 'fire-shot', null, null));
  return group;
};

describe('group lobby', () => {
  it('makes the first member the leader, and the next one when the leader leaves', () => {
    const group = groupOf('Ana', 'Ben');
    expect(group.leaderId).toBe('ana');
    group.leave('ana');
    expect(group.leaderId).toBe('ben');
  });

  it('is at most a full team of 3v3', () => {
    const group = groupOf('Ana', 'Ben', 'Cléo');
    expect(group.members).toHaveLength(MAX_GROUP);
    expect(group.join('dan', 'Dan', 'wall', null, null)).toBe(false);
  });

  it('moves up to a mode where the whole group fits', () => {
    const group = groupOf('Ana');
    expect(group.setMode('ana', '1v1')).toBe(true);
    group.join('ben', 'Ben', 'wall', null, null);
    expect(group.mode).toBe('2v2');
    expect(group.setMode('ana', '1v1')).toBe(false);
  });

  it('lets only the leader pick the mode', () => {
    const group = groupOf('Ana', 'Ben');
    expect(group.setMode('ben', '3v3')).toBe(false);
    expect(group.setMode('ana', '3v3')).toBe(true);
  });

  it('waits for every member to be ready before the leader can search', () => {
    const group = groupOf('Ana', 'Ben');
    expect(group.blocker('ben')).toMatch(/chef/);
    expect(group.blocker('ana')).toMatch(/Ben pas encore prêt/);
    group.setReady('ben', true);
    expect(group.blocker('ana')).toBeNull();
  });

  it('asks everybody again after a search, and hides the tokens', () => {
    const group = new Group();
    group.join('ana', 'Ana', 'wall', 4, 'secret-token');
    group.join('ben', 'Ben', 'freeze', null, null);
    group.setReady('ben', true);
    group.status = 'searching';
    expect(group.setReady('ben', false)).toBe(false);
    group.reset();
    expect(group.members.every((m) => !m.ready)).toBe(true);
    const info = group.info('ABCDE');
    expect(info.members[0]).toEqual({
      id: 'ana',
      name: 'Ana',
      tag: null,
      level: 4,
      rating: null,
      ready: false,
    });
    expect(JSON.stringify(info)).not.toContain('secret-token');
  });
});

describe('ranked with a group', () => {
  it('asks every member to be signed in', () => {
    const group = new Group();
    group.join('ana', 'Ana', 'fire-shot', 3, 'jeton-ana');
    group.join('ben', 'Ben', 'wall', null, null);
    group.setReady('ben', true);
    expect(group.blocker('ana', true)).toContain('Ben');
    expect(group.blocker('ana', false)).toBeNull();
  });
});
