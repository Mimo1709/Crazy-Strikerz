import { FIESTA, GOAL, PLAYER, TACKLE, ULTI } from '../constants.ts';
import { neutralInput, type PlayerInput } from '../input.ts';
import { clamp, vec3, type Vec3 } from '../math/vec3.ts';
import { halfLength, halfWidth } from '../physics/field.ts';
import { canReachBall } from '../player/kick.ts';
import { isSliding, isStunned } from '../player/tackle.ts';
import { boltTarget } from '../fiesta/fiesta.ts';
import type { Clash, FieldSize, GameState, PlayerId, PlayerState } from '../state.ts';
import { BOT_SKILLS, type BotSkill, type Difficulty } from './difficulty.ts';
import { seededRandom } from './random.ts';
import { findPass, pickChaser, possession, supportSpot, type Pass } from './team-play.ts';
import { canCounter } from '../ultis/clash.ts';
import { canTriggerUlti } from '../ultis/effects.ts';
import { fireShotChance } from '../ultis/fire-shot.ts';
import { isUltiActive } from '../ultis/ulti.ts';

type Plan =
  /** Get behind the ball, on the line toward the opponent's goal. */
  | { kind: 'approach'; target: Vec3 }
  /** Behind the ball and lined up: run through it and shoot. */
  | { kind: 'strike'; shotYaw: number; charge: number; aimPitch: number }
  /** Lined up but too far from the goal: push the ball forward by running into it. */
  | { kind: 'dribble'; shotYaw: number }
  /** The opponent has the ball near our goal: stand between them and the goal, maybe tackle. */
  | { kind: 'defend'; target: Vec3; tackle: boolean };

const TACKLE_ROLL_INTERVAL = 2;
/** A smart bot slides at an opponent closer than this (a slide covers about 5 m, the target runs away). */
const SLIDE_RANGE = 3.5;
/** An opponent this close to the ball has it under control. */
const CONTROL_DISTANCE = 1.8;
/** Spots across the goal mouth a smart bot chooses from (the ball must fit inside the posts). */
const CORNERS = [-1, -0.5, 0, 0.5, 1].map((t) => t * (GOAL.width / 2 - 0.8));
/** A Frappe de feu is so fast that the bot shoots from this much further away. */
const FIRE_EXTRA_RANGE = 10;
/** An opponent closer than this puts the ball carrier under pressure: time to pass. */
const PRESSURE_DISTANCE = 4;

const distXZ = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (from: Vec3, to: Vec3) => Math.atan2(to.z - from.z, to.x - from.x);

const insideField = (field: FieldSize, p: Vec3): Vec3 =>
  vec3(
    clamp(p.x, -halfLength(field) + PLAYER.radius, halfLength(field) - PLAYER.radius),
    0,
    clamp(p.z, -halfWidth(field) + PLAYER.radius, halfWidth(field) - PLAYER.radius),
  );

/**
 * A computer-controlled player. It only produces inputs, exactly like a human would with the keyboard:
 * the game rules treat it like any other player, and it can run on the server as well.
 */
export class BotBrain {
  private readonly skill: BotSkill;
  private readonly random: () => number;
  private plan: Plan = { kind: 'approach', target: vec3() };
  private nextDecision = 0;
  /** Seconds before the bot may consider tackling again, so it does not tackle non-stop. */
  private tackleRollCooldown = 0;
  /** Where in the goal mouth the bot aims, kept until it shoots (re-rolling it every decision makes it dither). */
  private aim: { z: number; yawError: number; powerError: number } | null = null;
  /** The pass the bot is lining up, kept until it kicks. */
  private pass: Pass | null = null;
  /** How the bot answers the letter on screen in a clash: when, and whether it presses a wrong key. */
  private clashAnswer: { index: number; at: number; mistake: boolean } | null = null;
  /** The opponent's ulti the bot already decided whether to counter (one roll per warning). */
  private counterRolled: PlayerId | null = null;
  /** The opponent a Mur is aimed at, kept during the 0.5 s warning. */
  private ultiTarget: PlayerId | null = null;
  /** Fiesta: seconds the bot still looks at its item before using it, and after which it uses it anyway. */
  private itemWait = 0;
  private itemPatience = 0;

