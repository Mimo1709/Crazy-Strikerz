import type { Team } from '../state.ts';

/**
 * The team colours (kits). Each team wears one; the two of a match must be easy to tell apart, even at a glance
 * in the middle of a scramble: same colour or two close colours (red and orange…) are never allowed together.
 */
export type KitId = 'blue' | 'red' | 'green' | 'yellow' | 'purple' | 'orange' | 'pink' | 'teal';

export interface Kit {
  id: KitId;
  /** The team's name in this colour ("Les Verts marquent !"). */
  name: string;
  color: string;
  /** Collar, stripes and number: contrasting with the shirt. */
  trim: string;
}

export const KITS: readonly Kit[] = [
  { id: 'blue', name: 'Bleus', color: '#1261ff', trim: '#ffffff' },
  { id: 'red', name: 'Rouges', color: '#ff1a38', trim: '#ffe066' },
  { id: 'green', name: 'Verts', color: '#00b84c', trim: '#ffffff' },
  { id: 'yellow', name: 'Jaunes', color: '#ffc400', trim: '#1d1a33' },
  { id: 'purple', name: 'Violets', color: '#8a2bff', trim: '#ffe066' },
  { id: 'orange', name: 'Oranges', color: '#ff7400', trim: '#ffffff' },
  { id: 'pink', name: 'Roses', color: '#ff3fa4', trim: '#ffffff' },
  { id: 'teal', name: 'Turquoises', color: '#00c4d8', trim: '#1d1a33' },
];

export const KIT_IDS: readonly KitId[] = KITS.map((k) => k.id);

/** The usual kits: blue against red. */
export const DEFAULT_KITS: readonly [KitId, KitId] = ['blue', 'red'];

/** Pairs too close to be told apart quickly. */
const TOO_CLOSE: readonly [KitId, KitId][] = [
  ['red', 'orange'],
  ['red', 'pink'],
  ['orange', 'yellow'],
  ['blue', 'teal'],
  ['blue', 'purple'],
  ['purple', 'pink'],
  ['green', 'teal'],
];

export const kit = (id: KitId): Kit => KITS.find((k) => k.id === id) ?? KITS[0]!;

/** Two kits that can play against each other. */
export const kitsClash = (a: KitId, b: KitId): boolean =>
  a === b || TOO_CLOSE.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** The first kit (in the usual order) that plays well against this one: red against blue, blue against red… */
export const contrastingKit = (against: KitId): KitId =>
  [...DEFAULT_KITS, ...KIT_IDS].find((id) => !kitsClash(id, against))!;

/**
 * The kits of a match, picked or given automatically: a team asking for a colour too close to the other team's
 * keeps it only if it is the one that changed (`changed`); the other team then gets a contrasting kit.
 */
export const matchKits = (wanted: readonly [KitId, KitId], changed: Team = 0): [KitId, KitId] => {
  const kits: [KitId, KitId] = [wanted[0], wanted[1]];
  if (!kitsClash(kits[0], kits[1])) return kits;
  const other: Team = changed === 0 ? 1 : 0;
  kits[other] = contrastingKit(kits[changed]);
  return kits;
};

/** A kit id that may come from anywhere (a client, a saved setting), or null. */
export const toKitId = (raw: unknown): KitId | null => KIT_IDS.find((id) => id === raw) ?? null;
