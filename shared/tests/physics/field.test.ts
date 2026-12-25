import { describe, expect, it } from 'vitest';
import { BALL, GOAL } from '../../src/constants.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { stepBall } from '../../src/physics/ball.ts';
import { isInGoalMouth } from '../../src/physics/field.ts';
import type { GameEvent } from '../../src/state.ts';
import { FIELD_1V1, HALF_LENGTH, HALF_WIDTH, forSeconds, makeBall } from '../helpers.ts';

describe('arena walls', () => {
  it('bounces the ball back from a side wall, a bit slower', () => {
    const ball = makeBall(vec3(0, 1, HALF_WIDTH - 1), vec3(0, 0, 15));
    forSeconds(0.3, (dt) => stepBall(ball, FIELD_1V1, dt, []));
    expect(ball.velocity.z).toBeLessThan(0);
    expect(Math.abs(ball.velocity.z)).toBeLessThan(15);
    expect(ball.position.z).toBeLessThanOrEqual(HALF_WIDTH - BALL.radius);
  });

  it('bounces the ball off the end wall beside the goal', () => {
    const ball = makeBall(vec3(HALF_LENGTH - 1, 1, GOAL.width), vec3(15, 0, 0));
    forSeconds(0.3, (dt) => stepBall(ball, FIELD_1V1, dt, []));
    expect(ball.velocity.x).toBeLessThan(0);
    expect(ball.position.x).toBeLessThanOrEqual(HALF_LENGTH - BALL.radius);
  });

  it('bounces the ball off the wall above the crossbar', () => {
    const ball = makeBall(vec3(HALF_LENGTH - 1, GOAL.height + 1, 0), vec3(15, 0, 0));
    forSeconds(0.2, (dt) => stepBall(ball, FIELD_1V1, dt, []));
    expect(ball.velocity.x).toBeLessThan(0);
  });

  it('lets the ball into the goal through the mouth, where the net stops it', () => {
    const ball = makeBall(vec3(HALF_LENGTH - 2, 1, 0), vec3(25, 0, 0));
    forSeconds(2, (dt) => stepBall(ball, FIELD_1V1, dt, []));
    expect(ball.position.x - BALL.radius).toBeGreaterThan(HALF_LENGTH);
    expect(ball.position.x).toBeLessThanOrEqual(HALF_LENGTH + GOAL.depth - BALL.radius);
  });

  it('knows where the goal mouth is', () => {
    expect(isInGoalMouth(0, 1)).toBe(true);
    expect(isInGoalMouth(GOAL.width, 1)).toBe(false);
    expect(isInGoalMouth(0, GOAL.height + 0.1)).toBe(false);
  });

  it('rebounds off the post and makes a sound', () => {
    const events: GameEvent[] = [];
    // Aimed just inside the post: it clips the post instead of entering the goal.
    const ball = makeBall(vec3(HALF_LENGTH - 2, 1, GOAL.width / 2 - 0.2), vec3(20, 0, 0));
    forSeconds(0.3, (dt) => stepBall(ball, FIELD_1V1, dt, events));
    expect(ball.velocity.x).toBeLessThan(0);
    expect(events.some((e) => e.type === 'post')).toBe(true);
  });
});
