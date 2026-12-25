import type { Mode } from '@crazy-strikerz/shared';

/** The estimate is the average of the last matches found, so it follows the hours with more or fewer players. */
const SAMPLES = 10;

/**
 * Matchmaking waiting times, per mode: how long the last quick matches took to fill (seconds).
 * The estimate players see is their average; null until a first match of that mode was found.
 */
export class QueueStats {
  private readonly waits = new Map<Mode, number[]>();

  record(mode: Mode, seconds: number): void {
    const list = [...(this.waits.get(mode) ?? []), seconds].slice(-SAMPLES);
    this.waits.set(mode, list);
  }

  estimate(mode: Mode): number | null {
    const list = this.waits.get(mode);
    if (!list?.length) return null;
    return Math.round(list.reduce((sum, s) => sum + s, 0) / list.length);
  }
}

/** Shared by every room of the server. */
export const queueStats = new QueueStats();
