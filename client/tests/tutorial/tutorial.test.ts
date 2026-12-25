import { describe, expect, it } from 'vitest';
import { DT, MATCH, neutralInput, step, type GameState, type PlayerInput } from '@crazy-strikerz/shared';
import { DUMMY, ME, Tutorial, TUTORIAL_STEPS } from '../../src/tutorial/tutorial.ts';
import { tutorialGame } from '../../src/tutorial/tutorial-session.ts';

/** Runs the tutorial for some seconds with an input (or one computed per tick). */
const run = (
  state: GameState,
  tutorial: Tutorial,
  seconds: number,
  input: PlayerInput | ((t: number) => PlayerInput),
) => {
  for (let t = 0; t < seconds; t += DT) {
    const i = typeof input === 'function' ? input(t) : input;
    step(state, { [ME]: i, [DUMMY]: neutralInput(Math.PI) });
    tutorial.update({ state, me: state.players[0]!, input: i, events: state.events, dt: DT });
  }
};

/** A tutorial just after the kick-off countdown, at its first step. */
const started = () => {
  const state = tutorialGame();
  const tutorial = new Tutorial();
  run(state, tutorial, MATCH.countdown + 0.1, neutralInput());
  return { state, tutorial };
};

describe('tutorial', () => {
  it('teaches every action: look, move, sprint, jump, pass, shot, header, tackle, ulti', () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'look',
      'move',
      'sprint',
      'jump',
      'pass',
      'shot',
      'header',
      'tackle',
      'ulti',
    ]);
    for (const s of TUTORIAL_STEPS) expect(s.text(() => 'X')).toContain('X');
  });

  it('gives the player an ulti, even one against one', () => {
    expect(tutorialGame().players[0]!.ulti).toBe('fire-shot');
  });

  it('waits for the kick-off before checking anything', () => {
    const state = tutorialGame();
    const tutorial = new Tutorial();
    run(state, tutorial, 1, (t) => ({ ...neutralInput(), aimYaw: t * 10 }));
    expect(tutorial.index).toBe(0);
  });

  it('goes on once the player has looked around, moved, sprinted and jumped', () => {
    const { state, tutorial } = started();
    run(state, tutorial, 2, (t) => ({ ...neutralInput(), aimYaw: t * 3 }));
    expect(tutorial.step?.id).toBe('move');
    run(state, tutorial, 3, { ...neutralInput(), moveZ: 1 });
    expect(tutorial.step?.id).toBe('sprint');
    run(state, tutorial, 2.5, { ...neutralInput(), moveZ: -1, sprint: true });
    expect(tutorial.step?.id).toBe('jump');
    run(state, tutorial, 0.3, { ...neutralInput(), jump: true });
    expect(tutorial.step?.id).toBe('pass');
  });

  it('puts the ball in front of the player for the pass, and counts a short tap', () => {
    const { state, tutorial } = started();
    tutorial.goTo(TUTORIAL_STEPS.findIndex((s) => s.id === 'pass'));
    run(state, tutorial, DT, neutralInput());
    const me = state.players[0]!;
    expect(state.ball.position.x).toBeCloseTo(me.position.x + 4, 0);
    // Walk to the ball, then a quick tap.
    run(state, tutorial, 0.45, { ...neutralInput(), moveZ: 1 });
    run(state, tutorial, 0.05, { ...neutralInput(), kick: true });
    run(state, tutorial, 0.4, neutralInput());
    expect(tutorial.step?.id).toBe('shot');
  });

  it('sets the step up again when the player needs another try', () => {
    const { state, tutorial } = started();
    tutorial.goTo(TUTORIAL_STEPS.findIndex((s) => s.id === 'pass'));
    run(state, tutorial, DT, neutralInput());
    state.ball.position.x -= 20;
    run(state, tutorial, 7, neutralInput());
    expect(state.ball.position.x).toBeCloseTo(state.players[0]!.position.x + 4, 0);
  });

  it('sees the goal of the shot step, scored on the tick the celebration starts', () => {
    const { state, tutorial } = started();
    tutorial.goTo(TUTORIAL_STEPS.findIndex((s) => s.id === 'shot'));
    run(state, tutorial, DT, neutralInput());
    state.match.phase = 'goal';
    tutorial.update({
      state,
      me: state.players[0]!,
      input: neutralInput(),
      events: [{ type: 'goal', team: 0, scorerId: ME }],
      dt: DT,
    });
    expect(tutorial.step?.id).toBe('header');
  });

  it('scores for real: run, charge, shoot at the goal', () => {
    const { state, tutorial } = started();
    tutorial.goTo(TUTORIAL_STEPS.findIndex((s) => s.id === 'shot'));
    run(state, tutorial, DT, neutralInput());
    // Charging while running onto the ball, then releasing.
    run(state, tutorial, 0.5, { ...neutralInput(), moveZ: 1, kick: true, aimPitch: 0.15 });
    run(state, tutorial, 3, neutralInput());
    expect(tutorial.step?.id).toBe('header');
  });

  it('never moves the player while they line up a shot', () => {
    const { state, tutorial } = started();
    tutorial.goTo(TUTORIAL_STEPS.findIndex((s) => s.id === 'shot'));
    run(state, tutorial, DT, neutralInput());
    const ball = { ...state.ball.position };
    run(state, tutorial, 15, neutralInput());
    expect(state.ball.position.x).toBeCloseTo(ball.x, 1);
  });

  it('is done after the last step', () => {
    const tutorial = new Tutorial([]);
    expect(tutorial.done).toBe(true);
    expect(tutorial.step).toBeNull();
  });
});
