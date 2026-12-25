import {
  halfLength,
  halfWidth,
  ULTI,
  vec3,
  type GameEvent,
  type GameState,
  type PlayerInput,
  type PlayerState,
} from '@crazy-strikerz/shared';

/** The player's seat in the tutorial, and the training dummy (it never moves on its own). */
export const ME = 'local';
export const DUMMY = 'dummy';

/** The names of the keys of the device in use: "Maj" or "LT", "la souris" or "le stick droit"… */
export type TutorialKey = 'look' | 'move' | 'sprint' | 'jump' | 'kick' | 'tackle' | 'ulti';
export type TutorialKeyName = (key: TutorialKey) => string;

/** What a step sees at each tick. */
export interface TickContext {
  state: GameState;
  me: PlayerState;
  input: PlayerInput;
  events: readonly GameEvent[];
  dt: number;
}

/** Free memory of a step (distance run, seconds sprinted…). */
type Memory = Record<string, number>;

export interface TutorialStep {
  id: string;
  title: string;
  text: (key: TutorialKeyName) => string;
  /** Puts the ball, the player and the dummy where the step needs them (called again to retry). */
  setup?: (state: GameState) => void;
  /**
   * When to set the step up again: the ball rolled away, a shot missed, a tackle missed… Never in the middle of an
   * attempt (the player aiming, running to the ball).
   */
  retry?: (ctx: TickContext, memory: Memory) => boolean;
  /** 0..1, how far the step is done. */
  progress: (ctx: TickContext, memory: Memory) => number;
}

const player = (state: GameState, id: string) => state.players.find((p) => p.id === id)!;

/** Puts a player somewhere, standing still, facing the goal it attacks. */
const place = (p: PlayerState, x: number, z: number) => {
  p.position = vec3(x, 0, z);
  p.velocity = vec3();
  p.yaw = p.team === 0 ? 0 : Math.PI;
  p.stunTime = 0;
  p.tackleTime = 0;
};

const placeBall = (state: GameState, x: number, y: number, z: number, vy = 0) => {
  state.ball.position = vec3(x, y, z);
  state.ball.velocity = vec3(0, vy, 0);
  state.ball.rocket = null;
  state.ball.fireTime = 0;
};

/** Moves the dummy out of the way, near the side line. */
const parkDummy = (state: GameState) =>
  place(player(state, DUMMY), -halfLength(state.field) / 2, halfWidth(state.field) - 3);

/**
 * The ball is lost for this attempt: it stopped (or almost) further than `far` metres from the player, for a
 * moment, or the player kicked it and it was not a success after a few seconds.
 */
const ballGone = (ctx: TickContext, m: Memory, far: number): boolean => {
  const { ball } = ctx.state;
  const away = Math.hypot(ball.position.x - ctx.me.position.x, ball.position.z - ctx.me.position.z);
  const slow = Math.hypot(ball.velocity.x, ball.velocity.z) < 1;
  m.lost = away > far && slow ? (m.lost ?? 0) + ctx.dt : 0;
  if (mine(ctx, 'kick')) m.kickedAt = m.clock ?? 0;
  m.clock = (m.clock ?? 0) + ctx.dt;
  const kickedLongAgo = m.kickedAt !== undefined && m.clock - m.kickedAt > 5 && slow;
  return m.lost > 1.5 || kickedLongAgo;
};

