import {
  clone,
  lerp,
  type GameEvent,
  type GameState,
  type PlayerId,
  type Vec3,
} from '@crazy-strikerz/shared';

/** What was on screen at one moment of the match. */
export interface ReplayFrame {
  time: number;
  state: GameState;
  players: Map<PlayerId, Vec3>;
  ball: Vec3;
  events: GameEvent[];
}

/** Seconds of play kept, enough for the build-up of a goal. */
const MEMORY = 6;
/** The replay goes from this long before the goal to this long after. */
const BEFORE = 2.6;
const AFTER = 0.45;
/** The slow motion: from this long before the goal, at this speed. */
const SLOW_FROM = 0.85;
const SLOW_SPEED = 0.38;

/** How long the replay lasts on screen (it must fit in the pause after a goal, see MATCH.goalCelebration). */
export const REPLAY_SECONDS = BEFORE - SLOW_FROM + (SLOW_FROM + AFTER) / SLOW_SPEED;

/** Only what changes during play is copied, by hand: a full copy at every image would make the game stutter. */
const copyState = (state: GameState): GameState => ({
  ...state,
  events: [],
  players: state.players.map((p) => ({
    ...p,
    position: { ...p.position },
    velocity: { ...p.velocity },
    effects: { ...p.effects },
  })),
  ball: { ...state.ball, position: { ...state.ball.position }, velocity: { ...state.ball.velocity } },
  boxes: state.boxes.map((b) => ({ ...b })),
  hazards: state.hazards.map((x) => ({ ...x })),
  match: { ...state.match, score: [state.match.score[0], state.match.score[1]] },
});

/** Where the replay is after `elapsed` seconds, relative to the goal: normal speed, then slow motion. */
export const replayMoment = (elapsed: number): { at: number; slow: boolean } => {
  const normal = BEFORE - SLOW_FROM;
  return elapsed < normal
    ? { at: elapsed - BEFORE, slow: false }
    : { at: -SLOW_FROM + (elapsed - normal) * SLOW_SPEED, slow: true };
};

/**
 * Films the match: the last seconds stay in memory, and after a goal they are played again, the end in slow motion.
 * It only uses what was drawn on this computer, so it works the same against bots and online.
 */
export class ReplayRecorder {
  private frames: ReplayFrame[] = [];
  private pending: GameEvent[] = [];
  private goalAt: number | null = null;
  private elapsed: number | null = null;
  private lastAt = 0;
  private skipped = false;

  /** `state` is copied: the game goes on changing it. */
  record(
    time: number,
    state: GameState,
    players: ReadonlyMap<PlayerId, Vec3>,
    ball: Vec3,
    events: readonly GameEvent[],
  ): void {
    // Once the goal and what follows are filmed, nothing more until the next kick-off.
    if (this.goalAt !== null && time > this.goalAt + AFTER + 0.2) return;
    // 30 images per second are plenty (they are blended when played), but never lose an event.
    this.pending.push(...events);
    const last = this.frames[this.frames.length - 1];
    if (last && time - last.time < 1 / 31 && this.goalAt !== time) return;
    this.frames.push({
      time,
      state: copyState(state),
      players: new Map([...players].map(([id, at]) => [id, clone(at)])),
      ball: clone(ball),
      events: this.pending,
    });
    this.pending = [];
    const oldest = time - MEMORY;
    let drop = 0;
    while (drop < this.frames.length && this.frames[drop]!.time < oldest) drop += 1;
    if (drop) this.frames.splice(0, drop);
  }

  goal(time: number): void {
    this.goalAt = time;
    this.elapsed = null;
    this.skipped = false;
  }

  /** A new kick-off (or another match): a new film. */
  reset(): void {
    this.frames = [];
    this.pending = [];
    this.goalAt = null;
    this.elapsed = null;
    this.skipped = false;
  }

  get ready(): boolean {
    return this.goalAt !== null && !this.skipped && this.frames.length > 1;
  }

  get playing(): boolean {
    return this.elapsed !== null;
  }

  skip(): void {
    this.skipped = true;
    this.elapsed = null;
  }

  /**
   * Moves the replay forward (it starts at the first call). Returns the frame to draw, with the events reached since
   * the last call, or null once it is over.
   */
  advance(dt: number): (ReplayFrame & { slow: boolean; speed: number }) | null {
    if (!this.ready) return null;
    const starting = this.elapsed === null;
    this.elapsed = starting ? 0 : this.elapsed! + dt;
    if (this.elapsed! >= REPLAY_SECONDS) {
      this.skip();
      return null;
    }
    const { at, slow } = replayMoment(this.elapsed!);
    const time = this.goalAt! + at;
    let next = this.frames.findIndex((f) => f.time > time);
    if (next === -1) next = this.frames.length - 1;
    const to = this.frames[next]!;
    const from = this.frames[Math.max(0, next - 1)]!;
    const span = to.time - from.time;
    const t = span > 0 ? Math.max(0, Math.min(1, (time - from.time) / span)) : 1;
    const events = starting
      ? []
      : this.frames.flatMap((f) => (f.time > this.lastAt && f.time <= time ? f.events : []));
    this.lastAt = time;
    return {
      time,
      state: to.state,
      players: new Map([...to.players].map(([id, end]) => [id, lerp(from.players.get(id) ?? end, end, t)])),
      ball: lerp(from.ball, to.ball, t),
      events,
      slow,
      speed: slow ? SLOW_SPEED : 1,
    };
  }
}