  constructor(
    readonly playerId: PlayerId,
    readonly difficulty: Difficulty = 'normal',
    seed = 1,
  ) {
    this.skill = BOT_SKILLS[difficulty];
    this.random = seededRandom(seed);
  }

  think(state: GameState, dt: number): PlayerInput {
    const me = state.players.find((p) => p.id === this.playerId);
    if (!me) return neutralInput();
    if (state.clash) return this.playClash(state.clash, me);
    this.clashAnswer = null;
    const attackYaw = me.team === 0 ? 0 : Math.PI;
    if (state.match.phase !== 'playing' || isStunned(me)) {
      this.nextDecision = 0;
      return neutralInput(attackYaw);
    }

    // The bot only rethinks its plan every `reactionTime` seconds: slower bots react late.
    this.nextDecision -= dt;
    this.tackleRollCooldown = Math.max(0, this.tackleRollCooldown - dt);
    if (this.nextDecision <= 0) {
      this.plan = this.decide(state, me);
      this.nextDecision = this.skill.reactionTime;
    }
    // During an ulti's warning, no tackle: it would turn the bot (and its Mur, Gel or dash) the wrong way.
    if (this.skill.smartTackles && me.ultiPhase !== 'windup') {
      const slide = this.slideAtCarrier(state, me);
      if (slide) return slide;
    }
    const input = this.act(state, me);
    if (state.fiesta) this.useItem(state, me, input, dt);
    else this.useUlti(state, me, input);
    if (this.wantsToCounter(state, me)) input.ulti = true;
    return input;
  }

  /** An opponent right next to the bot announces an offensive ulti: counter it (more often in hard). */
  private wantsToCounter(state: GameState, me: PlayerState): boolean {
    const attacker = state.players.find((p) => canCounter(state, p, me));
    if (!attacker) {
      this.counterRolled = null;
      return false;
    }
    if (this.counterRolled === attacker.id) return false;
    this.counterRolled = attacker.id;
    return this.random() < this.skill.counterChance;
  }

  /**
   * Fiesta: uses the item in hand at a good moment (a turbo to win a race for the ball, a bolt on the ball carrier,
   * ice and bananas in the opponents' way), after the time a human takes to see what came out of the box.
   */
  private useItem(state: GameState, me: PlayerState, input: PlayerInput, dt: number): void {
    if (!me.item) {
      this.itemWait = this.skill.reactionTime + 0.4 + this.random() * 0.8;
      this.itemPatience = 9;
      return;
    }
    this.itemWait -= dt;
    this.itemPatience -= dt;
    if (this.itemWait > 0) return;
    const ball = state.ball.position;
    const mine = distXZ(me.position, ball);
    const opponents = state.players.filter((p) => p.team !== me.team && !isStunned(p));
    const attack = me.team === 0 ? 1 : -1;
    const carried = opponents.some((p) => distXZ(p.position, ball) < CONTROL_DISTANCE);
    let good = false;
    switch (me.item) {
      case 'turbo':
        good = mine > 5 && mine < 18;
        break;
      case 'magnet':
        good = mine > 2 && mine < FIESTA.magnet.range - 1;
        break;
      case 'bolt':
        good = carried && boltTarget(state, me) !== undefined;
        break;
      case 'ice':
        // Under an opponent running at us with the ball, never where the bot itself is about to shoot.
        good = carried && mine > 5 && mine < 13;
        if (good) input.aimYaw = yawTo(me.position, ball);
        break;
      case 'banana':
        // Somebody chasing, or on the way to our own goal.
        good =
          opponents.some(
            (p) => distXZ(p.position, me.position) < 7 && (p.position.x - me.position.x) * attack < -1,
          ) || me.position.x * attack < -halfLength(state.field) * 0.45;
        break;
    }
    input.ulti = good || this.itemPatience <= 0;
  }

