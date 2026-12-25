import { describe, expect, it } from 'vitest';
import { vec3 } from '../../src/math/vec3.ts';
import { halfLength } from '../../src/physics/field.ts';
import { createGame } from '../../src/simulation.ts';
import type { GameEvent, GameState } from '../../src/state.ts';
import { emptyStats, isShot, MatchStatsTracker, mvpScore, MVP_POINTS } from '../../src/stats/match-stats.ts';

/** a1 and a2 (team 0) against b1 (team 1), already playing. */
const game = (): GameState => {
  const state = createGame({
    players: [
      { id: 'a1', team: 0 },
      { id: 'a2', team: 0 },
      { id: 'b1', team: 1 },
    ],
  });
  state.match.phase = 'playing';
  return state;
};

/** The ball standing still in the middle: no kick is a shot. */
const still = (state: GameState) => {
  state.ball.position = vec3(0, 0.3, 0);
  state.ball.velocity = vec3();
};

const play = (tracker: MatchStatsTracker, state: GameState, ...events: GameEvent[]) =>
  tracker.observe(state, events);

describe('match statistics', () => {
  it('count a pass when a teammate plays the ball next, and an interception when an opponent does', () => {
    const state = game();
    still(state);
    const tracker = new MatchStatsTracker();
    play(tracker, state, { type: 'kick', playerId: 'a1', power: 0.5 });
    play(tracker, state, { type: 'kick', playerId: 'a2', power: 0.5 });
    play(tracker, state, { type: 'header', playerId: 'b1', power: 0.5 });
    expect(tracker.of('a1').passes).toBe(1);
    expect(tracker.of('a2').passes).toBe(0);
    expect(tracker.of('b1').interceptions).toBe(1);
  });

  it('give the assist to the last passer of the scorer', () => {
    const state = game();
    still(state);
    const tracker = new MatchStatsTracker();
    play(tracker, state, { type: 'kick', playerId: 'a1', power: 0.5 });
    play(tracker, state, { type: 'kick', playerId: 'a2', power: 1 });
    play(tracker, state, { type: 'goal', team: 0, scorerId: 'a2' });
    expect(tracker.of('a2').goals).toBe(1);
    expect(tracker.of('a1').assists).toBe(1);
  });

  it('give no goal for an own goal', () => {
    const state = game();
    const tracker = new MatchStatsTracker();
    play(tracker, state, { type: 'goal', team: 1, scorerId: 'a1' });
    expect(tracker.of('a1').goals).toBe(0);
  });

  it('count tackles on opponents only, and ultis', () => {
    const state = game();
    const tracker = new MatchStatsTracker();
    play(
      tracker,
      state,
      { type: 'stun', playerId: 'b1', by: 'a1' },
      { type: 'stun', playerId: 'a2', by: 'a1' },
      { type: 'ulti', playerId: 'a1', kind: 'wall', team: 0 },
    );
    expect(tracker.of('a1').tackles).toBe(1);
    expect(tracker.of('a1').ultis).toBe(1);
  });

  it('add up the metres run while the ball is in play', () => {
    const state = game();
    const tracker = new MatchStatsTracker();
    const a1 = state.players[0]!;
    play(tracker, state);
    for (let i = 0; i < 10; i++) {
      a1.position = vec3(a1.position.x + 0.5, a1.position.y, a1.position.z);
      play(tracker, state);
    }
    expect(tracker.of('a1').distance).toBeCloseTo(5);
    // A jump back to the kick-off spot is no running.
    a1.position = vec3(-20, 0, 0);
    play(tracker, state);
    expect(tracker.of('a1').distance).toBeCloseTo(5);
  });
});

describe('shots', () => {
  it('are kicks going to the goal attacked, not clearances', () => {
    const state = game();
    const goalX = halfLength(state.field);
    state.ball.position = vec3(goalX - 10, 0.3, 0);
    state.ball.velocity = vec3(20, 0, 1);
    expect(isShot(state, 0)).toBe(true);
    expect(isShot(state, 1)).toBe(false);
    state.ball.velocity = vec3(20, 0, 30);
    expect(isShot(state, 0)).toBe(false);
  });
});

describe('MVP', () => {
  it('weighs every action and gives the winners a bonus', () => {
    const stats = { ...emptyStats(), goals: 1, tackles: 2, distance: 250 };
    expect(mvpScore(stats, false)).toBe(MVP_POINTS.goals + 2 * MVP_POINTS.tackles + 2 * MVP_POINTS.per100m);
    expect(mvpScore(stats, true) - mvpScore(stats, false)).toBe(MVP_POINTS.win);
  });

  it('is the best score of the match, and nobody when nothing happened', () => {
    const state = game();
    still(state);
    const tracker = new MatchStatsTracker();
    play(tracker, state);
    expect(tracker.report(null).mvp).toBeNull();
    play(tracker, state, { type: 'stun', playerId: 'a1', by: 'b1' });
    const report = tracker.report(null);
    expect(report.mvp).toBe('b1');
    expect(report.players).toHaveLength(3);
  });
});
