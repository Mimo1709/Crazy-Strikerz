import { ULTI } from '../constants.ts';
import type { GameState, PlayerState, UltiKind } from '../state.ts';

export type UltiCategory = 'offensive' | 'defensive';

export const ULTI_KINDS: readonly UltiKind[] = ['fire-shot', 'flash-dribble', 'wall', 'freeze'];

export const ULTI_CATEGORY: Record<UltiKind, UltiCategory> = {
  'fire-shot': 'offensive',
  'flash-dribble': 'offensive',
  wall: 'defensive',
  freeze: 'defensive',
};

/** How long the effect lasts once the warning is over. */
export const ULTI_DURATION: Record<UltiKind, number> = {
  // The rocket leaves as soon as the warning ends: the ulti is then over.
  'fire-shot': 0,
  // The dash ends the ulti when it lands; this is only a safety net.
  'flash-dribble': 5,
  wall: ULTI.wall.duration,
  freeze: ULTI.freeze.duration,
};

export const isUltiActive = (player: PlayerState, kind: UltiKind): boolean =>
  player.ulti === kind && player.ultiPhase === 'active';

/** During a Dribble éclair the player cannot be tackled. */
export const isTackleProof = (player: PlayerState): boolean => isUltiActive(player, 'flash-dribble');

/** A Gel's blizzard slows every player on the pitch, except the one who triggered it. */
export const chillFactor = (state: Pick<GameState, 'players'>, player: PlayerState): number =>
  state.players.some((p) => p.id !== player.id && isUltiActive(p, 'freeze')) ? ULTI.freeze.slowFactor : 1;

export const gaugeFull = (player: PlayerState): boolean => player.gauge >= ULTI.gaugeMax;
