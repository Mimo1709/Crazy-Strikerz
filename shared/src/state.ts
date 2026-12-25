import type { Vec3 } from './math/vec3.ts';
import type { StadiumId } from './stadiums.ts';

/** Size of the pitch in metres: x along its length, z across its width. */
export interface FieldSize {
  length: number;
  width: number;
}

/** Team 0 attacks the +x goal, team 1 attacks the -x goal. */
export type Team = 0 | 1;

export type PlayerId = string;

/** The four ultis: two offensive, two defensive. */
export type UltiKind = 'fire-shot' | 'flash-dribble' | 'wall' | 'freeze';

/** The items of the Fiesta mode (see FIESTA). */
export type ItemKind = 'turbo' | 'magnet' | 'bolt' | 'ice' | 'banana';

/** Seconds left of each bonus on a player. */
export interface PlayerEffects {
  turbo: number;
  magnet: number;
}

/** An item box on the pitch; `respawn`: seconds before it comes back (0: there). */
export interface ItemBox {
  position: Vec3;
  respawn: number;
}

/** A trap on the ground: a patch of ice, or a banana peel. */
export interface Hazard {
  kind: 'ice' | 'banana';
  by: PlayerId;
  team: Team;
  position: Vec3;
  timeLeft: number;
}

/** 'windup' is the 0.5 s warning, 'active' the effect itself. */
export type UltiPhase = 'none' | 'windup' | 'active';

export interface PlayerState {
  id: PlayerId;
  team: Team;
  /** Position of the feet. */
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  onGround: boolean;
  stamina: number;
  /** True after emptying the stamina bar, until it recovers enough. */
  exhausted: boolean;
  sprinting: boolean;
  /** Seconds the kick button has been held, or null when not charging. */
  kickCharge: number | null;
  kickCooldown: number;
  /** A kick released slightly too early, waiting for the ball to come within reach. */
  pendingKick: { charge: number; timeLeft: number } | null;
  /** Last aim pitch received, so the trajectory preview matches the real kick. */
  aimPitch: number;
  /** Jump button state of the last tick: holding it does not jump again. */
  jumpHeld: boolean;
  /** Seconds left in the current sliding tackle (0 when not sliding). */
  tackleTime: number;
  tackleCooldown: number;
  /** Tackle button state of the last tick: holding it does not tackle again. */
  tackleHeld: boolean;
  /** Seconds left lying on the grass after being tackled (0 when standing). */
  stunTime: number;
  /** The ulti chosen before the match, or null (1v1, or no ulti). */
  ulti: UltiKind | null;
  /** 0..ULTI.gaugeMax, filled by playing. */
  gauge: number;
  ultiPhase: UltiPhase;
  /** Seconds left in the current ulti phase. */
  ultiTime: number;
  /** Ulti button state of the last tick: holding it does not trigger again. In Fiesta, it uses the item. */
  ultiHeld: boolean;
  /** Fiesta: the item in hand. */
  item: ItemKind | null;
  effects: PlayerEffects;
}

export interface BallState {
  position: Vec3;
  velocity: Vec3;
  onGround: boolean;
  lastTouchedBy: PlayerId | null;
  /** The last player who kicked or headed it (not just touched it): passes and interceptions. */
  lastKickedBy: PlayerId | null;
  /** Seconds left on a Frappe de feu's flames (0 for a normal ball). */
  fireTime: number;
  /** A Frappe de feu on its way: it flies to the spot decided when it left the foot, through everybody. */
  rocket: Rocket | null;
}

/** Where a Frappe de feu ends: in the goal, on a post, or short of the box (see `fireShotChance`). */
export type FireShotOutcome = 'goal' | 'post' | 'short';

/** A Frappe de feu in flight: it follows a curve (quadratic Bézier from `from` to `to` via `control`). */
export interface Rocket {
  by: PlayerId;
  team: Team;
  outcome: FireShotOutcome;
  from: Vec3;
  control: Vec3;
  to: Vec3;
  /** 0..1 along the curve. */
  t: number;
  /** Approximate length of the curve, to fly it at a steady speed. */
  length: number;
}

/** A Dribble éclair in progress: the player runs along a zigzag, the ball glued to the foot. */
export interface Dash {
  playerId: PlayerId;
  /** The corners of the zigzag, from the start to the landing point. */
  points: Vec3[];
  /** Metres run so far along the zigzag. */
  travelled: number;
  /** Index of the leg being run (a new one at each corner). */
  leg: number;
}

export type ClashPhase = 'intro' | 'letters' | 'result';
export type ClashWinner = 'attacker' | 'defender' | 'none';

/**
 * The counter of an offensive ulti: an opponent close by, ulti ready, pressed it during the warning. The game is
 * frozen; both type the same letters as fast as they can (see CLASH).
 */
