import { describe, expect, it } from 'vitest';
import { Juice, TRAUMA_DECAY } from '../../src/core/juice.ts';

const run = (juice: Juice, seconds: number, step = 1 / 60) => {
  for (let t = 0; t < seconds; t += step) juice.update(step);
};

describe('game feel', () => {
  it('adds trauma from hits up to 1, and lets it fall back to 0 in 1 / decay seconds', () => {
    const juice = new Juice();
    juice.feedback('large');
    juice.feedback('large');
    expect(juice.trauma).toBe(1);
    run(juice, 1 / TRAUMA_DECAY + 0.05);
    expect(juice.trauma).toBe(0);
  });

  it('shakes with trauma², and puts the camera back exactly at rest', () => {
    const juice = new Juice();
    juice.feedback('small');
    juice.update(1 / 60);
    const small = Math.hypot(juice.offset.x, juice.offset.y);
    run(juice, 2);
    expect(juice.offset).toEqual({ x: 0, y: 0, roll: 0 });
    juice.feedback('large');
    juice.update(1 / 60);
    // A small hit barely moves the camera, a big one punches.
    expect(Math.hypot(juice.offset.x, juice.offset.y)).toBeGreaterThan(small * 5);
  });

  it('keeps time slowed until the longest of two overlapping hit-stops is over', () => {
    const juice = new Juice();
    juice.feedback('large'); // 0.1 s
    juice.update(0.03);
    juice.feedback('medium'); // 0.05 s, ends before the first one
    run(juice, 0.06);
    expect(juice.timeScale).toBeLessThan(1);
    run(juice, 0.05);
    expect(juice.timeScale).toBe(1);
  });

  it('turns the shake off with the accessibility setting, and does not stack hit-stops on every frame', () => {
    const juice = new Juice();
    juice.shakeStrength = 0;
    juice.feedback('large');
    juice.update(1 / 60);
    expect(juice.offset).toEqual({ x: 0, y: 0, roll: 0 });
    // Hits landing during a stop do not make it longer.
    for (let i = 0; i < 20; i++) {
      juice.feedback('medium');
      juice.update(0.01);
    }
    run(juice, 0.13);
    expect(juice.timeScale).toBe(1);
  });
});
