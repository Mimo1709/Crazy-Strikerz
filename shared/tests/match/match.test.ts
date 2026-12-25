import { describe, expect, it } from 'vitest';
import { BALL, MATCH } from '../../src/constants.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { formatClock } from '../../src/match/clock.ts';
import { canReachBall } from '../../src/player/kick.ts';
import { createGame, step } from '../../src/simulation.ts';
import { HALF_LENGTH, input, playingGame, runFor } from '../helpers.ts';

describe('kick-off', () => {
  it('starts with a 3-2-1 countdown during which nobody moves', () => {
    const state = createGame({ players: [{ id: 'p1', team: 0 }] });
    const start = { ...state.players[0]!.position };
    const events = runFor(state, 2.5, { p1: input({ moveZ: 1 }) });
    expect(state.match.phase).toBe('countdown');
    expect(state.players[0]!.position).toEqual(start);
    expect(
      events.filter((e) => e.type === 'countdown').map((e) => 'secondsLeft' in e && e.secondsLeft),
    ).toEqual([2, 1]);
  });

  it('whistles the kick-off after the countdown', () => {
    const state = createGame({ players: [{ id: 'p1', team: 0 }] });
    const events = runFor(state, MATCH.countdown + 0.1);
    expect(state.match.phase).toBe('playing');
    expect(events).toContainEqual({ type: 'kickoff' });
  });

  it('places each team in its own half, facing the opposite goal', () => {
    const state = createGame({
      players: [
        { id: 'a', team: 0 },
        { id: 'b', team: 1 },
      ],
    });
    const [a, b] = state.players;
    expect(a!.position.x).toBeLessThan(0);
    expect(b!.position.x).toBeGreaterThan(0);
    expect(state.ball.position).toEqual(vec3(0, BALL.radius, 0));
  });
});

describe('goals and score', () => {
  const shootIntoGoal = (side: 1 | -1) => {
    const state = playingGame();
    state.ball.position = vec3(side * (HALF_LENGTH - 2), 1, 0);
    state.ball.velocity = vec3(side * 20, 0, 0);
    state.ball.lastTouchedBy = 'p1';
    const events = runFor(state, 0.5);
    return { state, events };
  };

  it('gives the goal to team 0 when the ball enters the +x goal', () => {
    const { state, events } = shootIntoGoal(1);
    expect(state.match.score).toEqual([1, 0]);
    expect(state.match.phase).toBe('goal');
    expect(events).toContainEqual({ type: 'goal', team: 0, scorerId: 'p1' });
  });

  it('counts an own goal for the other team', () => {
    const { state } = shootIntoGoal(-1);
    expect(state.match.score).toEqual([0, 1]);
    expect(state.match.lastGoal).toEqual({ team: 1, scorerId: 'p1' });
  });

  it('scores only once per goal, then resets everything for a new kick-off', () => {
    const { state } = shootIntoGoal(1);
    runFor(state, MATCH.goalCelebration + 0.1);
    expect(state.match.score).toEqual([1, 0]);
    expect(state.match.phase).toBe('countdown');
    expect(state.ball.position).toEqual(vec3(0, BALL.radius, 0));
    expect(state.players[0]!.position.x).toBeLessThan(0);
  });
});

describe('clock', () => {
  it('only runs while the ball is in play', () => {
    const state = createGame({ players: [{ id: 'p1', team: 0 }], duration: 60 });
    runFor(state, 2);
    expect(state.match.clock).toBe(60);
    runFor(state, 3);
    expect(state.match.clock).toBeCloseTo(58, 0);
  });

  it('ends the match with a final whistle and a winner', () => {
    const state = playingGame(5);
    state.match.score = [2, 1];
    const events = runFor(state, 6);
    expect(state.match.phase).toBe('ended');
    expect(events).toContainEqual({ type: 'end', winner: 0 });
  });

  it('declares a draw when the score is level', () => {
    const state = playingGame(1);
    const events = runFor(state, 2);
    expect(events).toContainEqual({ type: 'end', winner: null });
  });

  it('freezes everything once the match is over', () => {
    const state = playingGame(1);
    runFor(state, 2);
    const position = { ...state.players[0]!.position };
    step(state, { p1: input({ moveZ: 1 }) });
    expect(state.players[0]!.position).toEqual(position);
  });

  it('formats the remaining time as minutes and seconds', () => {
    expect(formatClock(180)).toBe('3:00');
    expect(formatClock(125.3)).toBe('2:06');
    expect(formatClock(0)).toBe('0:00');
  });
});

describe('a full action', () => {
  it('lets a player run to the ball and score with a charged shot', () => {
    const state = playingGame();
    const player = state.players[0]!;
    // Run toward the ball (at the centre) while charging, and release once it is in reach.
    for (let i = 0; i < 600 && !canReachBall(player, state.ball); i++) {
      step(state, { p1: input({ moveZ: 1, kick: true, aimPitch: 0.1 }) });
    }
    const events = runFor(state, 4, { p1: input({ aimPitch: 0.1 }) });
    expect(events).toContainEqual(expect.objectContaining({ type: 'kick' }));
    expect(state.match.score).toEqual([1, 0]);
  });
});
