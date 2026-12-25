import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createGame, ULTI, vec3, type GameState } from '@crazy-strikerz/shared';
import { UltiFx } from '../../src/render/ulti-fx.ts';

const game = (): GameState =>
  createGame({
    players: ['a', 'b', 'c', 'd'].map((id, i) => ({ id, team: (i % 2) as 0 | 1, ulti: 'fire-shot' })),
  });

/** The visible meshes of the effects, by colour, to know what is drawn. */
const visible = (fx: UltiFx) => {
  const meshes: THREE.Mesh[] = [];
  fx.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible && !(o instanceof THREE.InstancedMesh)) meshes.push(o);
  });
  return meshes;
};

describe('ulti effects', () => {
  it('draws nothing when no ulti is running', () => {
    const fx = new UltiFx();
    fx.update(game(), new Map(), vec3(), 0, 1 / 60);
    expect(visible(fx)).toHaveLength(0);
    expect(fx.particles.count).toBe(0);
  });

  it('shows the 0.5 s warning above the player, in the colour of the ulti', () => {
    const state = game();
    const a = state.players[0]!;
    a.ulti = 'freeze';
    a.ultiPhase = 'windup';
    a.ultiTime = ULTI.windup;
    const fx = new UltiFx();
    fx.update(state, new Map([['a', vec3(4, 0, 2)]]), vec3(), 0, 1 / 60);
    const [column] = visible(fx);
    expect(column?.position.x).toBe(4);
    expect((column?.material as THREE.MeshBasicMaterial).color.getHexString()).toBe('b8f1ff');
  });

  it('draws a Mur as a brick wall, which crumbles and disappears once gone', () => {
    const state = game();
    state.walls.push({ a: vec3(0, 0, -3), b: vec3(0, 0, 3), team: 0, timeLeft: 2 });
    const fx = new UltiFx();
    fx.update(state, new Map(), vec3(), 0, 1 / 60);
    const bricks = () => {
      let count = 0;
      fx.group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) count += o.count;
      });
      return count;
    };
    // A 6 m wall, 2.6 m high: dozens of bricks.
    expect(bricks()).toBeGreaterThan(30);
    state.walls = [];
    fx.update(state, new Map(), vec3(), 1, 1 / 60);
    // Still there while crumbling, with a cloud of dust…
    expect(bricks()).toBeGreaterThan(30);
    expect(fx.particles.count).toBeGreaterThan(20);
    // …then gone.
    for (let i = 0; i < 120; i++) fx.update(state, new Map(), vec3(), 1, 1 / 60);
    expect(bricks()).toBe(0);
    expect(visible(fx)).toHaveLength(0);
  });

  it('rolls an avalanche out of a Gel, then pours snow and frosts every slowed player', () => {
    const state = game();
    const caster = state.players[0]!;
    caster.ulti = 'freeze';
    const fx = new UltiFx();
    fx.onEvent({ type: 'ulti', playerId: caster.id, kind: 'freeze', team: 0 }, state, new Map(), vec3());
    expect(fx.particles.count).toBeGreaterThan(200);
    caster.ultiPhase = 'active';
    const before = fx.particles.count;
    fx.update(state, new Map(), vec3(), 0, 0.1);
    expect(fx.particles.count).toBeGreaterThan(before);
    // Everybody but the caster has the feet caught in a block of ice.
    expect(visible(fx).filter((m) => m.geometry instanceof THREE.DodecahedronGeometry)).toHaveLength(3);
  });

  it('leaves a comet of fire behind a Frappe de feu, and explodes when it is kicked', () => {
    const state = game();
    const fx = new UltiFx();
    fx.onEvent({ type: 'kick', playerId: 'a', power: 1, fire: true }, state, new Map(), vec3(0, 1, 0));
    const explosion = fx.particles.count;
    expect(explosion).toBeGreaterThan(100);
    state.ball.fireTime = 1;
    for (let i = 0; i < 10; i++) fx.update(state, new Map(), vec3(i, 1, 0), i, 1 / 60);
    expect(fx.particles.count).toBeGreaterThan(explosion);
    // Without fire, the particles die out.
    state.ball.fireTime = 0;
    for (let i = 0; i < 120; i++) fx.update(state, new Map(), vec3(), i, 1 / 60);
    expect(fx.particles.count).toBe(0);
  });

  it('makes the warning charge with sparks', () => {
    const state = game();
    const a = state.players[0]!;
    a.ulti = 'wall';
    a.ultiPhase = 'windup';
    a.ultiTime = ULTI.windup;
    const fx = new UltiFx();
    fx.update(state, new Map(), vec3(), 0, 0.1);
    expect(fx.particles.count).toBeGreaterThan(5);
  });
});
