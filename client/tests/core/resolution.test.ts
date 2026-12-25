import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from '../../src/core/resolution.ts';

/** Plays `seconds` on a computer that needs `cost` ms at full resolution, behind a 60 Hz screen. */
const play = (governor: ResolutionGovernor, cost: number, seconds: number) => {
  let changes = 0;
  for (let t = 0; t < seconds * 1000;) {
    const ms = Math.max(16.7, cost * governor.scale ** 2);
    if (governor.update(ms)) changes += 1;
    t += ms;
  }
  return changes;
};

describe('automatic resolution', () => {
  it('stays at full resolution on a fast computer', () => {
    const governor = new ResolutionGovernor();
    expect(play(governor, 8, 30)).toBe(0);
    expect(governor.scale).toBe(1);
  });

  it('goes down until the game is smooth, without getting blurry', () => {
    const governor = new ResolutionGovernor();
    play(governor, 28, 6);
    expect(28 * governor.scale ** 2).toBeLessThan(19.5);
    const hopeless = new ResolutionGovernor();
    play(hopeless, 200, 20);
    expect(hopeless.scale).toBe(0.75);
  });

  it('does not go up and down all the time', () => {
    const governor = new ResolutionGovernor();
    play(governor, 28, 10);
    expect(play(governor, 28, 120)).toBeLessThan(10);
  });

  it('comes back up when the scene gets lighter', () => {
    const governor = new ResolutionGovernor();
    play(governor, 30, 6);
    expect(governor.scale).toBeLessThan(0.9);
    play(governor, 8, 60);
    expect(governor.scale).toBe(1);
  });

  it('ignores a single long image', () => {
    const governor = new ResolutionGovernor();
    for (let i = 0; i < 200; i++) governor.update(i % 40 === 0 ? 400 : 16.7);
    expect(governor.scale).toBe(1);
  });
});
