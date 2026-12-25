import { GOAL } from '../constants.ts';
import { halfLength } from '../physics/field.ts';
import type { GameEvent, GameState, PlayerId, Team } from '../state.ts';

/** What one player did in one match. */
export interface PlayerMatchStats {
  goals: number;
  /** The last pass before a teammate's goal. */
  assists: number;
  /** Kicks and headers heading for the goal attacked (on target or close to it). */
  shots: number;
  /** Kicks and headers a teammate touched next. */
  passes: number;
  /** Opponents knocked down by a tackle. */
  tackles: number;
  /** A ball last kicked by an opponent, taken back with a kick or a header. */
  interceptions: number;
  /** Metres run on the pitch. */
  distance: number;
  ultis: number;
}

export interface PlayerReport {
  id: PlayerId;
  team: Team;
  stats: PlayerMatchStats;
  /** The MVP score (see `mvpScore`). */
  score: number;
}

/** The end of a match: every player's statistics, and the MVP (null when nobody did anything). */
export interface MatchReport {
  players: PlayerReport[];
  mvp: PlayerId | null;
}

/** How much each action is worth for the MVP. */
export const MVP_POINTS = {
  goals: 10,
  assists: 6,
  shots: 2,
  passes: 1,
  tackles: 3,
  interceptions: 3,
  ultis: 1,
  /** Every 100 metres run. */
  per100m: 1,
  /** A player of the winning team. */
  win: 5,
} as const;

/** A shot aimed this far outside a post still counts as one (a shot on goal that just missed). */
const SHOT_MARGIN = 1.5;
/** A ball reaching the goal line later than this is a clearance, not a shot. */
const SHOT_HORIZON = 3;
/** Moves faster than this in one tick are teleports (kickoff, a dash's landing): not counted as running. */
const MAX_STEP = 1.5;

export const emptyStats = (): PlayerMatchStats => ({
  goals: 0,
  assists: 0,
  shots: 0,
  passes: 0,
  tackles: 0,
  interceptions: 0,
  distance: 0,
  ultis: 0,
});

export const mvpScore = (stats: PlayerMatchStats, won: boolean): number =>
  stats.goals * MVP_POINTS.goals +
  stats.assists * MVP_POINTS.assists +
  stats.shots * MVP_POINTS.shots +
  stats.passes * MVP_POINTS.passes +
  stats.tackles * MVP_POINTS.tackles +
  stats.interceptions * MVP_POINTS.interceptions +
  stats.ultis * MVP_POINTS.ultis +
  Math.floor(stats.distance / 100) * MVP_POINTS.per100m +
  (won ? MVP_POINTS.win : 0);

/** The ball just left `team`'s foot: is it going towards the goal that team attacks? */
export const isShot = (state: GameState, team: Team): boolean => {
  const { position, velocity } = state.ball;
  const side = team === 0 ? 1 : -1;
  if (velocity.x * side <= 0) return false;
  const time = (side * halfLength(state.field) - position.x) / velocity.x;
  if (time < 0 || time > SHOT_HORIZON) return false;
  return Math.abs(position.z + velocity.z * time) <= GOAL.width / 2 + SHOT_MARGIN;
};

/**
 * Follows one match from its states and events, the same way on the server (the statistics saved) and in the
 * game (the end-of-match screen): call `observe` after every step, then `report` at the final whistle.
 */
export class MatchStatsTracker {
  private readonly stats = new Map<PlayerId, PlayerMatchStats>();
  private readonly teams = new Map<PlayerId, Team>();
  private readonly lastPosition = new Map<PlayerId, { x: number; z: number }>();
  /** The last kick or header, and the one before (a pass, then a goal: the assist). */
  private lastKick: { id: PlayerId; team: Team } | null = null;
  private passer: PlayerId | null = null;

  of(id: PlayerId): PlayerMatchStats {
    let stats = this.stats.get(id);
    if (!stats) {
      stats = emptyStats();
      this.stats.set(id, stats);
    }
    return stats;
  }

  observe(state: GameState, events: readonly GameEvent[]): void {
    const playing = state.match.phase === 'playing';
    for (const player of state.players) {
      this.teams.set(player.id, player.team);
      const stats = this.of(player.id);
      const last = this.lastPosition.get(player.id);
      const now = { x: player.position.x, z: player.position.z };
      if (last && playing) {
        const step = Math.hypot(now.x - last.x, now.z - last.z);
        if (step < MAX_STEP) stats.distance += step;
      }
      this.lastPosition.set(player.id, now);
    }
    for (const event of events) this.onEvent(state, event);
  }

  private onEvent(state: GameState, event: GameEvent): void {
    switch (event.type) {
      case 'kick':
      case 'header': {
        const team = this.teams.get(event.playerId);
        if (team === undefined) return;
        const stats = this.of(event.playerId);
        const previous = this.lastKick;
        this.passer = null;
        if (previous && previous.id !== event.playerId) {
          if (previous.team === team) {
            this.of(previous.id).passes += 1;
            this.passer = previous.id;
          } else stats.interceptions += 1;
        }
        if ((event.type === 'kick' && event.fire) || isShot(state, team)) stats.shots += 1;
        this.lastKick = { id: event.playerId, team };
        return;
      }
      case 'stun':
        if (this.teams.has(event.by) && this.teams.get(event.by) !== this.teams.get(event.playerId))
          this.of(event.by).tackles += 1;
        return;
      case 'ulti':
        this.of(event.playerId).ultis += 1;
        return;
      case 'goal': {
        const scorer = event.scorerId;
        // An own goal is nobody's goal.
        if (scorer && this.teams.get(scorer) === event.team) {
          this.of(scorer).goals += 1;
          if (this.passer && this.passer !== scorer && this.teams.get(this.passer) === event.team)
            this.of(this.passer).assists += 1;
        }
        this.lastKick = null;
        this.passer = null;
        return;
      }
      default:
    }
  }

  /** Everybody's statistics and the MVP; `winner` gives the winners their bonus. */
  report(winner: Team | null): MatchReport {
    const players: PlayerReport[] = [...this.teams].map(([id, team]) => {
      const stats = { ...this.of(id), distance: Math.round(this.of(id).distance) };
      return { id, team, stats, score: mvpScore(stats, winner === team) };
    });
    // The best score; on a tie, the most goals, then the winning team.
    const best = [...players].sort(
      (a, b) =>
        b.score - a.score ||
        b.stats.goals - a.stats.goals ||
        Number(b.team === winner) - Number(a.team === winner),
    )[0];
    return { players, mvp: best && best.score > 0 ? best.id : null };
  }
}
