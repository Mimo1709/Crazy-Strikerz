import { readFile } from 'node:fs/promises';
import {
  DT,
  TEAM_SIZE,
  ULTI_KINDS,
  type Difficulty,
  type SimulationFile,
  type SimulationResult,
  type Team,
  type UltiBalance,
  type UltiKind,
} from '@crazy-strikerz/shared';
import { MatchHost, type RosterEntry } from '../match-host.ts';
import { Telemetry, type UltiStats } from '../telemetry.ts';

/** The last simulation saved by `npm run simulate`, or null when it never ran. */
export const readSimulation = async (
  file: URL = new URL('../../balance/simulation.json', import.meta.url),
): Promise<SimulationFile | null> => {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as SimulationFile;
  } catch {
    return null;
  }
};

/** A small seeded random generator (mulberry32): the same seed gives the same simulation. */
export const seededRandom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Each team gets different ultis (no duplicate in a team), drawn at random. */
export const drawUltis = (size: number, random: () => number): UltiKind[] => {
  const pool = [...ULTI_KINDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, size);
};

const rate = (part: number, total: number) => (total ? Math.round((1000 * part) / total) / 1000 : 0);

/** Totals of a telemetry as balance figures. */
export const balanceOf = (stats: Record<UltiKind, UltiStats>): Record<UltiKind, UltiBalance> =>
  Object.fromEntries(
    ULTI_KINDS.map((kind) => {
      const s = stats[kind];
      return [
        kind,
        { ...s, winRate: rate(s.wins, s.wins + s.losses), goalRate: rate(s.goalsWithin5s, s.uses) },
      ];
    }),
  ) as Record<UltiKind, UltiBalance>;

/**
 * Plays matches between bots on the server, as fast as the computer can, and measures every ulti with the same
 * telemetry as real matches: how often it is used, how often a goal follows within 5 s, how often its team wins.
 */
export const simulate = ({
  matches,
  mode = '2v2',
  duration = 120,
  difficulty = 'hard',
  seed = 1,
  onMatch,
}: {
  matches: number;
  mode?: SimulationResult['mode'];
  duration?: number;
  difficulty?: Difficulty;
  seed?: number;
  onMatch?: (done: number) => void;
}): SimulationResult => {
  const random = seededRandom(seed);
  const telemetry = new Telemetry(null);
  const size = TEAM_SIZE[mode];
  for (let m = 0; m < matches; m++) {
    const roster: RosterEntry[] = ([0, 1] as Team[]).flatMap((team) =>
      drawUltis(size, random).map((ulti, i) => ({ id: `t${team}b${i}`, team, bot: difficulty, ulti })),
    );
    const host = new MatchHost(roster, duration);
    const watcher = telemetry.match();
    // Countdown and goal celebrations included: a generous bound on the ticks of one match.
    const maxTicks = Math.ceil((duration + 120) / DT);
    for (let tick = 0; tick < maxTicks; tick++) {
      const events = host.tick(DT);
      watcher.observe(host.state, events);
      if (events.some((e) => e.type === 'end')) break;
    }
    onMatch?.(m + 1);
  }
  return { matches, mode, duration, ultis: balanceOf(telemetry.totals()) };
};