const mine = (ctx: TickContext, type: GameEvent['type']) =>
  ctx.events.some((e) => e.type === type && 'playerId' in e && e.playerId === ME);

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'look',
    title: 'Regarder',
    text: (key) => `Bouge ${key('look')} pour regarder autour de toi.`,
    progress: ({ input }, m) => {
      if (m.yaw !== undefined) m.turned = (m.turned ?? 0) + Math.abs(input.aimYaw - m.yaw);
      m.yaw = input.aimYaw;
      return (m.turned ?? 0) / 3;
    },
  },
  {
    id: 'move',
    title: 'Se déplacer',
    text: (key) => `Déplace-toi avec ${key('move')}.`,
    setup: parkDummy,
    progress: ({ me, dt }, m) => {
      m.run = (m.run ?? 0) + Math.hypot(me.velocity.x, me.velocity.z) * dt;
      return m.run / 12;
    },
  },
  {
    id: 'sprint',
    title: 'Sprinter',
    text: (key) => `Maintiens ${key('sprint')} en courant pour sprinter. Ça consomme l’endurance (en bas).`,
    progress: ({ me, dt }, m) => {
      if (me.sprinting && Math.hypot(me.velocity.x, me.velocity.z) > 3) m.time = (m.time ?? 0) + dt;
      return (m.time ?? 0) / 1.5;
    },
  },
  {
    id: 'jump',
    title: 'Sauter',
    text: (key) =>
      `Appuie sur ${key('jump')} pour sauter : c’est comme ça qu’on intercepte une passe en l’air.`,
    progress: ({ me }) => (me.onGround ? 0 : 1),
  },
  {
    id: 'pass',
    title: 'La passe',
    text: (key) => `Va au ballon et appuie brièvement sur ${key('kick')} : un appui court, c’est une passe.`,
    setup: (state) => {
      const me = player(state, ME);
      placeBall(state, me.position.x + 4, 0.5, me.position.z);
    },
    retry: (ctx, m) => ballGone(ctx, m, 12),
    progress: (ctx) =>
      ctx.events.some((e) => e.type === 'kick' && e.playerId === ME && e.power < 0.55) ? 1 : 0,
  },
  {
    id: 'shot',
    title: 'Le tir',
    text: (key) =>
      `Maintiens ${key('kick')} pour charger, vise la cage et relâche : marque un but ! Viser plus haut fait un lob.`,
    setup: (state) => {
      const x = halfLength(state.field) - 18;
      place(player(state, ME), x, 0);
      placeBall(state, x + 2, 0.5, 0);
      parkDummy(state);
    },
    retry: (ctx, m) => ballGone(ctx, m, 25),
    progress: (ctx) => (ctx.events.some((e) => e.type === 'goal' && e.team === 0) ? 1 : 0),
  },
  {
    id: 'header',
    title: 'La tête',
    text: (key) =>
      `Le ballon tombe : saute avec ${key('jump')} et appuie sur ${key('kick')} quand il arrive sur ta tête !`,
    setup: (state) => {
      const me = player(state, ME);
      placeBall(state, me.position.x + 1.6, 7, me.position.z);
    },
    // The ball fell to the grass without a header: it falls again.
    retry: (ctx, m) => {
      if (ctx.state.ball.position.y < 0.6) m.grounded = (m.grounded ?? 0) + ctx.dt;
      return (m.grounded ?? 0) > 1.2;
    },
    progress: (ctx) => (mine(ctx, 'header') ? 1 : 0),
  },
  {
    id: 'tackle',
    title: 'Le tacle',
    text: (key) => `Le mannequin a le ballon : fonce et appuie sur ${key('tackle')} pour un tacle glissé !`,
    setup: (state) => {
      const me = player(state, ME);
      const x = Math.min(me.position.x, halfLength(state.field) - 14);
      place(me, x, 0);
      place(player(state, DUMMY), x + 8, 0);
      placeBall(state, x + 7.4, 0.5, 0);
    },
    // A tackle that missed: the dummy waits again, the player back in front of it.
    retry: (ctx, m) => {
      if (mine(ctx, 'tackle')) m.tackled = 1;
      if (m.tackled) m.after = (m.after ?? 0) + ctx.dt;
      return (m.after ?? 0) > 1.6;
    },
    progress: (ctx) =>
      ctx.events.some((e) => e.type === 'stun' && e.playerId === DUMMY && e.by === ME) ? 1 : 0,
  },
  {
    id: 'ulti',
    title: 'L’ulti',
    text: (key) =>
      `Ta jauge d’ulti est pleine (elle se remplit en jouant). Près du ballon, appuie sur ${key('ulti')} : Frappe de feu !`,
    setup: (state) => {
      const x = halfLength(state.field) - 22;
      const me = player(state, ME);
      place(me, x, 0);
      me.gauge = ULTI.gaugeMax;
      placeBall(state, x + 1.5, 0.5, 0);
      parkDummy(state);
    },
    // The gauge was used, or the ball went away before the ulti: set up again.
    retry: (ctx, m) => ballGone(ctx, m, 15) || (ctx.me.gauge < 1 && ctx.me.ultiPhase === 'none' && !m.fired),
    progress: (ctx, m) => {
      if (mine(ctx, 'ulti')) m.fired = 1;
      // A moment to see the shot fly before the end.
      if (m.fired) m.after = (m.after ?? 0) + ctx.dt;
      return m.fired ? Math.min(1, 0.6 + (m.after ?? 0) / 4) : 0;
    },
  },
];

/**
 * The interactive tutorial: one step at a time, each one checked by watching the match (the player really runs,
 * shoots, scores…). A step is set up when the ball is in play (not during a kick-off countdown), and set up again
 * when the player needs another try.
 */
export class Tutorial {
  index = 0;
  private memory: Memory = {};
  private needsSetup = true;
  /** Called when a step was set up (the game turns the camera toward the goal). */
  onSetup: (() => void) | null = null;

  constructor(readonly steps: readonly TutorialStep[] = TUTORIAL_STEPS) {}

  get step(): TutorialStep | null {
    return this.steps[this.index] ?? null;
  }

  get done(): boolean {
    return this.index >= this.steps.length;
  }

  /** 0..1 of the current step. */
  progress = 0;

  /** Goes to a step (the next one: "Passer cette étape"), set up from the start. */
  goTo(index: number): void {
    this.index = Math.max(0, Math.min(index, this.steps.length));
    this.memory = {};
    this.progress = 0;
    this.needsSetup = true;
  }

  /** Watches one tick of the match; returns true when a step was just completed. */
  update(ctx: TickContext): boolean {
    const step = this.step;
    if (!step) return false;
    // A step is set up only with the ball in play (not during a kick-off countdown)…
    if (this.needsSetup) {
      if (ctx.state.match.phase !== 'playing') return false;
      step.setup?.(ctx.state);
      this.needsSetup = false;
      if (step.setup) this.onSetup?.();
      return false;
    }
    // …but its events count at any time: a goal is seen on the very tick the celebration starts.
    this.progress = Math.min(1, step.progress(ctx, this.memory));
    if (this.progress >= 1) {
      this.goTo(this.index + 1);
      return true;
    }
    if (ctx.state.match.phase === 'playing' && this.progress === 0 && step.retry?.(ctx, this.memory))
      this.goTo(this.index);
    return false;
  }
}
