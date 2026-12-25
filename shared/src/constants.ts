// Every tunable value of the game lives here, so balancing never means hunting through the code.
// Units: metres, seconds, radians. Axes: x = length of the field, z = width, y = up.

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

export const FIELD = {
  /** Invisible ceiling that keeps the ball inside the arena. */
  ceiling: 20,
  wallRestitution: 0.75,
} as const;

/**
 * Pitch size by players per team: bigger teams need more room to pass and get open.
 * 2v2 is 25 % longer and wider than 1v1 (about 1.5 times the area), 3v3 50 % (about 2.2 times).
 */
export const FIELD_SIZES = {
  1: { length: 50, width: 32 },
  2: { length: 62, width: 40 },
  3: { length: 74, width: 48 },
} as const;

/** Reduced goals: there is no goalkeeper. */
export const GOAL = {
  width: 7,
  height: 2.4,
  depth: 1.8,
  postRadius: 0.12,
  postRestitution: 0.7,
  netRestitution: 0.1,
  /** Fraction of speed the net absorbs per second, so a ball in the goal stays there. */
  netDrag: 4,
} as const;

export const BALL = {
  radius: 0.35,
  gravity: 22,
  /** Fraction of speed lost per second in the air. */
  airDrag: 0.12,
  /** Fraction of horizontal speed lost per second while rolling. */
  rollingDrag: 0.9,
  /** Constant deceleration while rolling (m/s²), so the ball eventually stops. */
  rollingFriction: 1.2,
  groundRestitution: 0.55,
  /** Below this vertical speed (m/s) the ball stops bouncing and rolls. */
  bounceThreshold: 1.2,
  /** Speed (m/s) under which a bounce is too soft to be heard. */
  audibleImpact: 3,
} as const;

export const PLAYER = {
  radius: 0.45,
  height: 1.7,
  walkSpeed: 7,
  sprintSpeed: 10.5,
  groundAcceleration: 45,
  airAcceleration: 12,
  jumpSpeed: 7.5,
  gravity: 22,
  /** How much of the ball's speed toward the player is kept after hitting them (low = easy control). */
  ballRestitution: 0.1,
} as const;

export const STAMINA = {
  max: 100,
  drainPerSecond: 35,
  regenPerSecond: 22,
  /** Once exhausted, sprinting is locked until stamina climbs back to this value. */
  recoverThreshold: 30,
} as const;

export const KICK = {
  /** Max horizontal distance between the player's centre and the ball to kick it. */
  reach: 1.3,
  /** Max height of the ball's centre above the player's feet to kick it with the foot. */
  maxBallHeight: 1.1,
  /** Holding the button longer than this does not add power. */
  maxCharge: 1,
  minPower: 7,
  maxPower: 30,
  /** Even a flat shot lifts the ball slightly so it does not scrape the grass. */
  minPitch: 0.05,
  maxPitch: 1.05,
  cooldown: 0.25,
  /** Releasing slightly too early still kicks if the ball comes within reach during this time. */
  releaseBuffer: 0.2,
} as const;

/** A sliding tackle: no fouls, the opponent is knocked down for a moment. */
export const TACKLE = {
  speed: 14,
  duration: 0.35,
  cooldown: 1.2,
  /** Distance between two players' centres under which a slide knocks the opponent down. */
  reach: 1.3,
  stunDuration: 1.5,
  knockback: 5,
} as const;

/** Jumping while holding the kick button heads the ball where the player looks. */
export const HEADER = {
  /** Height of the centre of the head above the feet. */
  headHeight: 1.42,
  /** Max distance between the head and the ball's centre for a header. */
  reach: 0.95,
  minPower: 9,
  maxPower: 20,
  /** Headers can go down (into the goal) as well as up. */
  minPitch: -0.4,
  maxPitch: 0.7,
} as const;

/**
 * The clash, the counter of an offensive ulti: during its warning, an opponent within `range` metres whose ulti is
 * ready presses it. The game freezes, everybody else is pushed away, and both type the same `letters` letters,
 * each shown `letterTime` seconds. Fewer mistakes wins, then the faster total. The loser falls for `stunFactor`
 * tackles and loses their ulti; the attacker's ulti goes on if they win.
 */
export const CLASH = {
  range: 2,
  /** Everybody else is pushed at least this far from the two. */
  pushRadius: 7,
  /** Seconds of face-off before the first letter. */
  intro: 1.1,
  letters: 5,
  letterTime: 1.5,
  /** Once both answered a letter, the next one comes after this short pause. */
  gap: 0.3,
  /** Seconds showing the winner before the game goes on. */
  result: 1.6,
  stunFactor: 2,
  /** Online, a reaction time sent by the client counts if it is at most this much shorter than the server's. */
  latencyWindow: 0.4,
} as const;

/** Match lengths offered in the menus (seconds). */
export const MATCH_DURATIONS = [60, 180, 300] as const;

