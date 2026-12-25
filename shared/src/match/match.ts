import { MATCH } from '../constants.ts';
import type { GameState, MatchState, Team } from '../state.ts';
import { tickClock } from './clock.ts';
import { detectGoal } from './goals.ts';
import { resetForKickoff } from './kickoff.ts';

export const createMatch = (duration: number = MATCH.defaultDuration): MatchState => ({
  phase: 'countdown',
  phaseTime: MATCH.countdown,
  clock: duration,
  duration,
  score: [0, 0],
  lastGoal: null,
});

export const winnerOf = (score: readonly [number, number]): Team | null => {
  if (score[0] === score[1]) return null;
  return score[0] > score[1] ? 0 : 1;
};

const endMatch = (state: GameState): void => {
  state.match.phase = 'ended';
  state.match.phaseTime = 0;
  state.events.push({ type: 'end', winner: winnerOf(state.match.score) });
};

const startCountdown = (state: GameState): void => {
  state.match.phase = 'countdown';
  state.match.phaseTime = MATCH.countdown;
};

/**
 * Match flow: countdown → playing → goal (celebration) → reset → countdown … → ended.
 * The clock only runs while the ball is in play.
 */
export const updateMatch = (state: GameState, dt: number): void => {
  const match = state.match;
  switch (match.phase) {
    case 'countdown': {
      const before = Math.ceil(match.phaseTime);
      match.phaseTime -= dt;
      if (match.phaseTime <= 0) {
        match.phase = 'playing';
        match.phaseTime = 0;
        state.events.push({ type: 'kickoff' });
      } else if (Math.ceil(match.phaseTime) < before) {
        state.events.push({ type: 'countdown', secondsLeft: Math.ceil(match.phaseTime) });
      }
      return;
    }
    case 'playing': {
      const team = detectGoal(state.ball, state.field);
      if (team !== null) {
        match.score[team] += 1;
        match.lastGoal = { team, scorerId: state.ball.lastTouchedBy };
        match.phase = 'goal';
        match.phaseTime = MATCH.goalCelebration;
        state.events.push({ type: 'goal', team, scorerId: state.ball.lastTouchedBy });
        return;
      }
      if (tickClock(match, dt)) endMatch(state);
      return;
    }
    case 'goal': {
      match.phaseTime -= dt;
      if (match.phaseTime > 0) return;
      resetForKickoff(state);
      if (match.clock <= 0) endMatch(state);
      else startCountdown(state);
      return;
    }
    case 'ended':
      return;
  }
};
