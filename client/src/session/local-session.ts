import {
  BotBrain,
  createGame,
  DT,
  MatchStatsTracker,
  neutralInput,
  step,
  TEAM_SIZE,
  ULTI,
  ULTI_KINDS,
  type Difficulty,
  type GameEvent,
  type GameState,
  type Mode,
  type PlayerId,
  type PlayerInput,
  type StadiumId,
  type Team,
  type UltiKind,
} from '@crazy-strikerz/shared';
import { snapshotOf, type Session, type Snapshot } from './session.ts';

/**
 * TEST ONLY, to try the clash: against hard bots in 2v2/3v3 (solo only, never online), the player and ONE opponent
 * bot (given the Dribble éclair, an offensive ulti) always have their ulti ready; the others play normally.
 * Set to false (or remove) before the defence.
 */
const TEST_CLASH = false;

/** A frame longer than this (tab in background, breakpoint) is not caught up tick by tick. */
const MAX_FRAME = 0.25;

export interface LocalMatchOptions {
  duration: number;
  difficulty: Difficulty;
  mode: Mode;
  /** The player's ulti (2v2 and 3v3). */
  ulti: UltiKind;
  /** Items instead of ultis. */
  fiesta?: boolean;
  stadium?: StadiumId;
}

/**
 * A match against bots (1v1, 2v2 or 3v3, the player's teammates being bots too), run entirely in the browser
 * at a fixed 60 ticks per second whatever the frame rate.
 */
export class LocalSession implements Session {
  readonly kind = 'local';
  readonly localPlayerId: PlayerId = 'local';
  readonly status = 'playing';
  readonly ping = null;
  state: GameState;
  previous: Snapshot;
  alpha = 0;
  private bots: BotBrain[];
  private input: PlayerInput = neutralInput();
  private accumulator = 0;
  private paused = false;

  /** The statistics of the match (the end-of-match summary and its MVP). */
  stats = new MatchStatsTracker();

  constructor(private readonly options: LocalMatchOptions) {
    this.state = this.newGame();
    this.previous = snapshotOf(this.state);
    this.bots = this.newBots();
  }

  setInput(input: PlayerInput): void {
    this.input = input;
  }

  update(frameSeconds: number): GameEvent[] {
    const events: GameEvent[] = [];
    if (this.paused) return events;
    this.accumulator += Math.min(frameSeconds, MAX_FRAME);
    while (this.accumulator >= DT) {
      this.previous = snapshotOf(this.state);
      const inputs: Record<PlayerId, PlayerInput> = { [this.localPlayerId]: this.input };
      for (const bot of this.bots) inputs[bot.playerId] = bot.think(this.state, DT);
      if (this.testing) this.refillTestGauges();
      step(this.state, inputs);
      this.stats.observe(this.state, this.state.events);
      events.push(...this.state.events);
      this.accumulator -= DT;
    }
    this.alpha = this.accumulator / DT;
    return events;
  }

  /** TEST ONLY: against hard bots, in 2v2 and 3v3. */
  private get testing(): boolean {
    return TEST_CLASH && this.options.difficulty === 'hard' && this.options.mode !== '1v1';
  }

  /** TEST ONLY: the player and the first opponent bot get a full gauge again whenever they have no ulti running. */
  private refillTestGauges(): void {
    const me = this.state.players.find((p) => p.id === this.localPlayerId);
    const bot = this.state.players.find((p) => p.team !== me?.team && p.ulti);
    for (const player of [me, bot])
      if (player?.ulti && player.ultiPhase === 'none') player.gauge = ULTI.gaugeMax;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  restart(): void {
    this.state = this.newGame();
    this.stats = new MatchStatsTracker();
    this.previous = snapshotOf(this.state);
    this.bots = this.newBots();
    this.accumulator = 0;
    this.paused = false;
  }

  dispose(): void {}

  private newGame(): GameState {
    const size = TEAM_SIZE[this.options.mode];
    // Bots get the ultis in turn, so each team mixes offensive and defensive ones.
    let next = Math.floor(Math.random() * ULTI_KINDS.length);
    const seat = (team: Team, name: string) =>
      Array.from({ length: size }, (_, i) => ({
        id: `${name}-${i + 1}`,
        team,
        ulti: ULTI_KINDS[next++ % ULTI_KINDS.length],
      }));
    const opponents = seat(1, 'bot');
    // TEST ONLY: the bot that always has its ulti ready gets an offensive one, the kind a clash counters.
    if (this.testing && opponents[0]) opponents[0].ulti = 'flash-dribble';
    return createGame({
      // The player is on team 0 with bot teammates; every seat of team 1 is a bot.
      players: [
        { id: this.localPlayerId, team: 0, ulti: this.options.ulti },
        ...seat(0, 'ally').slice(1),
        ...opponents,
      ],
      duration: this.options.duration,
      fiesta: this.options.fiesta ?? false,
      stadium: this.options.stadium ?? 'classic',
      seed: Math.floor(Math.random() * 2 ** 31),
    });
  }

  private newBots(): BotBrain[] {
    return this.state.players
      .filter((p) => p.id !== this.localPlayerId)
      .map((p) => new BotBrain(p.id, this.options.difficulty, Math.floor(Math.random() * 2 ** 31)));
  }
}
