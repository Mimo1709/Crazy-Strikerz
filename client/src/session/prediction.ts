import {
  add,
  clone,
  DT,
  length,
  lerp,
  scale,
  stepPlayer,
  motionOf,
  timeScale,
  sub,
  vec3,
  type BallState,
  type FieldSize,
  type InputMessage,
  type MatchPhase,
  type Motion,
  type PlayerId,
  type PlayerInput,
  type PlayerState,
  type SnapshotMessage,
  type Vec3,
  type Wall,
} from '@crazy-strikerz/shared';

/** A gap bigger than this (kick-off, knocked back by a tackle) is applied at once instead of smoothed. */
const SNAP_DISTANCE = 2;
/** How fast a small gap with the server fades out (per second). */
const SMOOTHING = 10;
/** About 2 s of inputs: the server has answered long before. */
const MAX_HISTORY = 120;

/**
 * Moves the local player right away instead of waiting for the server: the same `stepPlayer` as the server
 * runs on the last server state plus the inputs the server has not applied yet. When the server disagrees
 * (an opponent's tackle, a bump), the gap is closed smoothly.
 */
export class LocalPredictor {
  /** The local player as the server will see it once it has applied every input sent so far. */
  player: PlayerState | null = null;
  private previousPosition = vec3();
  /** Visual offset left by the last correction, fading out. */
  private correction = vec3();
  private history: { seq: number; input: PlayerInput }[] = [];
  private seq = 0;
  private phase: MatchPhase = 'countdown';
  private ball: BallState | null = null;
  private field: FieldSize | null = null;
  /** Walls (Mur) stop the local player too, so the prediction must know them. */
  private walls: Wall[] = [];
  /** Slow motion during an ulti's cinematic: the local player slows down like everybody else. */
  private scale = 1;
  /** A Gel blizzard, a turbo or a patch of ice change how the local player moves. */
  private motion: Motion = { speed: 1, grip: 1 };
  /**
   * The server moves the local player itself (a clash freezes everybody, a Dribble éclair runs its zigzag):
   * no prediction then, the player is drawn like the others.
   */
  serverDriven = false;

  constructor(private readonly playerId: PlayerId) {}

  /** One fixed tick of the local player. Returns the input to send to the server, numbered. */
  tick(input: PlayerInput): InputMessage {
    this.seq += 1;
    this.history.push({ seq: this.seq, input });
    if (this.history.length > MAX_HISTORY) this.history.shift();
    if (this.player && this.ball && this.field && !this.serverDriven) {
      this.previousPosition = clone(this.player.position);
      // The ball is only read here (can I kick it?): the server decides what really happens to it.
      stepPlayer(
        this.player,
        input,
        this.phase,
        structuredClone(this.ball),
        this.field,
        this.walls,
        DT * this.scale,
        [],
        this.motion,
      );
    }
    return { ...input, seq: this.seq };
  }

  /** A new server state: start again from it and replay the inputs it has not applied yet. */
  reconcile(snapshot: SnapshotMessage): void {
    const server = snapshot.players.find((p) => p.id === this.playerId);
    if (!server) {
      this.player = null;
      return;
    }
    const ack = snapshot.acks[this.playerId] ?? 0;
    this.history = this.history.filter((entry) => entry.seq > ack);
    this.phase = snapshot.match.phase;
    this.ball = snapshot.ball;
    this.field = snapshot.field;
    this.walls = snapshot.walls;
    this.scale = timeScale(snapshot);
    this.motion = motionOf(snapshot, server);
    this.serverDriven = snapshot.clash !== null || snapshot.dash?.playerId === this.playerId;

    const player = structuredClone(server);
    let previous = clone(player.position);
    for (const { input } of this.serverDriven ? [] : this.history) {
      previous = clone(player.position);
      stepPlayer(
        player,
        input,
        this.phase,
        structuredClone(this.ball),
        snapshot.field,
        this.walls,
        DT * this.scale,
        [],
        this.motion,
      );
    }

    const before = this.player;
    this.player = player;
    const gap = before ? sub(before.position, player.position) : vec3();
    const correction = add(this.correction, gap);
    if (!before || length(correction) > SNAP_DISTANCE) {
      this.correction = vec3();
      this.previousPosition = previous;
    } else {
      // Shifting both keeps the drawn player exactly where it was: the gap then fades out.
      this.correction = correction;
      this.previousPosition = sub(this.previousPosition, gap);
    }
  }

  /** Where to draw the local player, `alpha` (0..1) of the way into the current tick. */
  position(alpha: number): Vec3 | null {
    if (!this.player) return null;
    return add(lerp(this.previousPosition, this.player.position, alpha), this.correction);
  }

  /** Called every frame: the leftover correction fades out. */
  smooth(seconds: number): void {
    this.correction = scale(this.correction, Math.exp(-SMOOTHING * seconds));
  }

  reset(): void {
    this.player = null;
    this.ball = null;
    this.history = [];
    this.correction = vec3();
  }
}
