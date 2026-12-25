import { describe, expect, it } from 'vitest';
import { PLAYER, TACKLE } from '../../src/constants.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { applyTackle, isSliding, isStunned, resolveTackles, updateStun } from '../../src/player/tackle.ts';
import { createGame, step } from '../../src/simulation.ts';
import type { GameEvent } from '../../src/state.ts';
import { forSeconds, input, makePlayer, runFor } from '../helpers.ts';

/** Two players face to face after kick-off: "a" (team 0) at x = -1.5, "b" (team 1) at x = 0. */
const duel = () => {
  const state = createGame({
    players: [
      { id: 'a', team: 0 },
      { id: 'b', team: 1 },
    ],
  });
  runFor(state, 3.05);
  const [a, b] = state.players as [(typeof state.players)[0], (typeof state.players)[0]];
  a.position = vec3(-1.5, 0, 6);
  b.position = vec3(0, 0, 6);
  a.yaw = 0;
  return { state, a, b };
};

describe('sliding tackle', () => {
  it('slides fast in the direction the player faces', () => {
    const player = makePlayer({ yaw: Math.PI / 2 });
    const events: GameEvent[] = [];
    expect(applyTackle(player, input({ tackle: true }), 1 / 60, events)).toBe(true);
    expect(player.velocity.z).toBeCloseTo(TACKLE.speed);
    expect(isSliding(player)).toBe(true);
    expect(events).toContainEqual({ type: 'tackle', playerId: 'p1' });
  });

  it('cancels a charging kick', () => {
    const player = makePlayer({ kickCharge: 0.5 });
    applyTackle(player, input({ tackle: true }), 1 / 60, []);
    expect(player.kickCharge).toBeNull();
  });

  it('cannot be spammed: one slide per press, then a cooldown', () => {
    const player = makePlayer();
    applyTackle(player, input({ tackle: true }), 1 / 60, []);
    forSeconds(TACKLE.duration + 0.05, (dt) => applyTackle(player, input({ tackle: true }), dt, []));
    expect(isSliding(player)).toBe(false);

    applyTackle(player, input(), 1 / 60, []);
    expect(applyTackle(player, input({ tackle: true }), 1 / 60, [])).toBe(false);

    forSeconds(TACKLE.cooldown, (dt) => applyTackle(player, input(), dt, []));
    expect(applyTackle(player, input({ tackle: true }), 1 / 60, [])).toBe(true);
  });

  it('is impossible in the air', () => {
    const player = makePlayer({ onGround: false });
    expect(applyTackle(player, input({ tackle: true }), 1 / 60, [])).toBe(false);
  });
});

describe('knock-down', () => {
  it('knocks down an opponent touched by the slide', () => {
    const tackler = makePlayer({ id: 'a', team: 0, tackleTime: 0.2 });
    const victim = makePlayer({ id: 'b', team: 1, position: vec3(1, 0, 0), kickCharge: 0.4 });
    const events: GameEvent[] = [];
    resolveTackles([tackler, victim], events);
    expect(isStunned(victim)).toBe(true);
    expect(victim.kickCharge).toBeNull();
    expect(victim.velocity.x).toBeGreaterThan(0);
    expect(events).toContainEqual({ type: 'stun', playerId: 'b', by: 'a' });
  });

  it('never knocks down a teammate', () => {
    const tackler = makePlayer({ id: 'a', team: 0, tackleTime: 0.2 });
    const mate = makePlayer({ id: 'b', team: 0, position: vec3(1, 0, 0) });
    resolveTackles([tackler, mate], []);
    expect(isStunned(mate)).toBe(false);
  });

  it('leaves the player on the grass for a moment, then lets them get up', () => {
    const player = makePlayer({ stunTime: TACKLE.stunDuration, velocity: vec3(5, 0, 0) });
    forSeconds(TACKLE.stunDuration / 2, (dt) => updateStun(player, dt));
    expect(isStunned(player)).toBe(true);
    expect(Math.abs(player.velocity.x)).toBeLessThan(1);
    forSeconds(TACKLE.stunDuration / 2 + 0.05, (dt) => updateStun(player, dt));
    expect(isStunned(player)).toBe(false);
  });
});

describe('tackles in a match', () => {
  it('a slide knocks down the opponent in front, who cannot move while down', () => {
    const { state, b } = duel();
    const events = runFor(state, 0.15, { a: input({ tackle: true }) });
    expect(events).toContainEqual({ type: 'stun', playerId: 'b', by: 'a' });

    const before = { ...b.position };
    runFor(state, 0.8, { b: input({ moveZ: 1, aimYaw: Math.PI }) });
    expect(b.position.x).toBeGreaterThanOrEqual(before.x);
  });

  it('the knocked-down player plays again after the stun', () => {
    const { state, b } = duel();
    runFor(state, 0.15, { a: input({ tackle: true }) });
    runFor(state, TACKLE.stunDuration + 0.1);
    const before = b.position.x;
    runFor(state, 0.5, { b: input({ moveZ: 1, aimYaw: Math.PI }) });
    expect(b.position.x).toBeLessThan(before - PLAYER.walkSpeed * 0.2);
  });

  it('is not allowed before the kick-off', () => {
    const state = createGame({ players: [{ id: 'a', team: 0 }] });
    step(state, { a: input({ tackle: true }) });
    expect(isSliding(state.players[0]!)).toBe(false);
  });
});
