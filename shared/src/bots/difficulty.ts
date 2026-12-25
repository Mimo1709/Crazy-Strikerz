export type Difficulty = 'easy' | 'normal' | 'hard';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

export interface BotSkill {
  /**
   * Seconds between two decisions: a slow bot reacts late to what happens.
   * Below ~0.25 s the bot changes its mind too often and plays worse (measured with bot-vs-bot matches).
   */
  reactionTime: number;
  /** Max error on the shot direction (radians). */
  aimError: number;
  /** Fraction of the full running speed the bot uses. */
  speed: number;
  sprints: boolean;
  /** Chance to go for a tackle when an opponent has the ball nearby (rolled at most every 2 s). */
  tackleChance: number;
  /** Max error on the shot power (fraction of a full charge). */
  powerError: number;
  /** Whether the bot jumps to head lofted balls. */
  headers: boolean;
  /** Max distance to the goal from which the bot shoots; further away, it dribbles forward. */
  shootRange: number;
  /**
   * Watches every tick for an opponent with the ball (or charging a shot) within sliding range,
   * and slides at where they will be. Without it, the bot rolls `tackleChance` every 2 s.
   */
  smartTackles: boolean;
  /** Gets goal-side of an opponent who has the ball anywhere on the pitch, not only in its own half. */
  pressHigh: boolean;
  /** Aims at the part of the goal the opponent covers the least. */
  pickCorner: boolean;
  /** In 2v2 and 3v3, passes to a free teammate further forward when pressed or far from the goal. */
  passes: boolean;
  /** In a clash: the quickest reaction to a letter (seconds), how much slower it can be, and the chance of a typo. */
  clashReaction: number;
  clashSpread: number;
  clashMistake: number;
  /** Chance to counter an opponent's offensive ulti announced right next to the bot. */
  counterChance: number;
}

export const BOT_SKILLS: Record<Difficulty, BotSkill> = {
  easy: {
    reactionTime: 0.6,
    aimError: 0.35,
    speed: 0.65,
    sprints: false,
    tackleChance: 0.15,
    powerError: 0.45,
    headers: false,
    shootRange: 14,
    smartTackles: false,
    pressHigh: false,
    pickCorner: false,
    passes: false,
    clashReaction: 0.7,
    clashSpread: 0.4,
    clashMistake: 0.2,
    counterChance: 0.35,
  },
  normal: {
    reactionTime: 0.3,
    aimError: 0.15,
    speed: 0.85,
    sprints: true,
    tackleChance: 0.35,
    powerError: 0.2,
    headers: true,
    shootRange: 17,
    smartTackles: false,
    pressHigh: false,
    pickCorner: false,
    passes: true,
    clashReaction: 0.48,
    clashSpread: 0.22,
    clashMistake: 0.08,
    counterChance: 0.7,
  },
  hard: {
    reactionTime: 0.25,
    aimError: 0.04,
    speed: 1,
    sprints: true,
    tackleChance: 0.6,
    powerError: 0.05,
    headers: true,
    shootRange: 21,
    smartTackles: true,
    pressHigh: true,
    pickCorner: true,
    passes: true,
    clashReaction: 0.32,
    clashSpread: 0.12,
    clashMistake: 0.03,
    counterChance: 0.95,
  },
};