export const MATCH = {
  defaultDuration: 180,
  countdown: 3,
  /** Seconds between a goal and the next countdown: the players celebrate, then everybody sees the replay. */
  goalCelebration: 7.6,
  /** The replay starts this long after the goal. */
  replayAfter: 2.4,
} as const;

/**
 * Ultis (2v2 and 3v3 only). The gauge fills by playing, never with time; every ulti is announced for
 * 0.5 s before it starts, has a counter, and never scores on its own: it creates a chance.
 */
export const ULTI = {
  gaugeMax: 100,
  /** Gauge won per action. */
  gains: { pass: 18, interception: 15, tackle: 22, shotOnTarget: 25 },
  /** More players per team means more actions per team: the gauge fills slower in 3v3. */
  modeFactor: { 2: 1, 3: 0.75 } as Record<number, number>,
  /** Seconds of warning before the effect, so opponents can react. */
  windup: 0.5,
  /**
   * Everybody's game goes into slow motion during the warning (and as a Frappe de feu leaves the foot), so every
   * player sees the ulti on their screen. At 1/3 speed, the 0.5 s warning lasts 1.5 s of real time.
   */
  cinematic: { slowdown: 1 / 3, fireShot: 0.35, flightSlowdown: 0.6 },
  /** Share of the gauge given back when the player is tackled during the warning. */
  cancelRefund: 0.5,
  /**
   * Frappe de feu: from up to `reach` metres from the ball, a super shot flies fast and straight to the goal it
   * attacks, through everybody (bowling over the opponents on its way). Its chance to go in grows near the goal:
   * the pitch is cut into six zones from the goal attacked (`chances`, first zone first), and the corners of the
   * last zone (further than `cornerWidth` from the middle) only get `cornerChance`. A miss from the half near the
   * goal hits a post; from the other half, the shot dies `shortOfBox` metres before the box.
   */
  fireShot: {
    reach: 3,
    speed: 45,
    trail: 1.2,
    /** Height of the curve's control point: the shot rises a little on its way. */
    lift: 2.5,
    /** v1.1: lowered near the goal (600 simulated matches: its teams won 60 % of the time in 2v2, 47 % after). */
    chances: [0.9, 0.7, 0.6, 0.4, 0.3, 0.2],
    cornerWidth: 9.5,
    cornerChance: 0.5,
    /** Depth of the box from the goal line, and how far before it a shot from far away dies. */
    box: 4,
    shortOfBox: 3,
    /** Speed left to a shot that dies short. */
    deadSpeed: 4,
    bowl: { radius: 1.4, height: 2.2, stun: 1, knockback: 9 },
  },
  /**
   * Dribble éclair: from up to `reach` metres from the ball, the player zigzags `zigzags` times (`width` metres to
   * each side) and lands `distance` metres ahead, the ball glued to the foot, through everybody and untackleable.
   */
  flashDribble: {
    reach: 3,
    distance: 20,
    zigzags: 3,
    width: 3.5,
    speed: 24,
    /** At each turn (not at the landing), lightning knocks down the opponents this close for `stun` seconds. */
    strike: { radius: 2.8, stun: 0.9, knockback: 7 },
  },
  /**
   * A shield of energy in front of the player: blocks every player, allies included, and sends the ball back
   * harder than it came (`restitution` above 1).
   */
  /** v1.1: longer and wider (its teams won only 36 to 40 % of the simulated matches, 39 to 43 % after). */
  wall: { duration: 5, distance: 3, width: 10, height: 2.6, thickness: 0.5, restitution: 1.25 },
  /** Gel: a blizzard; for `duration` seconds every other player on the pitch (allies too) runs at `slowFactor`. */
  /** v1.1: a little shorter (62 % of wins in 2v2, 56 % after). */
  freeze: { duration: 3.5, slowFactor: 0.4 },
} as const;

/**
 * The Fiesta mode (2v2 and 3v3): item boxes on the pitch, one item in hand at a time, and no ulti at all.
 * Traps last long enough to matter, and never score on their own.
 */
export const FIESTA = {
  box: { radius: 1.2, respawn: 7 },
  /** How often each item comes out of a box (relative). */
  weights: { turbo: 20, magnet: 16, bolt: 12, ice: 16, banana: 22 },
  /** The items a team behind on the score gets more often. */
  comeback: { turbo: true, magnet: false, bolt: true, ice: false, banana: false },
  turbo: { duration: 3.5, speed: 1.45 },
  /** The ball within `range` metres comes to the player's feet, unless they have just shot it faster than `release`. */
  magnet: { duration: 5, range: 10, pull: 34, release: 9 },
  /** Strikes the opponent closest to the ball. */
  bolt: { stun: 1.6 },
  /** A patch of ice ahead, slippery for everybody. */
  ice: { duration: 8, radius: 6, distance: 8, grip: 0.1 },
  /** Dropped behind: the first opponent to step on it slips. */
  banana: { duration: 25, radius: 0.85, behind: 1.3, stun: 1.2, max: 8 },
} as const;