export interface Clash {
  /** The player whose ulti is being countered. */
  attackerId: PlayerId;
  defenderId: PlayerId;
  phase: ClashPhase;
  /** Seconds since the phase started. */
  time: number;
  /** The letters to type, A to Z, the same for both. */
  letters: string[];
  /** The letter on screen, and seconds since it appeared. */
  index: number;
  letterTime: number;
  /** For each of the two, per letter: the reaction time in seconds, or null for a mistake (wrong key or none). */
  answers: Record<PlayerId, (number | null)[]>;
  /** The letter time at which both had answered: the next letter comes a moment later. */
  settled: number | null;
  /** Known once the letters are over. */
  winner: ClashWinner | null;
}

/** The slow-motion moment everybody watches: an ulti's warning, or a Frappe de feu leaving the foot. */
export interface Cinematic {
  playerId: PlayerId;
  kind: UltiKind;
  /** What the cameras follow: the player during the warning, the ball of a Frappe de feu, a Dribble éclair's dash. */
  focus: 'player' | 'ball' | 'dash';
  /** Game seconds left (in slow motion). */
  timeLeft: number;
}

/** A Mur: a vertical slab standing on the ground from `a` to `b`. */
export interface Wall {
  a: Vec3;
  b: Vec3;
  team: Team;
  timeLeft: number;
}

export type MatchPhase = 'countdown' | 'playing' | 'goal' | 'ended';

export interface MatchState {
  phase: MatchPhase;
  /** Seconds left in the current phase (countdown or goal celebration). */
  phaseTime: number;
  /** Seconds of play left on the clock. */
  clock: number;
  duration: number;
  score: [number, number];
  lastGoal: { team: Team; scorerId: PlayerId | null } | null;
}

export type GameEvent =
  | { type: 'kick'; playerId: PlayerId; power: number; fire?: boolean }
  | { type: 'header'; playerId: PlayerId; power: number }
  | { type: 'tackle'; playerId: PlayerId }
  | { type: 'stun'; playerId: PlayerId; by: PlayerId }
  | { type: 'bounce'; speed: number }
  | { type: 'post'; speed: number }
  | { type: 'countdown'; secondsLeft: number }
  | { type: 'kickoff' }
  | { type: 'goal'; team: Team; scorerId: PlayerId | null }
  | { type: 'end'; winner: Team | null }
  /** The 0.5 s warning before an ulti: everybody sees it coming. */
  | { type: 'ulti-windup'; playerId: PlayerId; kind: UltiKind }
  /** The ulti really starts (telemetry counts these). */
  | { type: 'ulti'; playerId: PlayerId; kind: UltiKind; team: Team }
  /** Tackled during the warning: the ulti is lost, part of the gauge comes back. */
  | { type: 'ulti-cancel'; playerId: PlayerId }
  | { type: 'gauge-full'; playerId: PlayerId }
  /** A Dribble éclair turns a corner of its zigzag. */
  | { type: 'dash-turn'; playerId: PlayerId }
  /** An opponent counters an offensive ulti: the clash starts. */
  | { type: 'clash'; attackerId: PlayerId; defenderId: PlayerId; kind: UltiKind }
  /** A new letter to type. */
  | { type: 'clash-letter'; index: number; letter: string }
  /** One of the two typed (or missed) the letter. */
  | { type: 'clash-hit'; playerId: PlayerId; index: number; correct: boolean }
  | { type: 'clash-result'; winner: ClashWinner; attackerId: PlayerId; defenderId: PlayerId }
  /** The result has been shown: the game goes on. */
  | { type: 'clash-end'; winner: ClashWinner; attackerId: PlayerId; defenderId: PlayerId }
  /** Fiesta: a box was taken, an item used (on somebody, for a bolt), somebody slipped on a trap. */
  | { type: 'item-pickup'; playerId: PlayerId; item: ItemKind }
  | { type: 'item-use'; playerId: PlayerId; item: ItemKind; targetId: PlayerId | null }
  | { type: 'item-hit'; playerId: PlayerId; by: PlayerId; item: ItemKind };

export interface GameState {
  tick: number;
  field: FieldSize;
  players: PlayerState[];
  ball: BallState;
  match: MatchState;
  /** Ultis are on in 2v2 and 3v3; 1v1 is pure football. */
  ultis: boolean;
  /** The Fiesta mode: item boxes and traps, no ulti. */
  fiesta: boolean;
  boxes: ItemBox[];
  hazards: Hazard[];
  /** Where the match is played (looks only). */
  stadium: StadiumId;
  walls: Wall[];
  cinematic: Cinematic | null;
  clash: Clash | null;
  dash: Dash | null;
  /** The seeded random generator of the game (clash letters, Frappe de feu): every computer draws the same. */
  seed: number;
  /** Events produced during the last tick (sounds, effects). Cleared at every step. */
  events: GameEvent[];
}
