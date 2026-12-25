import { describe, expect, it } from 'vitest';
import { PLAYER } from '../../src/constants.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { stepBall } from '../../src/physics/ball.ts';
import {
  collideBallWithPlayer,
  integratePlayer,
  keepPlayerInField,
  separatePlayers,
} from '../../src/physics/player-body.ts';
import { FIELD_1V1, HALF_LENGTH, HALF_WIDTH, forSeconds, makeBall, makePlayer } from '../helpers.ts';

describe('player body', () => {
  it('stops a pass: the ball loses most of its speed against the player', () => {
    const player = makePlayer({ position: vec3(0, 0, 0) });
    const ball = makeBall(vec3(-3, 0.8, 0), vec3(15, 0, 0));
    forSeconds(0.5, (dt) => {
      stepBall(ball, FIELD_1V1, dt, []);
      collideBallWithPlayer(ball, player);
    });
    expect(Math.abs(ball.velocity.x)).toBeLessThan(15 * 0.4);
    expect(ball.position.x).toBeLessThan(0);
    expect(ball.lastTouchedBy).toBe('p1');
  });

  it('intercepts a high pass only when jumping', () => {
    // Passes over a standing player's head (1.7 m), but within reach of a jumping one.
    const highPass = () => makeBall(vec3(-1.5, 2.2, 0), vec3(15, 0, 0));
    const fly = (ball: ReturnType<typeof highPass>, player: ReturnType<typeof makePlayer>) =>
      forSeconds(0.4, (dt) => {
        stepBall(ball, FIELD_1V1, dt, []);
        collideBallWithPlayer(ball, player);
      });

    const missed = highPass();
    fly(missed, makePlayer());
    expect(missed.lastTouchedBy).toBeNull();

    const caught = highPass();
    fly(caught, makePlayer({ position: vec3(0, 0.8, 0) }));
    expect(caught.lastTouchedBy).toBe('p1');
  });

  it('lands back on the ground after a jump', () => {
    const player = makePlayer({ velocity: vec3(0, PLAYER.jumpSpeed, 0), onGround: false });
    forSeconds(2, (dt) => integratePlayer(player, dt));
    expect(player.position.y).toBe(0);
    expect(player.onGround).toBe(true);
  });

  it('keeps players inside the walls', () => {
    const player = makePlayer({
      position: vec3(HALF_LENGTH + 5, 0, -HALF_WIDTH - 5),
      velocity: vec3(3, 0, -3),
    });
    keepPlayerInField(player, FIELD_1V1);
    expect(player.position.x).toBe(HALF_LENGTH - PLAYER.radius);
    expect(player.position.z).toBe(-HALF_WIDTH + PLAYER.radius);
    expect(player.velocity).toEqual(vec3(0, 0, 0));
  });

  it('pushes overlapping players apart', () => {
    const a = makePlayer({ position: vec3(0, 0, 0) });
    const b = makePlayer({ id: 'p2', position: vec3(0.3, 0, 0) });
    separatePlayers(a, b);
    expect(b.position.x - a.position.x).toBeCloseTo(PLAYER.radius * 2);
  });
});
