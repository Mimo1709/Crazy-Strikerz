import { describe, expect, it } from 'vitest';
import { normalizeTag, playerTag, TAG_LENGTH } from '../../src/net/player-tag.ts';

describe('player IDs', () => {
  it('are 6 unambiguous characters', () => {
    const tag = playerTag();
    expect(tag).toHaveLength(TAG_LENGTH);
    expect(tag).not.toMatch(/[IO01]/);
    expect(normalizeTag(tag)).toBe(tag);
  });

  it('are understood however they are typed', () => {
    expect(normalizeTag('#k7q2-px')).toBe('K7Q2PX');
    expect(normalizeTag(' k7q2px ')).toBe('K7Q2PX');
  });

  it('refuse what cannot be an ID', () => {
    expect(normalizeTag('K7Q2P')).toBeNull();
    expect(normalizeTag('K7Q2P0')).toBeNull();
    expect(normalizeTag(42)).toBeNull();
  });
});
