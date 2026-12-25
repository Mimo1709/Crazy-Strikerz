import { BALL, GOAL, ULTI } from '../constants.ts';
import { halfLength } from '../physics/field.ts';
import { predictBallPath } from '../player/trajectory.ts';
import type { GameEvent, GameState, PlayerId, PlayerState } from '../state.ts';

export type GaugeAction = keyof typeof ULTI.gains;

/** The gauge fills slower when there are more players per team (3v3), since there are more actions. */
export const modeFactor = (state: GameState): number => {
  const teamSize = Math.max(
    ...([0, 1] as const).map((t) => state.players.filter((p) => p.team === t).length),
  );
  return ULTI.modeFactor[teamSize] ?? 1;
};

/** Adds gauge for an action, unless the player has no ulti or is using it. */
export const addGauge = (
  state: GameState,
  player: PlayerState | undefined,
  action: GaugeAction,
  events: GameEvent[],
) => {
  if (!player || !state.ultis || !player.ulti || player.ultiPhase !== 'none') return;
  const before = player.gauge;
  player.gauge = Math.min(ULTI.gaugeMax, before + ULTI.gains[action] * modeFactor(state));
  if (before < ULTI.gaugeMax && player.gauge >= ULTI.gaugeMax)
    events.push({ type: 'gauge-full', playerId: player.id });
};

/** Left alone, would the ball go into the goal this player attacks? (A "shot on target".) */
export const isOnTarget = (state: GameState, kicker: PlayerState): boolean => {
  const goalX = (kicker.team === 0 ? 1 : -1) * halfLength(state.field);
  const { points } = predictBallPath(state.ball.position, state.ball.velocity, state.field, 2.5, 3);
  return points.some(
    (p) =>
      Math.sign(p.x) === Math.sign(goalX) &&
      Math.abs(p.x) - BALL.radius > Math.abs(goalX) &&
      Math.abs(p.z) < GOAL.width / 2 &&
      p.y < GOAL.height,
  );
};

/**
 * Gauge won during the last tick: tackles, shots on target, passes to a teammate and interceptions.
 * `touchedBefore` and `kickedBefore` are the ball's last toucher and last kicker at the start of the tick.
 */
export const chargeGauges = (
  state: GameState,
  touchedBefore: PlayerId | null,
  kickedBefore: PlayerId | null,
) => {
  if (!state.ultis || state.match.phase !== 'playing') return;
  const find = (id: PlayerId | null) => state.players.find((p) => p.id === id);
  const events = state.events;
  for (const event of [...events]) {
    if (event.type === 'stun') addGauge(state, find(event.by), 'tackle', events);
    if (event.type === 'kick' || event.type === 'header') {
      const kicker = find(event.playerId);
      if (kicker && isOnTarget(state, kicker)) addGauge(state, kicker, 'shotOnTarget', events);
    }
  }

  // The ball went from the player who kicked it to someone else: a pass, or an interception.
  const after = state.ball.lastTouchedBy;
  if (!after || !touchedBefore || after === touchedBefore || kickedBefore !== touchedBefore) return;
  const from = find(touchedBefore);
  const to = find(after);
  if (!from || !to) return;
  if (from.team === to.team) addGauge(state, from, 'pass', events);
  else addGauge(state, to, 'interception', events);
};
