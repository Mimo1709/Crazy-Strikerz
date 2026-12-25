import { describe, expect, it } from 'vitest';
import { DT, GOAL } from '../../src/constants.ts';
import { nextRandom } from '../../src/math/random.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { halfLength, halfWidth } from '../../src/physics/field.ts';
import { step } from '../../src/simulation.ts';
import type { GameEvent, GameState } from '../../src/state.ts';
import { fireShotChance } from '../../src/ultis/fire-shot.ts';
import { duel, player, trigger } from './setup.ts';

/** a0 (team 0, attacking +x) with the ball at the feet, at `x` metres along the pitch. */
const shooterAt = (x: number, z = 0): GameState => {
  const state = duel({ a0: 'fire-shot' });
  // Everybody else far away on the sides, out of the way.
  player(state, 'a1').position = vec3(x, 0, -14);
  player(state, 'b0').position = vec3(x - 3, 0, 14);
  player(state, 'b1').position = vec3(x - 6, 0, 14);
  player(state, 'a0').position = vec3(x, 0, z);
  state.ball.position = vec3(x + 1, 0.35, z);
  return state;
};

/** The seed that makes the next roll land above (or below) `threshold`: the shot is forced to miss (or score). */
const seedFor = (roll: (r: number) => boolean): number => {
  for (let seed = 1; ; seed++) if (roll(nextRandom({ seed }))) return seed;
};

/** Runs until the ball stops being a fire shot and settles a little, collecting the events. */
const shoot = (state: GameState): GameEvent[] => {
  const events = trigger(state, 'a0', { aimYaw: 0 });
  for (let t = 0; t < 4 && state.match.phase === 'playing'; t += DT) {
    step(state, {});
    events.push(...state.events);
  }
  return events;
};

describe('Frappe de feu: a super shot whose precision grows near the goal', () => {
  it('splits the pitch into six zones: 20 % from in front of your own goal up to 90 % in front of theirs (v1.1)', () => {
    const state = duel({ a0: 'fire-shot' });
    const length = halfLength(state.field) * 2;
    const chanceAt = (zone: number) => {
      // The middle of the zone, counted from the goal it attacks (1 = closest).
      player(state, 'a0').position = vec3(halfLength(state.field) - (zone - 0.5) * (length / 6), 0, 0);
      return fireShotChance(state, player(state, 'a0'));
    };
    expect([1, 2, 3, 4, 5, 6].map(chanceAt)).toEqual([0.9, 0.7, 0.6, 0.4, 0.3, 0.2]);
  });

  it('is less sure from the corners of the last zone, for realism', () => {
    const state = duel({ a0: 'fire-shot' });
    player(state, 'a0').position = vec3(halfLength(state.field) - 2, 0, halfWidth(state.field) - 2);
    expect(fireShotChance(state, player(state, 'a0'))).toBe(0.5);
  });

  it('goes in from right in front of the goal, through everybody on its way', () => {
    const state = shooterAt(halfLength(duel().field) - 6);
    // A defender standing on the line is bowled over, the shot goes on.
    player(state, 'b0').position = vec3(halfLength(state.field) - 2.5, 0, 0);
    const events = shoot(state);
    expect(events).toContainEqual({ type: 'goal', team: 0, scorerId: 'a0' });
    expect(events.some((e) => e.type === 'stun' && e.playerId === 'b0')).toBe(true);
  });

  it('missed from the half near the goal, it hits the post', () => {
    const state = shooterAt(halfLength(duel().field) - 12);
    state.seed = seedFor((r) => r > 0.97);
    const events = shoot(state);
    expect(events.some((e) => e.type === 'post')).toBe(true);
    expect(events.some((e) => e.type === 'goal')).toBe(false);
  });

  it('missed from the other half, it dies in front of the box without reaching it', () => {
    const state = shooterAt(-halfLength(duel().field) + 6);
    state.seed = seedFor((r) => r > 0.97);
    let furthest = -Infinity;
    const events = trigger(state, 'a0', { aimYaw: 0 });
    for (let t = 0; t < 5; t += DT) {
      step(state, {});
      events.push(...state.events);
      furthest = Math.max(furthest, state.ball.position.x);
    }
    // The box goes 4 m out from the goal line.
    expect(furthest).toBeLessThan(halfLength(state.field) - 4);
    expect(events.some((e) => e.type === 'goal' || e.type === 'post')).toBe(false);
  });

  it('flies fast and straight to the goal, in slow motion for the cameras', () => {
    const state = shooterAt(0);
    state.seed = seedFor((r) => r < 0.1);
    trigger(state, 'a0', { aimYaw: 0 });
    expect(state.cinematic).toMatchObject({ kind: 'fire-shot', focus: 'ball' });
    step(state, {});
    expect(Math.hypot(state.ball.velocity.x, state.ball.velocity.z)).toBeGreaterThan(30);
    // Straight: it does not swing out wide.
    expect(Math.abs(state.ball.position.z)).toBeLessThan(GOAL.width);
  });
});
