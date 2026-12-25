import { describe, expect, it } from 'vitest';
import { BotBrain } from '../../src/bots/bot-brain.ts';
import { DT, PLAYER, ULTI } from '../../src/constants.ts';
import { neutralInput } from '../../src/input.ts';
import { vec3 } from '../../src/math/vec3.ts';
import { createGame, step } from '../../src/simulation.ts';
import type { GameEvent } from '../../src/state.ts';
import { ULTI_KINDS } from '../../src/ultis/ulti.ts';
import { input } from '../helpers.ts';
import { duel, player, run, trigger, WARNING } from './setup.ts';

describe('ultis: when there are some', () => {
  it('never in 1v1: it stays pure football', () => {
    const state = createGame({
      players: [
        { id: 'a', team: 0, ulti: 'wall' },
        { id: 'b', team: 1 },
      ],
    });
    expect(state.ultis).toBe(false);
    expect(state.players[0]!.ulti).toBeNull();
  });

  it('in 2v2 and 3v3, each player keeps the ulti chosen before the match', () => {
    const state = duel({ a0: 'wall', b1: 'freeze' });
    expect(state.ultis).toBe(true);
    expect(player(state, 'a0').ulti).toBe('wall');
    expect(player(state, 'b1').ulti).toBe('freeze');
  });
});

describe('ulti gauge', () => {
  it('fills with a successful tackle, not with time', () => {
    const state = duel();
    run(state, 3);
    expect(player(state, 'a0').gauge).toBe(0);
    player(state, 'b0').position = vec3(-4, 0, 0);
    run(state, 0.4, { a0: input({ tackle: true }) });
    expect(player(state, 'a0').gauge).toBe(ULTI.gains.tackle);
  });

  it('fills for a pass to a teammate, and for the opponent who intercepts one', () => {
    const pass = duel();
    player(pass, 'a1').position = vec3(5, 0, 0);
    pass.ball.position = vec3(-4.2, 0.35, 0);
    run(pass, 1.5, { a0: input({ kick: true }) });
    run(pass, 1.5);
    expect(player(pass, 'a0').gauge).toBeGreaterThanOrEqual(ULTI.gains.pass);

    const stolen = duel();
    player(stolen, 'b0').position = vec3(5, 0, 0);
    stolen.ball.position = vec3(-4.2, 0.35, 0);
    run(stolen, 1.5, { a0: input({ kick: true }) });
    run(stolen, 1.5);
    expect(player(stolen, 'b0').gauge).toBe(ULTI.gains.interception);
  });

  it('fills for a shot on target', () => {
    const state = duel();
    // 10 m from the goal, a firm shot straight at it.
    player(state, 'a0').position = vec3(20, 0, 0);
    state.ball.position = vec3(20.8, 0.35, 0);
    run(state, 0.6, { a0: input({ kick: true }) });
    run(state, 0.1);
    expect(player(state, 'a0').gauge).toBeGreaterThanOrEqual(ULTI.gains.shotOnTarget);
  });

  it('fills slower in 3v3, where each team has more players to make actions', () => {
    const gain = (size: number) => {
      const state = duel({}, size);
      player(state, 'b0').position = vec3(-4, 0, 0);
      run(state, 0.4, { a0: input({ tackle: true }) });
      return player(state, 'a0').gauge;
    };
    expect(gain(3)).toBeLessThan(gain(2));
  });
});

