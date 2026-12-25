import {
  BotBrain,
  createGame,
  neutralInput,
  step,
  type Difficulty,
  type GameEvent,
  type GameState,
  type PlayerId,
  type PlayerInput,
  type StadiumId,
  type Team,
  type UltiKind,
} from '@crazy-strikerz/shared';

/**
 * Inputs received ahead of the simulation wait at most this many ticks: after a burst of late packets,
 * the oldest ones are dropped instead of making the player lag behind for the rest of the match.
 */
const MAX_QUEUED_INPUTS = 4;

/** Level of the bot that keeps the seat of a player who lost the connection. */
const STAND_IN_LEVEL: Difficulty = 'normal';

/** One seat of a match: a player, or a bot when `bot` is set. */
export interface RosterEntry {
  id: PlayerId;
  team: Team;
  bot?: Difficulty;
  ulti?: UltiKind;
}

/** What the lobby chose for the match. */
export interface MatchSettings {
  fiesta?: boolean;
  stadium?: StadiumId;
}

/**
 * Hosts one match on the server (1v1 to 3v3), independently of the network library: keeps the players'
 * inputs, runs the bots on their seats, and runs the shared simulation.
 */
export class MatchHost {
  state: GameState;
  /** The input applied at each tick (the last one received stays applied while none arrives). */
  private readonly inputs = new Map<PlayerId, PlayerInput>();
  private readonly queues = new Map<PlayerId, { seq: number; input: PlayerInput }[]>();
  /** Sequence number of the last input applied for each player, sent back in the snapshots. */
  readonly acks = new Map<PlayerId, number>();
  /** Seats played by the computer: the bots of the roster, and the players who lost the connection. */
  private readonly bots = new Map<PlayerId, BotBrain>();
  private seed = 1;

  constructor(
    readonly roster: readonly RosterEntry[],
    readonly duration: number,
    readonly settings: MatchSettings = {},
  ) {
    this.state = this.newGame();
    for (const seat of roster) {
      if (seat.bot) this.bots.set(seat.id, this.newBot(seat.id, seat.bot));
      else this.resetInputs(seat.id);
    }
  }

  /** The players (not the roster bots) whose seat is currently played by a bot. */
  get replaced(): PlayerId[] {
    return this.roster.filter((seat) => !seat.bot && this.bots.has(seat.id)).map((seat) => seat.id);
  }

  /** Inputs are applied one per tick, in the order they were sent (they can arrive in bursts on a bad wifi). */
  setInput(id: PlayerId, input: PlayerInput, seq = 0): void {
    const queue = this.queues.get(id);
    if (!queue || this.bots.has(id)) return;
    queue.push({ seq, input });
    if (queue.length > MAX_QUEUED_INPUTS) queue.shift();
  }

  /** A player lost the connection: a bot plays in their place until they come back. */
  replaceWithBot(id: PlayerId): void {
    const seat = this.roster.find((s) => s.id === id);
    if (!seat || seat.bot || this.bots.has(id)) return;
    this.bots.set(id, this.newBot(id, STAND_IN_LEVEL));
  }

  /** The player is back: they take their seat again, from where the bot left it. */
  giveBack(id: PlayerId): void {
    const seat = this.roster.find((s) => s.id === id);
    if (!seat || seat.bot) return;
    this.bots.delete(id);
    this.resetInputs(id);
  }

  /** Starts a new match with the same seats (the "Rejouer" button). */
  restart(): void {
    this.state = this.newGame();
  }

  tick(dt: number): GameEvent[] {
    for (const [id, queue] of this.queues) {
      const next = queue.shift();
      if (!next || this.bots.has(id)) continue;
      this.inputs.set(id, next.input);
      this.acks.set(id, next.seq);
    }
    const inputs: Record<PlayerId, PlayerInput> = Object.fromEntries(this.inputs);
    for (const [id, bot] of this.bots) inputs[id] = bot.think(this.state, dt);
    step(this.state, inputs, dt);
    return this.state.events;
  }

  private newGame(): GameState {
    return createGame({
      players: this.roster.map(({ id, team, ulti }) => ({ id, team, ulti })),
      duration: this.duration,
      ...this.settings,
      // Different items at every match.
      ...(this.settings.fiesta ? { seed: Math.floor(Math.random() * 2 ** 31) } : {}),
    });
  }

  private newBot(id: PlayerId, difficulty: Difficulty): BotBrain {
    return new BotBrain(id, difficulty, this.seed++);
  }

  private resetInputs(id: PlayerId): void {
    this.inputs.set(id, neutralInput());
    this.queues.set(id, []);
    this.acks.set(id, this.acks.get(id) ?? 0);
  }
}
