import { describe, expect, it } from 'vitest';
import {
  BotBrain,
  createGame,
  DT,
  FIESTA,
  ITEM_KINDS,
  neutralInput,
  step,
  vec3,
  type GameEvent,
  type GameState,
  type ItemKind,
  type PlayerInput,
} from '../../src/index.ts';
import { drawItem } from '../../src/fiesta/fiesta.ts';

const fiesta = (seed = 7): GameState => {
  const state = createGame({
    players: [
      { id: 'a', team: 0, ulti: 'wall' },
      { id: 'b', team: 0 },
      { id: 'c', team: 1 },
      { id: 'd', team: 1 },
    ],
    fiesta: true,
    seed,
  });
  state.match.phase = 'playing';
  state.match.phaseTime = 0;
  // Everybody out of the way, the ball in a corner.
  const spots = [vec3(-10, 0, 0), vec3(-20, 0, 5), vec3(15, 0, 2), vec3(20, 0, -8)];
  state.players.forEach((p, i) => (p.position = spots[i]!));
  state.ball.position = vec3(25, 0.35, 15);
  return state;
};
const player = (state: GameState, id: string) => state.players.find((p) => p.id === id)!;
const use = (state: GameState, id: string, item: ItemKind): GameEvent[] => {
  player(state, id).item = item;
  const yaw = player(state, id).yaw;
  step(state, { [id]: { ...neutralInput(yaw), ulti: true } });
  return state.events;
};
const run = (state: GameState, seconds: number, inputs: Record<string, PlayerInput> = {}) => {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    step(state, inputs);
    events.push(...state.events);
  }
  return events;
};