describe('triggering an ulti', () => {
  it('needs a full gauge', () => {
    const state = duel();
    player(state, 'a0').gauge = ULTI.gaugeMax - 1;
    const events = run(state, 1, { a0: input({ ulti: true }) });
    expect(events.some((e) => e.type === 'ulti-windup')).toBe(false);
  });

  it('is announced 0.5 s before it starts, then spends the gauge', () => {
    const state = duel();
    player(state, 'a0').gauge = ULTI.gaugeMax;
    const warning = run(state, WARNING - 0.1, { a0: input({ ulti: true }) });
    expect(warning).toContainEqual({ type: 'ulti-windup', playerId: 'a0', kind: 'wall' });
    expect(warning.some((e) => e.type === 'ulti')).toBe(false);
    const start = run(state, 0.2, { a0: input({ ulti: true }) });
    expect(start).toContainEqual({ type: 'ulti', playerId: 'a0', kind: 'wall', team: 0 });
    expect(player(state, 'a0').gauge).toBe(0);
  });

  it('allows only one ulti at a time per team', () => {
    const state = duel();
    trigger(state, 'a0');
    player(state, 'a1').gauge = ULTI.gaugeMax;
    player(state, 'b0').gauge = ULTI.gaugeMax;
    const events = run(state, 0.2, { a1: input({ ulti: true }), b0: input({ ulti: true }) });
    expect(events.filter((e) => e.type === 'ulti-windup').map((e) => 'playerId' in e && e.playerId)).toEqual([
      'b0',
    ]);
  });

  it('is cancelled by a tackle during the warning (the counter), giving half the gauge back', () => {
    const state = duel();
    player(state, 'a0').gauge = ULTI.gaugeMax;
    player(state, 'b0').position = vec3(-3.5, 0, 0);
    const events = run(state, WARNING + 0.2, {
      a0: input({ ulti: true }),
      b0: input({ tackle: true, aimYaw: Math.PI }),
    });
    expect(events.some((e) => e.type === 'ulti-cancel')).toBe(true);
    expect(events.some((e) => e.type === 'ulti')).toBe(false);
    expect(player(state, 'a0').gauge).toBe(ULTI.gaugeMax * ULTI.cancelRefund);
  });
});

describe('ulti cinematic', () => {
  it('puts the whole game in slow motion during the warning, following the player', () => {
    const state = duel({ a0: 'wall' });
    state.ball.position = vec3(0, 0.35, 10);
    state.ball.velocity = vec3(9, 0, 0);
    player(state, 'a0').gauge = ULTI.gaugeMax;
    run(state, 0.1, { a0: input({ ulti: true }) });
    expect(state.cinematic).toMatchObject({ playerId: 'a0', kind: 'wall', focus: 'player' });
    const x = state.ball.position.x;
    run(state, 0.5, { a0: input({ ulti: true }) });
    // At full speed the ball would travel about 4.5 m in 0.5 s; in slow motion, a third of it.
    expect(state.ball.position.x - x).toBeLessThan(2);
    expect(state.ball.position.x - x).toBeGreaterThan(1);
  });

  it('ends with the warning, then the game runs at full speed again', () => {
    const state = duel({ a0: 'wall' });
    trigger(state, 'a0');
    run(state, 0.1);
    expect(state.cinematic).toBeNull();
  });
});

describe('offensive ultis', () => {
  it('Frappe de feu: needs the ball close by (a few metres, generously)', () => {
    const far = duel({ a0: 'fire-shot' });
    far.ball.position = vec3(-5 + ULTI.fireShot.reach + 1, 0.35, 0);
    player(far, 'a0').gauge = ULTI.gaugeMax;
    expect(run(far, 0.2, { a0: input({ ulti: true }) }).some((e) => e.type === 'ulti-windup')).toBe(false);

    const close = duel({ a0: 'fire-shot' });
    close.ball.position = vec3(-5 + ULTI.fireShot.reach - 0.5, 0.35, 1);
    player(close, 'a0').gauge = ULTI.gaugeMax;
    expect(run(close, 0.2, { a0: input({ ulti: true }) }).some((e) => e.type === 'ulti-windup')).toBe(true);
  });

  it('Dribble éclair: needs the ball close by', () => {
    const state = duel({ a0: 'flash-dribble' });
    player(state, 'a0').gauge = ULTI.gaugeMax;
    expect(run(state, 0.2, { a0: input({ ulti: true }) }).some((e) => e.type === 'ulti-windup')).toBe(false);
  });

  it('Dribble éclair: zigzags three times and lands far ahead, the ball at the foot, through everybody', () => {
    const state = duel({ a0: 'flash-dribble' });
    state.ball.position = vec3(-4, 0.35, 0);
    // b0 stands right on the way.
    player(state, 'b0').position = vec3(5, 0, 0);
    const startX = player(state, 'a0').position.x;
    const sides: number[] = [];
    const events = trigger(state, 'a0', { aimYaw: 0 });
    expect(state.dash).not.toBeNull();
    while (state.dash) {
      events.push(...run(state, DT));
      const z = player(state, 'a0').position.z;
      if (Math.abs(z) > 1 && Math.sign(z) !== sides[sides.length - 1]) sides.push(Math.sign(z));
      // The ball never leaves the foot.
      const me = player(state, 'a0').position;
      expect(Math.hypot(state.ball.position.x - me.x, state.ball.position.z - me.z)).toBeLessThan(1);
    }
    // Three zigzags: left, right, left.
    expect(sides).toEqual([-1, 1, -1]);
    expect(events.filter((e) => e.type === 'dash-turn')).toHaveLength(ULTI.flashDribble.zigzags);
    expect(player(state, 'a0').position.x - startX).toBeGreaterThan(ULTI.flashDribble.distance - 1);
    expect(player(state, 'a0').ultiPhase).toBe('none');
    // Landed: the ball just in front, rolling on.
    expect(state.ball.position.x).toBeGreaterThan(player(state, 'a0').position.x);
  });

  it('Dribble éclair: nobody can tackle the player during the dash', () => {
    const state = duel({ a0: 'flash-dribble' });
    state.ball.position = vec3(-4, 0.35, 0);
    trigger(state, 'a0', { aimYaw: 0 });
    player(state, 'b0').position = vec3(player(state, 'a0').position.x + 3, 0, 0);
    const events = run(state, 0.4, { b0: input({ tackle: true, aimYaw: Math.PI }) });
    expect(events.some((e) => e.type === 'stun' && e.playerId === 'a0')).toBe(false);
  });

  it('Dribble éclair: stays on the pitch, even toward a wall', () => {
    const state = duel({ a0: 'flash-dribble' });
    player(state, 'a0').position = vec3(0, 0, 14);
    state.ball.position = vec3(0.5, 0.35, 14);
    trigger(state, 'a0', { aimYaw: Math.PI / 2 });
    while (state.dash) {
      run(state, DT);
      expect(Math.abs(player(state, 'a0').position.z)).toBeLessThan(state.field.width / 2);
    }
  });
});

