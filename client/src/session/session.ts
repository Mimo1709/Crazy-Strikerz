import {
  clone,
  type GameEvent,
  type GameState,
  type PlayerId,
  type PlayerInput,
  type Vec3,
} from '@crazy-strikerz/shared';

/** Positions at the previous tick, used to draw smooth movement between two ticks. */
export interface Snapshot {
  ball: Vec3;
  players: ReadonlyMap<PlayerId, Vec3>;
}

export const snapshotOf = (state: GameState): Snapshot => ({
  ball: clone(state.ball.position),
  players: new Map<PlayerId, Vec3>(state.players.map((p) => [p.id, clone(p.position)])),
});

/**
 * What the rest of the client talks to. A LocalSession runs the game in the browser (against bots);
 * a NetworkSession gets the same state from the server (LAN or online). Nothing else changes.
 */
export interface Session {
  readonly kind: 'local' | 'network';
  readonly localPlayerId: PlayerId;
  readonly state: GameState;
  readonly previous: Snapshot;
  /** 0..1: how far we are between the previous tick and the current one. */
  readonly alpha: number;
  /** 'lobby' while a private party is in its lobby, before its match starts. */
  readonly status: 'lobby' | 'playing';
  /** Round trip to the server in ms, or null when there is no server. */
  readonly ping: number | null;
  setInput(input: PlayerInput): void;
  /** Advances by the time elapsed since the last frame; returns the events of the ticks that ran. */
  update(frameSeconds: number): GameEvent[];
  /** Only a local match can really pause: online, the match goes on. */
  setPaused(paused: boolean): void;
  restart(): void;
  dispose(): void;
}
