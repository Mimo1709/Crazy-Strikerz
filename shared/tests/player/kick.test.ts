import { describe, expect, it } from 'vitest';
import { BALL, KICK } from '../../src/constants.ts';
import { length, vec3 } from '../../src/math/vec3.ts';
import { applyKick, canReachBall, computeKickVelocity } from '../../src/player/kick.ts';
import type { GameEvent } from '../../src/state.ts';
import { forSeconds, input, makeBall, makePlayer } from '../helpers.ts';

const ballAtFeet = () => makeBall(vec3(0.9, BALL.radius, 0));

/** Holds the kick button for some time, then releases it. */
const chargeAndRelease = (seconds: number, aim: { aimYaw?: number; aimPitch?: number } = {}) => {
  const player = makePlayer();
  const ball = ballAtFeet();
  const events: GameEvent[] = [];
  forSeconds(seconds, (dt) => applyKick(player, ball, input({ kick: true, ...aim }), dt, events));
  applyKick(player, ball, input({ kick: false, ...aim }), 1 / 60, events);
  return { player, ball, events };
};

describe('kick power and direction', () => {
  it('a short press is a soft pass, a long press is a strong shot', () => {
    const pass = length(computeKickVelocity(0, 0, 0));
    const shot = length(computeKickVelocity(KICK.maxCharge, 0, 0));
    expect(pass).toBeCloseTo(KICK.minPower);
    expect(shot).toBeCloseTo(KICK.maxPower);
  });

  it('stops adding power after the max charge', () => {
    expect(computeKickVelocity(KICK.maxCharge * 3, 0, 0)).toEqual(computeKickVelocity(KICK.maxCharge, 0, 0));
  });

  it('goes where the player looks', () => {
    const v = computeKickVelocity(0.5, Math.PI / 2, 0);
    expect(v.z).toBeGreaterThan(0);
    expect(Math.abs(v.x)).toBeLessThan(1e-9);
  });

  it('lifts the ball more when aiming higher (lob)', () => {
    const flat = computeKickVelocity(0.5, 0, 0);
    const lob = computeKickVelocity(0.5, 0, 0.8);
    expect(flat.y).toBeGreaterThan(0);
    expect(lob.y).toBeGreaterThan(flat.y);
  });
});

describe('kicking the ball', () => {
  it('kicks on release, harder after a longer charge', () => {
    const soft = chargeAndRelease(0.1);
    const hard = chargeAndRelease(0.8);
    expect(length(hard.ball.velocity)).toBeGreaterThan(length(soft.ball.velocity));
    expect(hard.ball.lastTouchedBy).toBe('p1');
    expect(hard.events).toContainEqual(expect.objectContaining({ type: 'kick', playerId: 'p1' }));
  });

  it('does nothing while the button is held', () => {
    const player = makePlayer();
    const ball = ballAtFeet();
    forSeconds(0.5, (dt) => applyKick(player, ball, input({ kick: true }), dt, []));
    expect(ball.velocity).toEqual(vec3());
    expect(player.kickCharge).toBeGreaterThan(0);
  });

  it('misses when the ball stays out of reach', () => {
    const player = makePlayer();
    const ball = makeBall(vec3(KICK.reach + 1, BALL.radius, 0));
    applyKick(player, ball, input({ kick: true }), 1 / 60, []);
    forSeconds(KICK.releaseBuffer + 0.1, (dt) => applyKick(player, ball, input(), dt, []));
    expect(ball.velocity).toEqual(vec3());
    expect(player.kickCharge).toBeNull();
    expect(player.pendingKick).toBeNull();
  });

  it('still kicks when released a moment before the ball comes within reach', () => {
    const player = makePlayer();
    const ball = makeBall(vec3(KICK.reach + 0.3, BALL.radius, 0));
    forSeconds(0.5, (dt) => applyKick(player, ball, input({ kick: true }), dt, []));
    applyKick(player, ball, input(), 1 / 60, []);
    expect(ball.velocity).toEqual(vec3());

    ball.position.x = KICK.reach - 0.1;
    applyKick(player, ball, input(), 1 / 60, []);
    expect(length(ball.velocity)).toBeGreaterThan(KICK.minPower);
  });

  it('cannot reach a ball flying over the head', () => {
    expect(canReachBall(makePlayer(), makeBall(vec3(0.5, 3, 0)))).toBe(false);
    expect(canReachBall(makePlayer(), ballAtFeet())).toBe(true);
  });

  it('needs a short cooldown before charging again', () => {
    const { player, ball } = chargeAndRelease(0.2);
    applyKick(player, ball, input({ kick: true }), 1 / 60, []);
    expect(player.kickCharge).toBeNull();
    forSeconds(KICK.cooldown, (dt) => applyKick(player, ball, input(), dt, []));
    applyKick(player, ball, input({ kick: true }), 1 / 60, []);
    expect(player.kickCharge).toBe(0);
  });
});
