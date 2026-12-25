import { clamp, TICK_RATE, type GameEvent, type SnapshotMessage } from '@crazy-strikerz/shared';

/**
 * The server state is drawn this far in the past: there is always a next snapshot to move toward,
 * so a packet arriving late on a bad wifi does not freeze the opponent and the ball.
 */
export const INTERPOLATION_DELAY = 0.1;
const DELAY_TICKS = INTERPOLATION_DELAY * TICK_RATE;
/** Further than this from the right delay (tab in background, big lag spike), the clock jumps instead of catching up. */
const RESYNC_TICKS = 30;
/** A snapshot this far behind the last one belongs to a new match. */
const REMATCH_TICKS = 2 * TICK_RATE;
/** How much the clock speeds up or slows down, per tick of drift, to stay at the right delay. */
const CATCH_UP = 0.03;
const MAX_RATE_CHANGE = 0.2;

export interface InterpolatedFrame {
  from: SnapshotMessage;
  to: SnapshotMessage;
  /** 0..1: how far between `from` and `to`. */
  alpha: number;
  /** Events of the snapshots the drawing has just reached. */
  events: GameEvent[];
}

/**
 * Keeps the snapshots received from the server and plays them back at a steady pace,
 * whatever the rhythm at which they arrive.
 */
export class SnapshotBuffer {
  private snapshots: SnapshotMessage[] = [];
  /** The server tick being drawn (fractional). */
  private renderTick: number | null = null;
  private emittedTick = -Infinity;

  get latest(): SnapshotMessage | undefined {
    return this.snapshots[this.snapshots.length - 1];
  }

  push(snapshot: SnapshotMessage): void {
    const latest = this.latest;
    if (latest && snapshot.tick <= latest.tick) {
      // Far back, the ticks started again from 0: a new match (rematch). Otherwise it is just late.
      if (latest.tick - snapshot.tick < REMATCH_TICKS) return;
      this.reset();
    }
    this.snapshots.push(snapshot);
  }

  reset(): void {
    this.snapshots = [];
    this.renderTick = null;
    this.emittedTick = -Infinity;
  }

  /** Moves the drawing forward by the time of a frame. Returns null until the first snapshot. */
  advance(seconds: number): InterpolatedFrame | null {
    const latest = this.latest;
    if (!latest) return null;

    const target = latest.tick - DELAY_TICKS;
    if (this.renderTick === null || Math.abs(target - this.renderTick) > RESYNC_TICKS) {
      this.renderTick = target;
    } else {
      const rate = 1 + clamp((target - this.renderTick) * CATCH_UP, -MAX_RATE_CHANGE, MAX_RATE_CHANGE);
      this.renderTick += seconds * TICK_RATE * rate;
    }
    // Never draw past the last known state: without news, the scene waits.
    this.renderTick = Math.min(this.renderTick, latest.tick);
    const tick = this.renderTick;

    const events: GameEvent[] = [];
    for (const snapshot of this.snapshots) {
      if (snapshot.tick > tick || snapshot.tick <= this.emittedTick) continue;
      events.push(...snapshot.events);
      this.emittedTick = snapshot.tick;
    }

    const next = this.snapshots.findIndex((s) => s.tick > tick);
    if (next === -1) return { from: latest, to: latest, alpha: 1, events };
    if (next === 0) return { from: this.snapshots[0]!, to: this.snapshots[0]!, alpha: 1, events };

    // Snapshots older than the one being left are not needed any more.
    this.snapshots.splice(0, next - 1);
    const [from, to] = [this.snapshots[0]!, this.snapshots[1]!];
    return { from, to, alpha: (tick - from.tick) / (to.tick - from.tick), events };
  }
}