describe('ultis that hit players', () => {
  it('Frappe de feu: the comet bowls over the opponents it flies through, not the teammates', () => {
    const state = duel({ a0: 'fire-shot' });
    state.ball.position = vec3(-3, 0.35, 0);
    trigger(state, 'a0');
    run(state, 0.1);
    // b1 and a1 stand right where the rocket is about to pass.
    const ahead = state.ball.position;
    const v = state.ball.velocity;
    const speed = Math.hypot(v.x, v.z);
    const spot = (metres: number) =>
      vec3(ahead.x + (v.x / speed) * metres, 0, ahead.z + (v.z / speed) * metres);
    player(state, 'b1').position = spot(2);
    player(state, 'a1').position = spot(3);
    const events = run(state, 0.3);
    expect(events).toContainEqual({ type: 'stun', playerId: 'b1', by: 'a0' });
    expect(player(state, 'b1').stunTime).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'stun' && e.playerId === 'a1')).toBe(false);
  });

  it('Dribble éclair: lightning strikes at each turn and knocks down the opponents close by', () => {
    const state = duel({ a0: 'flash-dribble' });
    state.ball.position = vec3(-4, 0.35, 0);
    trigger(state, 'a0', { aimYaw: 0 });
    const corner = state.dash!.points[1]!;
    player(state, 'b0').position = vec3(corner.x + 1, 0, corner.z);
    const events: GameEvent[] = [];
    while (state.dash) events.push(...run(state, DT));
    expect(events).toContainEqual({ type: 'stun', playerId: 'b0', by: 'a0' });
  });

  it('Dribble éclair: waiting at the landing point still works (its counter)', () => {
    const state = duel({ a0: 'flash-dribble' });
    state.ball.position = vec3(-4, 0.35, 0);
    trigger(state, 'a0', { aimYaw: 0 });
    const points = state.dash!.points;
    const landing = points[points.length - 1]!;
    player(state, 'b0').position = vec3(landing.x + 1.2, 0, landing.z);
    const events: GameEvent[] = [];
    while (state.dash) events.push(...run(state, DT));
    expect(events.some((e) => e.type === 'stun' && e.playerId === 'b0')).toBe(false);
  });

  it('Mur: the shield of energy sends the ball back harder than it came', () => {
    const state = duel({ b0: 'wall' });
    trigger(state, 'b0', { aimYaw: Math.PI });
    state.ball.position = vec3(5, 0.5, 0);
    state.ball.velocity = vec3(20, 0, 0);
    let fastest = 0;
    for (let t = 0; t < 0.5; t += DT) {
      step(state, {});
      if (state.ball.velocity.x < 0) fastest = Math.max(fastest, -state.ball.velocity.x);
    }
    expect(fastest).toBeGreaterThan(20);
  });
});

