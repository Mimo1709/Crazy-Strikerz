import { describe, expect, it } from 'vitest';
import { electedStadium, toStadiumId } from '../src/index.ts';

describe('stadium vote', () => {
  it('is classic without any vote', () => expect(electedStadium({}, 'h')).toBe('classic'));
  it('goes to the most votes', () =>
    expect(electedStadium({ h: 'snow', a: 'beach', b: 'beach' }, 'h')).toBe('beach'));
  it('is decided by the host on a tie', () => {
    expect(electedStadium({ h: 'snow', a: 'beach' }, 'h')).toBe('snow');
    expect(electedStadium({ h: 'rooftop', a: 'snow', b: 'snow', c: 'beach', d: 'beach' }, 'h')).toBe('beach');
  });
  it('only accepts known stadiums', () => {
    expect(toStadiumId('beach')).toBe('beach');
    expect(toStadiumId('moon')).toBeNull();
  });
});
