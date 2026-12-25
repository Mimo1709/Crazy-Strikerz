import { describe, expect, it } from 'vitest';
import { BALL } from '../../src/constants.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { integrateBall, stepBall } from '../../src/physics/ball.ts';
import type { GameEvent } from '../../src/state.ts';
import { FIELD_1V1, forSeconds, makeBall } from '../helpers.ts';

describe('ball physics', () => {
  it('falls under gravity', () => {
    const ball = makeBall(vec3(0, 5, 0));
    forSeconds(0.3, (dt) => integrateBall(ball, dt, []));
    expect(ball.position.y).toBeLessThan(5);
    expect(ball.velocity.y).toBeLessThan(0);
  });

  it('bounces lower and lower, then rolls on the grass', () => {
    const ball = makeBall(vec3(0, 4, 0));
    const peaks: number[] = [];
    let previousVy = 0;
    forSeconds(6, (dt) => {
      integrateBall(ball, dt, []);
      if (previousVy > 0 && ball.velocity.y <= 0) peaks.push(ball.position.y);
      previousVy = ball.velocity.y;
    });
    expect(peaks.length).toBeGreaterThan(1);
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]!).toBeLessThan(peaks[i - 1]!);
    expect(ball.onGround).toBe(true);
    expect(ball.position.y).toBeCloseTo(BALL.radius);
  });

  it('never sinks into the grass', () => {
    const ball = makeBall(vec3(0, 3, 0), vec3(5, -20, 0));
    forSeconds(3, (dt) => {
      integrateBall(ball, dt, []);
      expect(ball.position.y).toBeGreaterThanOrEqual(BALL.radius);
    });
  });

  it('slows down and stops when rolling', () => {
    const ball = makeBall(vec3(0, BALL.radius, 0), vec3(10, 0, 0));
    ball.onGround = true;
    forSeconds(8, (dt) => integrateBall(ball, dt, []));
    expect(Math.hypot(ball.velocity.x, ball.velocity.z)).toBe(0);
  });

  it('emits a bounce event only for hard impacts', () => {
    const hard: GameEvent[] = [];
    const ball = makeBall(vec3(0, 5, 0));
    forSeconds(1.5, (dt) => integrateBall(ball, dt, hard));
    expect(hard.some((e) => e.type === 'bounce')).toBe(true);

    const soft: GameEvent[] = [];
    const resting = makeBall(vec3(0, BALL.radius, 0));
    resting.onGround = true;
    forSeconds(1, (dt) => stepBall(resting, FIELD_1V1, dt, soft));
    expect(soft).toEqual([]);
  });
});
