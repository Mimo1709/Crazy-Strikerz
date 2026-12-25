import { describe, expect, it } from 'vitest';
import { CHANGELOG, compareVersions, unseenNotes, type PatchNote } from '../../src/changelog.ts';

const notes: PatchNote[] = [
  { version: '1.10', date: '2027-01-01', title: 'c', changes: ['c'] },
  { version: '1.2', date: '2026-12-20', title: 'b', changes: ['b'] },
  { version: '1.1', date: '2026-12-17', title: 'a', changes: ['a'] },
];

describe('patch notes', () => {
  it('compare versions number by number (1.10 is after 1.2)', () => {
    expect(compareVersions('1.10', '1.2')).toBeGreaterThan(0);
    expect(compareVersions('1.1', '1.1.0')).toBe(0);
  });

  it('show only what is newer than the last version seen, all of it the first time', () => {
    expect(unseenNotes('1.2', notes).map((n) => n.version)).toEqual(['1.10']);
    expect(unseenNotes('1.10', notes)).toEqual([]);
    expect(unseenNotes(null, notes)).toHaveLength(3);
  });

  it('list the versions of the game newest first, each with changes', () => {
    expect(CHANGELOG.length).toBeGreaterThan(0);
    for (let i = 1; i < CHANGELOG.length; i++)
      expect(compareVersions(CHANGELOG[i - 1]!.version, CHANGELOG[i]!.version)).toBeGreaterThan(0);
    for (const note of CHANGELOG) expect(note.changes.length).toBeGreaterThan(0);
  });
});