describe('Fiesta mode', () => {
  it('has items and no ulti, and never in 1v1', () => {
    const state = fiesta();
    expect(state.fiesta).toBe(true);
    expect(state.ultis).toBe(false);
    expect(player(state, 'a').ulti).toBeNull();
    expect(state.boxes.length).toBeGreaterThan(3);
    const duel = createGame({
      players: [
        { id: 'a', team: 0 },
        { id: 'b', team: 1 },
      ],
      fiesta: true,
    });
    expect(duel.fiesta).toBe(false);
    expect(duel.boxes).toEqual([]);
  });

  it('places the boxes fairly: the same for both teams', () => {
    const { boxes } = fiesta();
    for (const box of boxes)
      expect(
        boxes.some((b) => b.position.x === -box.position.x || (b.position.x === 0 && box.position.x === 0)),
      ).toBe(true);
  });

  it('gives an item when a player runs over a box, which comes back later', () => {
    const state = fiesta();
    const box = state.boxes[0]!;
    player(state, 'a').position = vec3(box.position.x, 0, box.position.z);
    step(state, {});
    expect(player(state, 'a').item).not.toBeNull();
    expect(state.events.some((e) => e.type === 'item-pickup' && e.playerId === 'a')).toBe(true);
    expect(box.respawn).toBeGreaterThan(0);
    player(state, 'a').position = vec3(-10, 0, 0);
    run(state, FIESTA.box.respawn + 0.1);
    expect(box.respawn).toBe(0);
  });

  it('never gives a second item to a player who already holds one', () => {
    const state = fiesta();
    const box = state.boxes[0]!;
    player(state, 'a').item = 'banana';
    player(state, 'a').position = vec3(box.position.x, 0, box.position.z);
    step(state, {});
    expect(player(state, 'a').item).toBe('banana');
    expect(box.respawn).toBe(0);
  });

  it('draws the same items from the same seed, and every kind comes out', () => {
    const draw = (seed: number) => {
      const state = fiesta(seed);
      return Array.from({ length: 200 }, () => drawItem(state, player(state, 'a')));
    };
    expect(draw(3)).toEqual(draw(3));
    expect(new Set(draw(3)).size).toBe(ITEM_KINDS.length);
  });

  it('helps the team behind on the score', () => {
    const strong = (score: [number, number]) => {
      const state = fiesta(11);
      state.match.score = score;
      const drawn = Array.from({ length: 3000 }, () => drawItem(state, player(state, 'a')));
      return drawn.filter((k) => FIESTA.comeback[k]).length;
    };
    expect(strong([0, 3])).toBeGreaterThan(strong([0, 0]) * 1.15);
    expect(strong([3, 0])).toBe(strong([0, 0]));
  });

  it('bolt: strikes the opponent closest to the ball', () => {
    const state = fiesta();
    state.ball.position = vec3(20, 0.35, -5);
    const events = use(state, 'a', 'bolt');
    expect(player(state, 'd').stunTime).toBeGreaterThan(1);
    expect(player(state, 'c').stunTime).toBe(0);
    expect(events.some((e) => e.type === 'item-use' && e.targetId === 'd')).toBe(true);
    expect(player(state, 'a').item).toBeNull();
  });

  it('bolt: stays in hand when there is nobody to strike', () => {
    const state = fiesta();
    for (const id of ['c', 'd']) player(state, id).stunTime = 3;
    use(state, 'a', 'bolt');
    expect(player(state, 'a').item).toBe('bolt');
  });

  it('turbo: runs faster, then back to normal', () => {
    const forward = { a: { ...neutralInput(0), moveZ: 1 } };
    const speedAfter = (item: ItemKind | null) => {
      const state = fiesta();
      if (item) use(state, 'a', item);
      run(state, 1, forward);
      return { state, speed: Math.hypot(player(state, 'a').velocity.x, player(state, 'a').velocity.z) };
    };
    const { state, speed } = speedAfter('turbo');
    expect(speed).toBeCloseTo(speedAfter(null).speed * FIESTA.turbo.speed, 1);
    run(state, FIESTA.turbo.duration, {});
    expect(player(state, 'a').effects.turbo).toBe(0);
  });

  it('ice: whoever runs on it cannot stop', () => {
    const slide = (ice: boolean) => {
      const state = fiesta();
      if (ice) use(state, 'a', 'ice');
      const runner = player(state, 'c');
      runner.position = vec3(-5, 0, 0);
      runner.velocity = vec3(7, 0, 0);
      const from = runner.position.x;
      run(state, 0.8);
      return runner.position.x - from;
    };
    expect(slide(true)).toBeGreaterThan(slide(false) * 2.5);
  });

  it('banana: an opponent slips on it once, a teammate does not', () => {
    const state = fiesta();
    use(state, 'a', 'banana');
    const peel = state.hazards[0]!;
    player(state, 'b').position = vec3(peel.position.x, 0, peel.position.z);
    step(state, {});
    expect(player(state, 'b').stunTime).toBe(0);
    player(state, 'c').position = vec3(peel.position.x, 0, peel.position.z);
    step(state, {});
    expect(player(state, 'c').stunTime).toBeGreaterThan(0);
    expect(state.hazards).toEqual([]);
  });

  it('magnet: the ball comes to the player', () => {
    const state = fiesta();
    state.ball.position = vec3(-4, 0.35, 0);
    use(state, 'a', 'magnet');
    run(state, 1);
    expect(Math.abs(state.ball.position.x + 10)).toBeLessThan(2);
  });

  it('keeps the item but clears the traps and bonuses at the kick-off', () => {
    const state = fiesta();
    use(state, 'a', 'ice');
    use(state, 'b', 'magnet');
    player(state, 'c').item = 'turbo';
    state.match.phase = 'goal';
    state.match.phaseTime = DT / 2;
    step(state, {});
    expect(state.hazards).toEqual([]);
    expect(player(state, 'b').effects.magnet).toBe(0);
    expect(player(state, 'c').item).toBe('turbo');
  });

  it('holding the key uses only one item', () => {
    const state = fiesta();
    use(state, 'a', 'turbo');
    player(state, 'a').item = 'magnet';
    step(state, { a: { ...neutralInput(0), ulti: true } });
    expect(player(state, 'a').item).toBe('magnet');
  });

  it('bots take boxes and use every kind of item', () => {
    const used = new Set<ItemKind>();
    let pickups = 0;
    let goals = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const state = createGame({
        players: ['a', 'b', 'c', 'd'].map((id, i) => ({ id, team: i < 2 ? 0 : 1 })),
        fiesta: true,
        duration: 180,
        seed,
      });
      const bots = state.players.map((p, i) => new BotBrain(p.id, 'normal', seed * 10 + i));
      for (let t = 0; t < 60 * 200 && state.match.phase !== 'ended'; t++) {
        step(state, Object.fromEntries(bots.map((b) => [b.playerId, b.think(state, DT)])));
        for (const e of state.events) {
          if (e.type === 'item-use') used.add(e.item);
          if (e.type === 'item-pickup') pickups += 1;
          if (e.type === 'goal') goals += 1;
        }
      }
    }
    expect(used.size).toBe(ITEM_KINDS.length);
    expect(pickups).toBeGreaterThan(30);
    expect(goals).toBeGreaterThan(0);
  });
});
