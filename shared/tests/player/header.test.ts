import { describe, expect, it } from 'vitest';
import { HEADER, PLAYER } from '../../src/constants.ts';
import { length, vec3 } from '../../src/math/vec3.ts';
import { applyHeader, canHeadBall, computeHeaderVelocity, headPosition } from '../../src/player/header.ts';
import type { GameEvent } from '../../src/state.ts';
import { input, makeBall, makePlayer, playingGame, runFor } from '../helpers.ts';

/** A jumping player with the kick button held, and a ball right at their head. */
const headerSetup = (overrides = {}) => {
  const player = makePlayer({ onGround: false, position: vec3(0, 0.6, 0), kickCharge: 0.3, ...overrides });
  const ball = makeBall({ ...headPosition(player), x: 0.5 }, vec3(-8, 0, 0));
  return { player, ball };
};

describe('header', () => {
  it('needs a jump, the kick button held, and the ball at head height', () => {
    const { player, ball } = headerSetup();
    expect(canHeadBall(player, ball)).toBe(true);
    expect(canHeadBall({ ...player, onGround: true }, ball)).toBe(false);
    expect(canHeadBall({ ...player, kickCharge: null }, ball)).toBe(false);
    expect(canHeadBall(player, makeBall(vec3(0.5, 0.35, 0)))).toBe(false);
  });

  it('sends the ball where the player looks', () => {
    const { player, ball } = headerSetup();
    const events: GameEvent[] = [];
    expect(applyHeader(player, ball, input({ aimYaw: Math.PI / 2, aimPitch: 0 }), events)).toBe(true);
    expect(ball.velocity.z).toBeGreaterThan(HEADER.minPower - 0.01);
    expect(Math.abs(ball.velocity.x)).toBeLessThan(1e-9);
    expect(ball.lastTouchedBy).toBe('p1');
    expect(player.kickCharge).toBeNull();
    expect(events).toContainEqual(expect.objectContaining({ type: 'header', playerId: 'p1' }));
  });

  it('can be aimed down toward the goal, unlike a kick', () => {
    expect(computeHeaderVelocity(0.3, 0, -1).y).toBeLessThan(0);
  });

  it('is softer than a full kick', () => {
    expect(length(computeHeaderVelocity(1, 0, 0))).toBeCloseTo(HEADER.maxPower);
  });

  it('works in a match: jump into a lofted ball while holding the kick', () => {
    const state = playingGame();
    const player = state.players[0]!;
    player.position = vec3(0, 0, 0);
    // A ball dropping onto the player's head in about 0.35 s.
    state.ball.position = vec3(0.3, PLAYER.height + 2, 0);
    state.ball.velocity = vec3(0, 0, 0);
    const events = runFor(state, 0.6, { p1: input({ jump: true, kick: true, aimPitch: 0.2 }) });
    expect(events).toContainEqual(expect.objectContaining({ type: 'header' }));
    expect(state.ball.velocity.x).toBeGreaterThan(5);
  });
});
