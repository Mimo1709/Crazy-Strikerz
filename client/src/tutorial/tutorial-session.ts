import {
  createGame,
  DT,
  neutralInput,
  step,
  type GameEvent,
  type GameState,
  type PlayerInput,
} from '@crazy-strikerz/shared';
import { snapshotOf, type Session, type Snapshot } from '../session/session.ts';
import { DUMMY, ME, Tutorial } from './tutorial.ts';

const MAX_FRAME = 0.25;
/** Long enough never to end during the tutorial. */
const TUTORIAL_DURATION = 3600;

/** The tutorial pitch: the player and a training dummy, the ulti on, run in the browser like a match against bots. */
export const tutorialGame = (): GameState =>
  createGame({
    players: [
      { id: ME, team: 0, ulti: 'fire-shot' },
      { id: DUMMY, team: 1 },
    ],
    duration: TUTORIAL_DURATION,
    ultis: true,
  });

/** A match that teaches: the tutorial watches every tick and sets the pitch up for each step. */
export class TutorialSession implements Session {
  readonly kind = 'local';
  readonly localPlayerId = ME;
  readonly status = 'playing';
  readonly ping = null;
  state: GameState = tutorialGame();
  previous: Snapshot = snapshotOf(this.state);
  alpha = 0;
  tutorial = new Tutorial();
  /** Called when a step is completed (a sound, a "Bien joué !"). */
  onStepDone: (() => void) | null = null;
  private input: PlayerInput = neutralInput();
  private accumulator = 0;
  private paused = false;

  setInput(input: PlayerInput): void {
    this.input = input;
  }

  update(frameSeconds: number): GameEvent[] {
    const events: GameEvent[] = [];
    if (this.paused) return events;
    this.accumulator += Math.min(frameSeconds, MAX_FRAME);
    while (this.accumulator >= DT) {
      this.previous = snapshotOf(this.state);
      step(this.state, { [ME]: this.input, [DUMMY]: neutralInput(Math.PI) });
      events.push(...this.state.events);
      const me = this.state.players.find((p) => p.id === ME)!;
      if (
        this.tutorial.update({ state: this.state, me, input: this.input, events: this.state.events, dt: DT })
      ) {
        this.onStepDone?.();
        // The setup of the next step may move the player: drawn from there, not slid across the pitch.
        this.previous = snapshotOf(this.state);
      }
      this.accumulator -= DT;
    }
    this.alpha = this.accumulator / DT;
    return events;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  restart(): void {
    this.state = tutorialGame();
    this.previous = snapshotOf(this.state);
    const onSetup = this.tutorial.onSetup;
    this.tutorial = new Tutorial();
    this.tutorial.onSetup = onSetup;
    this.accumulator = 0;
  }

  dispose(): void {}
}
