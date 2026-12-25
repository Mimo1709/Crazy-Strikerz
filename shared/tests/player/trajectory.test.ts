import { describe, expect, it } from 'vitest';
import { BALL } from '../../src/constants.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { stepBall } from '../../src/physics/ball.ts';
import { computeKickVelocity } from '../../src/player/kick.ts';
import { predictBallPath } from '../../src/player/trajectory.ts';
import { FIELD_1V1, makeBall } from '../helpers.ts';

describe('shot preview', () => {
  it('follows exactly the path the real ball will take', () => {
    const start = vec3(0, BALL.radius, 0);
    const velocity = computeKickVelocity(0.6, 0.3, 0.4);
    const { points } = predictBallPath(start, velocity, FIELD_1V1, 1);

    const ball = makeBall(vec3(0, BALL.radius, 0), { ...velocity });
    for (const point of points) {
      stepBall(ball, FIELD_1V1, 1 / 60, []);
      expect(ball.position.x).toBeCloseTo(point.x, 9);
      expect(ball.position.y).toBeCloseTo(point.y, 9);
      expect(ball.position.z).toBeCloseTo(point.z, 9);
    }
  });

  it('shows where a lob lands', () => {
    const { landing } = predictBallPath(
      vec3(0, BALL.radius, 0),
      computeKickVelocity(0.5, 0, 0.8),
      FIELD_1V1,
      3,
    );
    expect(landing).not.toBeNull();
    expect(landing!.x).toBeGreaterThan(5);
    expect(landing!.y).toBeCloseTo(BALL.radius, 2);
  });

  it('lands further with more power', () => {
    const soft = predictBallPath(
      vec3(0, BALL.radius, 0),
      computeKickVelocity(0.2, 0, 0.6),
      FIELD_1V1,
      3,
    ).landing!;
    const strong = predictBallPath(
      vec3(0, BALL.radius, 0),
      computeKickVelocity(0.9, 0, 0.6),
      FIELD_1V1,
      3,
    ).landing!;
    expect(strong.x).toBeGreaterThan(soft.x);
  });
});
