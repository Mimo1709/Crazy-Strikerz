import { MATCH_DURATIONS, ULTI, type Difficulty, type UltiKind } from '@crazy-strikerz/shared';

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Facile',
  normal: 'Normal',
  hard: 'Difficile',
};

export const DURATION_OPTIONS = MATCH_DURATIONS.map((seconds) => ({
  value: seconds as number,
  label: `${seconds / 60} min`,
}));

export const ULTI_LABELS: Record<UltiKind, string> = {
  'fire-shot': 'Frappe de feu',
  'flash-dribble': 'Dribble éclair',
  wall: 'Mur',
  freeze: 'Gel',
};

/** One word per ulti, the only text of its gauge during a match. */
export const ULTI_WORDS: Record<UltiKind, string> = {
  'fire-shot': 'FEU',
  'flash-dribble': 'ÉCLAIR',
  wall: 'MUR',
  freeze: 'GEL',
};

/** The colour of each ulti, shared by its card, its gauge and its effects on the pitch. */
export const ULTI_TINTS: Record<UltiKind, string> = {
  'fire-shot': '#ff7a1a',
  'flash-dribble': '#ffe14a',
  wall: '#c8643c',
  freeze: '#7fd8ff',
};

/** "3,5 s", never cut at the end of a line. */
export const seconds = (value: number) => `${String(value).replace('.', ',')}\u00a0s`;

/** What each ulti does, and its counter (every ulti has one): shown on its card in the vestiaire. */
export const ULTI_INFO: Record<UltiKind, { effect: string; counter: string }> = {
  'fire-shot': {
    effect:
      'Un tir de feu vers la cage qui renverse tout sur son passage : sûr devant le but, de plus en plus risqué de loin.',
    counter: 'Un adversaire à 2 m, ulti prête, peut appuyer sur F pendant l’annonce : clash !',
  },
  'flash-dribble': {
    effect:
      '3 zigzags éclairs, 20 m plus loin, le ballon au pied. La foudre renverse ceux qui sont près des virages.',
    counter: 'L’attendre à l’arrivée, ou le contrer en clash (à 2 m, ulti prête, F pendant l’annonce).',
  },
  wall: {
    effect: `Un mur de briques de ${ULTI.wall.width}\u00a0m jaillit du sol pendant ${seconds(ULTI.wall.duration)} : le ballon rebondit dessus plus fort qu’il n’arrive.`,
    counter: 'Il bloque aussi tes coéquipiers, et on peut le contourner.',
  },
  freeze: {
    effect: `Un blizzard de ${seconds(ULTI.freeze.duration)} ralentit tous les autres joueurs (−${Math.round((1 - ULTI.freeze.slowFactor) * 100)} %).`,
    counter: `Il ne dure que ${seconds(ULTI.freeze.duration)} : temporise et protège le ballon.`,
  },
};
