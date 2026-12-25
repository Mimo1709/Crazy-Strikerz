import { describe, expect, it } from 'vitest';
import {
  contrastingKit,
  DEFAULT_KITS,
  kit,
  KIT_IDS,
  KITS,
  kitsClash,
  matchKits,
  toKitId,
} from '../../src/teams/kits.ts';

describe('team kits', () => {
  it('are blue against red by default', () => {
    expect(DEFAULT_KITS).toEqual(['blue', 'red']);
    expect(kitsClash(...DEFAULT_KITS)).toBe(false);
  });

  it('each have a name, a colour and a trim that is not the shirt colour', () => {
    for (const k of KITS) {
      expect(k.name).not.toBe('');
      expect(k.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(k.trim).not.toBe(k.color);
    }
    expect(new Set(KIT_IDS).size).toBe(KITS.length);
  });

  it('never let a team play against its own colour or a too close one', () => {
    expect(kitsClash('green', 'green')).toBe(true);
    expect(kitsClash('red', 'orange')).toBe(true);
    expect(kitsClash('orange', 'red')).toBe(true);
    expect(kitsClash('green', 'red')).toBe(false);
  });

  it('always find a contrasting kit, the usual one first', () => {
    expect(contrastingKit('blue')).toBe('red');
    expect(contrastingKit('red')).toBe('blue');
    for (const id of KIT_IDS) expect(kitsClash(id, contrastingKit(id))).toBe(false);
  });

  it('keep the colour a team just picked, and change the other team if needed', () => {
    expect(matchKits(['green', 'red'])).toEqual(['green', 'red']);
    expect(matchKits(['red', 'red'], 0)).toEqual(['red', 'blue']);
    expect(matchKits(['blue', 'teal'], 1)).toEqual(['red', 'teal']);
  });

  it('only accept known kits from outside', () => {
    expect(toKitId('pink')).toBe('pink');
    expect(toKitId('gold')).toBeNull();
    expect(toKitId(3)).toBeNull();
    expect(kit('pink').name).toBe('Roses');
  });
});
