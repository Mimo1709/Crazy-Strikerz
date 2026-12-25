/**
 * The game's own random numbers (mulberry32), drawn from a seed kept in the game state: the server and every
 * computer replaying the game draw exactly the same numbers. Never use Math.random in the game logic.
 */
export const nextRandom = (holder: { seed: number }): number => {
  holder.seed = (holder.seed + 0x6d2b79f5) >>> 0;
  let t = holder.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