  /** Fiesta, empty-handed: a box close by is worth a detour, unless the bot is the one going for the ball. */
  private boxNearby(state: GameState, me: PlayerState): Vec3 | null {
    if (!state.fiesta || me.item) return null;
    const toBall = distXZ(me.position, state.ball.position);
    const box = state.boxes
      .filter((b) => b.respawn === 0)
      .map((b) => ({ at: b.position, distance: distXZ(b.position, me.position) }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (!box) return null;
    const chaser = pickChaser(state, me.team, state.ball.position)?.id === me.id;
    const reach = chaser ? (toBall > 7 ? 3.5 : 0) : toBall < 4 ? 3 : 14;
    return box.distance < reach ? box.at : null;
  }

  /**
   * Triggers the ulti when it creates a chance: Frappe de feu in shooting range, Dribble éclair to get past
   * an opponent, Mur between the ball carrier and our goal, Gel on the ball carrier.
   */
  private useUlti(state: GameState, me: PlayerState, input: PlayerInput): void {
    const kind = me.ulti;
    if (!kind) return;
    const target = state.players.find((p) => p.id === this.ultiTarget);
    // During the warning, keep aiming at the target (the wall and the ice ball go where the bot looks),
    // or at the goal for a Dribble éclair (its zigzag runs where the bot looks).
    const goalAhead = vec3((me.team === 0 ? 1 : -1) * halfLength(state.field), 0, 0);
    if (me.ultiPhase === 'windup' && target) {
      input.aimYaw = yawTo(me.position, this.lead(target));
      return;
    }
    if (me.ultiPhase === 'windup' && kind === 'flash-dribble') {
      input.aimYaw = yawTo(me.position, goalAhead);
      return;
    }
    this.ultiTarget = null;
    if (!canTriggerUlti(state, me)) return;

    const ball = state.ball.position;
    const attack = me.team === 0 ? 1 : -1;
    const nearBall = distXZ(me.position, ball) < 3;
    const opponents = state.players.filter((p) => p.team !== me.team && !isStunned(p));
    const carrier = opponents.find(
      (p) =>
        distXZ(p.position, ball) < CONTROL_DISTANCE && distXZ(p.position, ball) < distXZ(me.position, ball),
    );

    let press = false;
    if (kind === 'fire-shot') {
      // Only where it has a good chance to go in.
      press = nearBall && carrier === undefined && fireShotChance(state, me) >= 0.6;
    } else if (kind === 'flash-dribble') {
      // Somebody stands in the way, ahead of the bot.
      const forward = attack;
      press =
        nearBall &&
        carrier === undefined &&
        opponents.some(
          (p) => distXZ(p.position, me.position) < 8 && (p.position.x - me.position.x) * forward > 0,
        );
      if (press) input.aimYaw = yawTo(me.position, goalAhead);
    } else if (kind === 'freeze') {
      // A blizzard slows everybody else: to catch an attacker near our goal, or to win a race for the ball.
      const ownGoal = vec3(-attack * halfLength(state.field), 0, 0);
      const chasing = carrier !== undefined && distXZ(carrier.position, ownGoal) < 22;
      const racing =
        carrier === undefined &&
        distXZ(me.position, ball) < 10 &&
        opponents.some((p) => distXZ(p.position, ball) < distXZ(me.position, ball) + 3);
      press = chasing || racing;
    } else if (carrier) {
      // Mur: between the carrier and our goal, close enough for the wall to stand in the way.
      const ownGoal = vec3(-attack * halfLength(state.field), 0, 0);
      const distance = distXZ(me.position, carrier.position);
      press =
        distXZ(carrier.position, ownGoal) < 18 &&
        distXZ(me.position, ownGoal) < distXZ(carrier.position, ownGoal) &&
        distance > ULTI.wall.distance &&
        distance < 9;
      if (press) {
        this.ultiTarget = carrier.id;
        input.aimYaw = yawTo(me.position, this.lead(carrier));
      }
    }
    input.ulti = press;
  }

  /**
   * In a clash, types each letter after a reaction time drawn around its level, and now and then hits a wrong key.
   * Hard bots are quick but beatable: a fast human types a letter in about 0.35 s.
   */
  private playClash(clash: Clash, me: PlayerState): PlayerInput {
    const input = neutralInput(me.yaw);
    if (clash.phase !== 'letters' || (clash.attackerId !== me.id && clash.defenderId !== me.id)) return input;
    if (this.clashAnswer?.index !== clash.index)
      this.clashAnswer = {
        index: clash.index,
        at: this.skill.clashReaction + this.random() * this.skill.clashSpread,
        mistake: this.random() < this.skill.clashMistake,
      };
    if (clash.letterTime < this.clashAnswer.at) return input;
    const letter = clash.letters[clash.index]!;
    input.clashKey = this.clashAnswer.mistake ? (letter === 'Q' ? 'W' : 'Q') : letter;
    input.clashTime = clash.letterTime;
    return input;
  }

  /** Where an opponent will be when the wall rises (after the warning). */
  private lead(target: PlayerState): Vec3 {
    const time = ULTI.windup;
    return vec3(
      target.position.x + target.velocity.x * time,
      0,
      target.position.z + target.velocity.z * time,
    );
  }

  /** Slides at an opponent who has the ball and is within range, aiming where they will be. */
  private slideAtCarrier(state: GameState, me: PlayerState): PlayerInput | null {
    if (me.tackleCooldown > 0 || !me.onGround || isSliding(me)) return null;
    const ball = state.ball;
    const myDistance = distXZ(me.position, ball.position);
    for (const opponent of state.players) {
      if (opponent.team === me.team || isStunned(opponent)) continue;
      const theirDistance = distXZ(opponent.position, ball.position);
      const hasBall =
        theirDistance < CONTROL_DISTANCE && (theirDistance < myDistance || opponent.kickCharge !== null);
      const distance = distXZ(me.position, opponent.position);
      if (!hasBall || distance > SLIDE_RANGE) continue;
      const time = distance / TACKLE.speed;
      const target = vec3(
        opponent.position.x + opponent.velocity.x * time,
        0,
        opponent.position.z + opponent.velocity.z * time,
      );
      const input = neutralInput(yawTo(me.position, target));
      input.tackle = true;
      return input;
    }
    return null;
  }

  /** The spot of the goal mouth farthest from the opponents' bodies, seen from the ball. */
  private bestCorner(state: GameState, me: PlayerState, from: Vec3, goalX: number): number {
    const opponents = state.players.filter((p) => p.team !== me.team && !isStunned(p));
    let best = 0;
    let bestClearance = -Infinity;
    for (const z of CORNERS) {
      // How far each opponent stands from the shot line (ignoring those behind the ball).
      const dx = goalX - from.x;
      const dz = z - from.z;
      const length = Math.hypot(dx, dz) || 1;
      const clearance = Math.min(
        Infinity,
        ...opponents.map((p) => {
          const along = ((p.position.x - from.x) * dx + (p.position.z - from.z) * dz) / length;
          if (along < 0) return Infinity;
          return Math.abs(((p.position.x - from.x) * dz - (p.position.z - from.z) * dx) / length);
        }),
      );
      if (clearance > bestClearance + 0.3) {
        best = z;
        bestClearance = clearance;
      }
    }
    return best;
  }

  private decide(state: GameState, me: PlayerState): Plan {
    const ball = state.ball;
    const attack = me.team === 0 ? 1 : -1;
    const ownGoal = vec3(-attack * halfLength(state.field), 0, 0);

    // Aim where the ball will be, not where it is.
    const lead = clamp(distXZ(me.position, ball.position) / PLAYER.walkSpeed, 0, 0.8) * 0.7;
    const predicted = insideField(
      state.field,
      vec3(ball.position.x + ball.velocity.x * lead, 0, ball.position.z + ball.velocity.z * lead),
    );

    const opponents = state.players.filter((p) => p.team !== me.team && !isStunned(p));
    const myDistance = distXZ(me.position, predicted);
    const opponentDistance = Math.min(Infinity, ...opponents.map((p) => distXZ(p.position, ball.position)));
    const ballInOurHalf = Math.sign(ball.position.x) === -attack;

    // An opponent has the ball close to us: go and tackle them (if the bot dares).
    const carrier = opponents.find(
      (p) => distXZ(p.position, ball.position) < 1.6 && distXZ(p.position, me.position) < 3.5,
    );
    if (carrier && this.skill.smartTackles)
      return { kind: 'defend', target: insideField(state.field, carrier.position), tackle: false };
    if (carrier && me.tackleCooldown === 0 && this.tackleRollCooldown === 0) {
      this.tackleRollCooldown = TACKLE_ROLL_INTERVAL;
      if (this.random() < this.skill.tackleChance)
        return { kind: 'defend', target: insideField(state.field, carrier.position), tackle: true };
    }

    const box = this.boxNearby(state, me);
    if (box) return { kind: 'approach', target: { ...box } };

    // Team play: without the ball everybody presses; with it, the carrier's teammates get open for a pass.
    const mates = state.players.filter((p) => p.team === me.team && p.id !== me.id);
    if (mates.length > 0 && possession(state, me.team) === 'ours') {
      const chaser = pickChaser(state, me.team, ball.position);
      if (chaser && chaser.id !== me.id) {
        this.pass = null;
        return { kind: 'approach', target: supportSpot(state, me, chaser) };
      }
    }

    if (opponentDistance + 1 < myDistance && (ballInOurHalf || this.skill.pressHigh)) {
      const back = vec3(ownGoal.x - predicted.x, 0, ownGoal.z - predicted.z);
      const len = Math.hypot(back.x, back.z) || 1;
      // A smart bot stays tight on the ball carrier, ready to slide.
      const gap = this.skill.smartTackles ? 1.4 : 2.2;
      return {
        kind: 'defend',
        target: insideField(
          state.field,
          vec3(predicted.x + (back.x / len) * gap, 0, predicted.z + (back.z / len) * gap),
        ),
        tackle: false,
      };
    }

    // Pick a spot inside the goal mouth, then line up behind the ball toward it.
    if (me.kickCooldown > 0) this.aim = null;
    this.aim ??= {
      z: (this.random() * 2 - 1) * (GOAL.width / 2 - 0.8),
      yawError: (this.random() * 2 - 1) * this.skill.aimError,
      powerError: (this.random() * 2 - 1) * this.skill.powerError,
    };
    // A smart bot follows the opponent's moves until it starts its strike.
    if (this.skill.pickCorner && this.plan.kind !== 'strike')
      this.aim.z = this.bestCorner(state, me, predicted, attack * halfLength(state.field));
    const goal = vec3(attack * halfLength(state.field), 0, this.aim.z);
    const striking = this.plan.kind === 'strike';

    // Under pressure or far from the goal, a free teammate further forward gets the ball.
    if (me.kickCooldown > 0) this.pass = null;
    // With a Frappe de feu ready, the bot shoots itself, from further away.
    const fire = isUltiActive(me, 'fire-shot');
    if (fire) this.pass = null;
    if (mates.length > 0 && this.skill.passes && !striking && !fire) {
      const pressed = opponents.some((p) => distXZ(p.position, me.position) < PRESSURE_DISTANCE);
      this.pass = pressed || distXZ(predicted, goal) > this.skill.shootRange ? findPass(state, me) : null;
    }
    const spot = this.pass?.spot ?? goal;
    const shot = vec3(spot.x - predicted.x, 0, spot.z - predicted.z);
    const shotLength = Math.hypot(shot.x, shot.z) || 1;
    const dir = vec3(shot.x / shotLength, 0, shot.z / shotLength);

    const toBallX = (predicted.x - me.position.x) / (myDistance || 1);
    const toBallZ = (predicted.z - me.position.z) / (myDistance || 1);
    const alignment = toBallX * dir.x + toBallZ * dir.z;
    // Once a strike has started, the bot commits to it as long as it stays roughly lined up.
    const linedUp = alignment > (striking ? 0.2 : 0.75);

    if (linedUp && myDistance < (striking ? 5 : 4)) {
      if (striking) return this.plan;
      if (this.pass)
        return {
          kind: 'strike',
          shotYaw: Math.atan2(dir.z, dir.x) + this.aim.yawError / 2,
          charge: clamp(this.pass.charge + this.aim.powerError / 4, 0, 1),
          aimPitch: 0,
        };
      const range = this.skill.shootRange + (fire ? FIRE_EXTRA_RANGE : 0);
      if (shotLength > range) return { kind: 'dribble', shotYaw: Math.atan2(dir.z, dir.x) };
      return {
        kind: 'strike',
        shotYaw: Math.atan2(dir.z, dir.x) + this.aim.yawError,
        charge: fire ? 1 : clamp(shotLength / 28 + this.aim.powerError, 0.2, 1),
        aimPitch: fire ? 0.06 : shotLength > 22 ? 0.25 : 0.12,
      };
    }

    // In front of the ball: go around it instead of pushing it toward our own goal.
    const inFront = (me.position.x - predicted.x) * dir.x + (me.position.z - predicted.z) * dir.z > -0.3;
    if (inFront) {
      const side =
        (me.position.z - predicted.z) * dir.x - (me.position.x - predicted.x) * dir.z >= 0 ? 1 : -1;
      const around = vec3(
        predicted.x - dir.x * 1.6 - dir.z * 1.6 * side,
        0,
        predicted.z - dir.z * 1.6 + dir.x * 1.6 * side,
      );
      return { kind: 'approach', target: insideField(state.field, around) };
    }
    return {
      kind: 'approach',
      target: insideField(state.field, vec3(predicted.x - dir.x * 0.9, 0, predicted.z - dir.z * 0.9)),
    };
  }

  private act(state: GameState, me: PlayerState): PlayerInput {
    const input = neutralInput(me.yaw);
    const ball = state.ball;
    const plan = this.plan;

    if (plan.kind === 'strike' || plan.kind === 'dribble') {
      input.aimYaw = plan.shotYaw;
      // Look at the goal but run at the ball: strafe toward it relative to the shot direction.
      const toBall = Math.atan2(ball.position.z - me.position.z, ball.position.x - me.position.x);
      input.moveZ = Math.cos(toBall - plan.shotYaw) * this.skill.speed;
      input.moveX = Math.sin(toBall - plan.shotYaw) * this.skill.speed;
    }
    if (plan.kind === 'dribble') {
      input.sprint = this.skill.sprints && me.stamina > 60 && !me.exhausted;
    } else if (plan.kind === 'strike') {
      input.aimPitch = plan.aimPitch;
      const charge = me.kickCharge;
      // Hold the button until the charge is reached, then release it once the ball is at the feet.
      input.kick =
        charge === null ? me.kickCooldown === 0 : !(charge >= plan.charge && canReachBall(me, ball));
      if (distXZ(me.position, ball.position) > 5) input.kick = false;
    } else {
      const distance = distXZ(me.position, plan.target);
      input.aimYaw = distance > 0.4 ? yawTo(me.position, plan.target) : yawTo(me.position, ball.position);
      input.moveZ = distance > 0.4 ? this.skill.speed : 0;
      input.sprint = this.skill.sprints && distance > 7 && me.stamina > 40 && !me.exhausted;

      if (plan.kind === 'defend' && plan.tackle) {
        const target = state.players.find(
          (p) => p.team !== me.team && !isStunned(p) && distXZ(p.position, me.position) < 2.2,
        );
        if (target) {
          input.aimYaw = yawTo(me.position, target.position);
          input.tackle = true;
          plan.tackle = false;
        }
      }
    }

    // A lofted ball close by: jump and head it toward the goal.
    const ballDistance = distXZ(me.position, ball.position);
    if (this.skill.headers && ball.position.y > 1.5 && ball.position.y < 3.2 && ballDistance < 2) {
      input.jump = true;
      input.kick = true;
      input.aimYaw = me.team === 0 ? 0 : Math.PI;
      input.aimPitch = -0.1;
    }
    return input;
  }
}
