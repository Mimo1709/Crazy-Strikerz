import type { MatchState } from '../state.ts';

/** Runs the match clock down. Returns true on the tick the time runs out. */
export const tickClock = (match: MatchState, dt: number): boolean => {
  if (match.clock <= 0) return false;
  match.clock = Math.max(0, match.clock - dt);
  return match.clock === 0;
};

/** 125.3 seconds → "2:06" (rounded up, so "0:00" only shows when time is really over). */
export const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
};