describe('defensive ultis', () => {
  it('Mur: a wall in front of the player sends the ball back', () => {
    const state = duel({ b0: 'wall' });
    trigger(state, 'b0', { aimYaw: Math.PI });
    expect(state.walls).toHaveLength(1);
    state.ball.position = vec3(5, 0.5, 0);
    state.ball.velocity = vec3(20, 0, 0);
    run(state, 0.5);
    expect(state.ball.velocity.x).toBeLessThan(0);
    expect(state.ball.position.x).toBeLessThan(15 - ULTI.wall.distance);
  });

  it('Mur: it stops every player, even teammates, and disappears after 3 s', () => {
    const state = duel({ b0: 'wall' });
    trigger(state, 'b0', { aimYaw: Math.PI });
    // b1, a teammate behind the wall, runs into it.
    player(state, 'b1').position = vec3(14, 0, 1);
    run(state, 1, { b1: input({ moveZ: 1, aimYaw: Math.PI }) });
    expect(player(state, 'b1').position.x).toBeGreaterThan(15 - ULTI.wall.distance);
    run(state, ULTI.wall.duration);
    expect(state.walls).toHaveLength(0);
  });

  it('Gel: a blizzard slows down everybody on the pitch, allies too, except the one who triggered it', () => {
    const state = duel({ b0: 'freeze' });
    trigger(state, 'b0');
    expect(player(state, 'b0').ultiPhase).toBe('active');
    const run1s = {
      a0: input({ moveZ: 1, sprint: true }),
      b1: input({ moveZ: 1, sprint: true }),
      b0: input({ moveZ: 1, sprint: true }),
    };
    const before = Object.fromEntries(state.players.map((p) => [p.id, p.position.x]));
    run(state, 1, run1s);
    const travelled = (id: string) => Math.abs(player(state, id).position.x - before[id]!);
    // An opponent and a teammate crawl; the caster runs at full speed.
    expect(travelled('a0')).toBeLessThan(PLAYER.sprintSpeed * ULTI.freeze.slowFactor + 0.5);
    expect(travelled('b1')).toBeLessThan(PLAYER.sprintSpeed * ULTI.freeze.slowFactor + 0.5);
    expect(travelled('b0')).toBeGreaterThan(PLAYER.sprintSpeed * 0.8);
  });

  it('Gel: the blizzard lasts 4 s, then everybody runs normally again', () => {
    const state = duel({ b0: 'freeze' });
    trigger(state, 'b0');
    run(state, ULTI.freeze.duration + 0.1);
    expect(player(state, 'b0').ultiPhase).toBe('none');
    const x = player(state, 'a0').position.x;
    run(state, 1, { a0: input({ moveZ: 1, sprint: true }) });
    expect(player(state, 'a0').position.x - x).toBeGreaterThan(PLAYER.sprintSpeed * 0.8);
  });
});

describe('bots and ultis', () => {
  it.each(ULTI_KINDS)('use their ulti during a match (%s)', (kind) => {
    // Every bot of a 2v2 has this ulti: they must find a moment to trigger it.
    const ids = ['a0', 'b0', 'a1', 'b1'];
    const state = createGame({
      players: ids.map((id, k) => ({ id, team: k % 2 === 0 ? 0 : 1, ulti: kind })),
      duration: 180,
    });
    const bots = ids.map((id, k) => new BotBrain(id, 'normal', k + 1));
    let used = false;
    for (let t = 0; t < 185 && !used && state.match.phase !== 'ended'; t += DT) {
      step(state, Object.fromEntries(bots.map((b) => [b.playerId, b.think(state, DT)])));
      used = state.events.some((e) => e.type === 'ulti' && e.kind === kind);
    }
    expect(used).toBe(true);
  });

  it('never press the ulti button in 1v1', () => {
    const state = createGame({
      players: [
        { id: 'a', team: 0 },
        { id: 'b', team: 1 },
      ],
    });
    const bot = new BotBrain('a', 'hard');
    const pressed: boolean[] = [];
    for (let t = 0; t < 30; t += DT) {
      const think = bot.think(state, DT);
      pressed.push(think.ulti);
      step(state, { a: think, b: neutralInput() });
    }
    expect(pressed.some(Boolean)).toBe(false);
  });
});
