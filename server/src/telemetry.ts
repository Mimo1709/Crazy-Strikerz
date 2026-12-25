import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TICK_RATE,
  ULTI_KINDS,
  type GameEvent,
  type GameState,
  type Team,
  type UltiKind,
} from '@crazy-strikerz/shared';

/** A goal within this many seconds after an ulti counts as "created" by it. */
export const GOAL_WINDOW = 5;

export interface UltiStats {
  uses: number;
  /** Goals scored by the team of the user within 5 s of the activation. */
  goalsWithin5s: number;
  /** Matches won / lost by a team that used this ulti. */
  wins: number;
  losses: number;
}

/** One line of the telemetry file. */
export type TelemetryRecord =
  | { at: string; type: 'ulti'; kind: UltiKind; team: Team; mode: string }
  | { at: string; type: 'goal-after-ulti'; kind: UltiKind; seconds: number; mode: string }
  | { at: string; type: 'match'; mode: string; winner: Team | null; ultis: Record<Team, UltiKind[]> };

const emptyStats = (): Record<UltiKind, UltiStats> =>
  Object.fromEntries(ULTI_KINDS.map((k) => [k, { uses: 0, goalsWithin5s: 0, wins: 0, losses: 0 }])) as Record<
    UltiKind,
    UltiStats
  >;

/**
 * Records every ulti used on the server, to balance them from measured data: how often each one is used,
 * how often a goal follows, and whether the teams using it win. Totals are served at /telemetry, and every
 * event is appended to a JSON-lines file.
 */
export class Telemetry {
  private readonly stats = emptyStats();
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string | null) {}

  /** Follows one match: call `observe` after every tick. */
  match(): MatchTelemetry {
    return new MatchTelemetry(this);
  }

  /** The raw totals of every ulti. */
  totals(): Record<UltiKind, UltiStats> {
    return Object.fromEntries(ULTI_KINDS.map((k) => [k, { ...this.stats[k] }])) as Record<
      UltiKind,
      UltiStats
    >;
  }

  summary(): Record<UltiKind, UltiStats & { goalRate: number }> {
    return Object.fromEntries(
      ULTI_KINDS.map((kind) => {
        const s = this.stats[kind];
        return [kind, { ...s, goalRate: s.uses ? Math.round((100 * s.goalsWithin5s) / s.uses) / 100 : 0 }];
      }),
    ) as Record<UltiKind, UltiStats & { goalRate: number }>;
  }

  /** @internal */
  add(record: TelemetryRecord): void {
    if (record.type === 'ulti') this.stats[record.kind].uses += 1;
    if (record.type === 'goal-after-ulti') this.stats[record.kind].goalsWithin5s += 1;
    if (record.type === 'match' && record.winner !== null) {
      for (const kind of new Set(record.ultis[record.winner])) this.stats[kind].wins += 1;
      for (const kind of new Set(record.ultis[record.winner === 0 ? 1 : 0])) this.stats[kind].losses += 1;
    }
    const file = this.file;
    if (!file) return;
    // Written one after the other, never blocking the game loop.
    this.writing = this.writing
      .then(() => mkdir(dirname(file), { recursive: true }))
      .then(() => appendFile(file, `${JSON.stringify(record)}\n`))
      .catch(() => undefined);
  }

  /** Waits for the file to be written (tests). */
  flush(): Promise<void> {
    return this.writing;
  }
}

/** The ultis of one match, to link them to the goals that follow and to the result. */
export class MatchTelemetry {
  private recent: { kind: UltiKind; team: Team; tick: number }[] = [];
  private used: Record<Team, UltiKind[]> = { 0: [], 1: [] };

  constructor(private readonly telemetry: Telemetry) {}

  observe(state: GameState, events: readonly GameEvent[]): void {
    const at = new Date().toISOString();
    const mode = `${Math.max(...([0, 1] as const).map((t) => state.players.filter((p) => p.team === t).length))}v`;
    for (const event of events) {
      if (event.type === 'ulti') {
        this.recent.push({ kind: event.kind, team: event.team, tick: state.tick });
        this.used[event.team].push(event.kind);
        this.telemetry.add({ at, type: 'ulti', kind: event.kind, team: event.team, mode });
      } else if (event.type === 'goal') {
        const window = GOAL_WINDOW * TICK_RATE;
        for (const ulti of this.recent.filter((u) => u.team === event.team && state.tick - u.tick <= window))
          this.telemetry.add({
            at,
            type: 'goal-after-ulti',
            kind: ulti.kind,
            seconds: Math.round(((state.tick - ulti.tick) / TICK_RATE) * 10) / 10,
            mode,
          });
        this.recent = [];
      } else if (event.type === 'end') {
        this.telemetry.add({ at, type: 'match', mode, winner: event.winner, ultis: this.used });
        this.used = { 0: [], 1: [] };
      }
    }
  }
}

/** Shared by every room of the server. TELEMETRY_FILE chooses the file (default: server/telemetry/ultis.jsonl). */
export const telemetry = new Telemetry(
  process.env.TELEMETRY_FILE ?? fileURLToPath(new URL('../telemetry/ultis.jsonl', import.meta.url)),
);
