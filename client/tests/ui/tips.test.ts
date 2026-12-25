import { describe, expect, it } from 'vitest';
import { createGame, MATCH, ULTI, vec3, type GameState } from '@crazy-strikerz/shared';
import { LOADING_TIPS, MATCH_TIPS, nextTip, randomLoadingTip } from '../../src/ui/tips.ts';

/** A 2v2 in play, the ball at the centre. */
const playing = (): GameState => {
  const state = createGame({
    players: [
      { id: 'me', team: 0, ulti: 'wall' },
      { id: 'mate', team: 0, ulti: 'freeze' },
      { id: 'a', team: 1 },
      { id: 'b', team: 1 },
    ],
  });
  state.match.phase = 'playing';
  return state;
};

describe('tips of the first matches', () => {
  it('say nothing before the kick-off', () => {
    const state = playing();
    state.match.phase = 'countdown';
    state.players[0]!.exhausted = true;
    expect(nextTip(state, state.players[0]!, [])).toBeNull();
  });

  it('explain how to shoot when the player reaches the ball', () => {
    const state = playing();
    const me = state.players[0]!;
    me.position = vec3(state.ball.position.x - 0.8, 0, state.ball.position.z);
    expect(nextTip(state, me, [])?.id).toBe('shoot');
  });

  it('say to press the ulti key once the gauge is full, first of all', () => {
    const state = playing();
    const me = state.players[0]!;
    me.gauge = ULTI.gaugeMax;
    me.position = vec3(state.ball.position.x - 0.8, 0, 0);
    expect(nextTip(state, me, [])?.id).toBe('ulti');
  });

  it('never show the same tip twice', () => {
    const state = playing();
    const me = state.players[0]!;
    me.exhausted = true;
    expect(nextTip(state, me, ['exhausted'])?.id).not.toBe('exhausted');
  });

  it('name the keys of the device in use', () => {
    const tip = MATCH_TIPS.find((t) => t.id === 'exhausted')!;
    expect(tip.text(() => 'LT')).toContain('LT');
  });

  it('suggest sprinting when the ball is far', () => {
    const state = playing();
    const me = state.players[0]!;
    me.position = vec3(-30, 0, 0);
    expect(nextTip(state, me, [])?.id).toBe('sprint');
    expect(MATCH.countdown).toBeGreaterThan(0);
  });
});

describe('loading tips', () => {
  it('are many, and one is picked at random', () => {
    expect(LOADING_TIPS.length).toBeGreaterThan(8);
    expect(randomLoadingTip(() => 0)).toBe(LOADING_TIPS[0]);
    expect(randomLoadingTip(() => 0.9999)).toBe(LOADING_TIPS[LOADING_TIPS.length - 1]);
  });
});
