import { describe, expect, it } from 'vitest';
import { MATCH, neutralInput } from '@crazy-strikerz/shared';
import {
  sanitizeDifficulty,
  sanitizeDuration,
  sanitizeInput,
  sanitizeName,
  sanitizeSection,
  sanitizeSeq,
  sanitizeTeam,
} from '../src/sanitize.ts';

describe('input sanitizing', () => {
  it('keeps a valid input as it is', () => {
    const input = { ...neutralInput(1.2), moveX: -1, moveZ: 0.5, aimPitch: 0.3, kick: true, tackle: true };
    expect(sanitizeInput(input)).toEqual(input);
  });

  it('turns garbage into a neutral input', () => {
    expect(sanitizeInput(null)).toEqual(neutralInput());
    expect(sanitizeInput('hack')).toEqual(neutralInput());
  });

  it('clamps out-of-range values and rejects non-numbers', () => {
    const input = sanitizeInput({ moveX: 50, moveZ: Number.NaN, aimPitch: 9, kick: 'yes', sprint: 1 });
    expect(input.moveX).toBe(1);
    expect(input.moveZ).toBe(0);
    expect(input.aimPitch).toBeCloseTo(Math.PI / 2);
    expect(input.kick).toBe(false);
    expect(input.sprint).toBe(false);
  });

  it('only accepts a single letter from A to Z as a clash key, and a believable reaction time', () => {
    expect(sanitizeInput({ clashKey: 'K', clashTime: 0.4 })).toMatchObject({ clashKey: 'K', clashTime: 0.4 });
    for (const key of ['k', 'AB', '1', ',', 42, null])
      expect(sanitizeInput({ clashKey: key }).clashKey).toBe('');
    expect(sanitizeInput({ clashTime: 99 }).clashTime).toBe(-1);
  });

  it('only accepts the durations offered in the menu', () => {
    expect(sanitizeDuration(60)).toBe(60);
    expect(sanitizeDuration(300)).toBe(300);
    expect(sanitizeDuration(99999)).toBe(MATCH.defaultDuration);
    expect(sanitizeDuration(undefined)).toBe(MATCH.defaultDuration);
  });
});

describe('input numbering', () => {
  it('keeps a whole sequence number and turns anything else into 0', () => {
    expect(sanitizeSeq({ seq: 42 })).toBe(42);
    expect(sanitizeSeq({ seq: -1 })).toBe(0);
    expect(sanitizeSeq({ seq: 1.5 })).toBe(0);
    expect(sanitizeSeq({ seq: '3' })).toBe(0);
    expect(sanitizeSeq(null)).toBe(0);
  });
});

describe('party messages', () => {
  it('cleans display names', () => {
    expect(sanitizeName('  Léa  ')).toBe('Léa');
    expect(sanitizeName('a'.repeat(40))).toHaveLength(16);
    expect(sanitizeName('\u0000\u001b')).toBe('Joueur');
    expect(sanitizeName(42)).toBe('Joueur');
  });

  it('only accepts real sections, teams and levels', () => {
    expect(sanitizeSection('spectators')).toBe('spectators');
    expect(sanitizeSection(1)).toBe(1);
    expect(sanitizeSection(2)).toBeNull();
    expect(sanitizeTeam('0')).toBeNull();
    expect(sanitizeDifficulty('hard')).toBe('hard');
    expect(sanitizeDifficulty('god')).toBe('normal');
  });
});
