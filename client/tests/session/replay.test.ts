import { describe, expect, it } from 'vitest';
import { createGame, MATCH, vec3, type GameEvent } from '@crazy-strikerz/shared';
import { REPLAY_SECONDS, replayMoment, ReplayRecorder } from '../../src/session/replay.ts';
import { tensionOf } from '../../src/session/tension.ts';

/** A match filmed at 60 images per second: the ball crosses the pitch and goes in after `goal` seconds. */
const film = (goal: number) => {
  const recorder = new ReplayRecorder();
  const state = createGame({
    players: [
      { id: 'a', team: 0 },
      { id: 'b', team: 1 },
    ],
  });
  for (let i = 0; i <= (goal + 1) * 60; i++) {
    const time = i / 60;
    const events: GameEvent[] = i === (goal - 1) * 60 ? [{ type: 'kick', playerId: 'a', power: 1 }] : [];
    if (i === goal * 60) recorder.goal(time);
    recorder.record(time, state, new Map([['a', vec3(time, 0, 0)]]), vec3(time * 2, 0, 0), events);
  }
  return recorder;
};

describe('goal replay', () => {
  it('fits in the pause after a goal', () => {
    expect(REPLAY_SECONDS + MATCH.replayAfter).toBeLessThan(MATCH.goalCelebration);
  });

  it('plays the build-up at normal speed, then the end in slow motion', () => {
    expect(replayMoment(0)).toEqual({ at: -2.6, slow: false });
    const late = replayMoment(REPLAY_SECONDS - 0.1);
    expect(late.slow).toBe(true);
    expect(late.at).toBeGreaterThan(0);
    // Never a jump between the two speeds.
    let last = replayMoment(0).at;
    for (let t = 0; t < REPLAY_SECONDS; t += 0.01) {
      const { at } = replayMoment(t);
      expect(at - last).toBeLessThan(0.0101);
      expect(at).toBeGreaterThanOrEqual(last);
      last = at;
    }
  });

  it('shows again what was on screen, with its kick, once', () => {
    const recorder = film(5);
    const first = recorder.advance(0)!;
    expect(first.ball.x).toBeCloseTo((5 - 2.6) * 2, 1);
    let kicks = 0;
    let previous = first.ball.x;
    for (let frame = recorder.advance(1 / 60); frame; frame = recorder.advance(1 / 60)) {
      kicks += frame.events.filter((e) => e.type === 'kick').length;
      expect(frame.ball.x).toBeGreaterThanOrEqual(previous - 1e-6);
      previous = frame.ball.x;
    }
    expect(kicks).toBe(1);
    expect(previous).toBeGreaterThan(10);
    expect(recorder.playing).toBe(false);
  });

  it('can be skipped, and starts afresh after the kick-off', () => {
    const recorder = film(5);
    recorder.advance(0);
    recorder.skip();
    expect(recorder.advance(0.1)).toBeNull();
    recorder.reset();
    expect(recorder.ready).toBe(false);
  });

  it('keeps its own copy of the game', () => {
    const recorder = new ReplayRecorder();
    const state = createGame({ players: [{ id: 'a', team: 0 }] });
    recorder.record(0, state, new Map(), vec3(), []);
    recorder.record(0.1, state, new Map(), vec3(), []);
    state.players[0]!.stunTime = 3;
    recorder.goal(0.1);
    expect(recorder.advance(0)!.state.players[0]!.stunTime).toBe(0);
  });
});

describe('tension of the match', () => {
  const match = () => {
    const state = createGame({
      players: [
        { id: 'a', team: 0 },
        { id: 'b', team: 1 },
      ],
    });
    state.match.phase = 'playing';
    return state;
  };
  it('rises when the ball gets close to a goal, more when it flies toward it', () => {
    const state = match();
    expect(tensionOf(state)).toBe(0);
    state.ball.position = vec3(20, 0.35, 0);
    const near = tensionOf(state);
    expect(near).toBeGreaterThan(0.3);
    state.ball.velocity = vec3(20, 0, 0);
    expect(tensionOf(state)).toBeGreaterThan(near);
  });
  it('rises in the last seconds of a close match only', () => {
    const state = match();
    state.match.clock = 5;
    expect(tensionOf(state)).toBeGreaterThan(0.3);
    state.match.score = [4, 0];
    expect(tensionOf(state)).toBe(0);
  });
});
