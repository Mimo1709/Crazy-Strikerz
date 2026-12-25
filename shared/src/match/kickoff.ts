import { BALL, STAMINA } from '../constants.ts';
import { vec3, type Vec3 } from '../math/vec3.ts';
import type { GameState, PlayerState, Team } from '../state.ts';

const SPAWN_DISTANCE = 6;
const SPAWN_SPACING = 4;

/** Each team starts in its own half, facing the goal it attacks. */
export const spawnPosition = (team: Team, index: number, teamSize: number): Vec3 => {
  const side = team === 0 ? -1 : 1;
  const z = (index - (teamSize - 1) / 2) * SPAWN_SPACING;
  return vec3(side * SPAWN_DISTANCE, 0, z);
};

export const spawnYaw = (team: Team): number => (team === 0 ? 0 : Math.PI);

export const createPlayer = (id: string, team: Team, index: number, teamSize: number): PlayerState => ({
  id,
  team,
  position: spawnPosition(team, index, teamSize),
  velocity: vec3(),
  yaw: spawnYaw(team),
  onGround: true,
  stamina: STAMINA.max,
  exhausted: false,
  sprinting: false,
  kickCharge: null,
  kickCooldown: 0,
  pendingKick: null,
  aimPitch: 0,
  jumpHeld: false,
  tackleTime: 0,
  tackleCooldown: 0,
  tackleHeld: false,
  stunTime: 0,
  ulti: null,
  gauge: 0,
  ultiPhase: 'none',
  ultiTime: 0,
  ultiHeld: false,
  item: null,
  effects: { turbo: 0, magnet: 0 },
});

/** Puts the ball back on the centre spot and every player back at their spawn. */
export const resetForKickoff = (state: GameState): void => {
  state.ball.position = vec3(0, BALL.radius, 0);
  state.ball.velocity = vec3();
  state.ball.onGround = true;
  state.ball.lastTouchedBy = null;
  state.ball.lastKickedBy = null;
  state.ball.fireTime = 0;
  state.ball.rocket = null;
  // A kick-off clears the pitch; gauges are kept, running ultis stop.
  state.walls = [];
  state.hazards = [];
  state.cinematic = null;
  state.clash = null;
  state.dash = null;

  for (const team of [0, 1] as const) {
    const members = state.players.filter((player) => player.team === team);
    members.forEach((player, index) => {
      player.position = spawnPosition(team, index, members.length);
      player.velocity = vec3();
      player.yaw = spawnYaw(team);
      player.onGround = true;
      player.kickCharge = null;
      player.pendingKick = null;
      player.tackleTime = 0;
      player.stunTime = 0;
      player.ultiPhase = 'none';
      player.ultiTime = 0;
      // The item in hand is kept, the running bonuses stop.
      player.effects = { turbo: 0, magnet: 0 };
    });
  }
};
