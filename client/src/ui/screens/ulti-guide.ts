import { ULTI, ULTI_CATEGORY, ULTI_KINDS, type UltiKind } from '@crazy-strikerz/shared';
import { button, h, title } from '../components.ts';
import { ultiIcon } from '../icons.ts';
import { seconds, ULTI_INFO, ULTI_LABELS, ULTI_TINTS } from './labels.ts';

const CATEGORY_LABELS = { offensive: 'Offensive', defensive: 'Défensive' } as const;

/** The name of an ulti without its emoji. */
const nameOf = (kind: UltiKind) => ULTI_LABELS[kind];

/** The numbers of each ulti, from the game's own constants (they stay true when the balance changes). */
const facts = (kind: UltiKind): string[] => {
  switch (kind) {
    case 'fire-shot':
      return ['Ballon à 3 m ou moins', 'Tir automatique vers la cage', 'Clash possible devant le but'];
    case 'flash-dribble':
      return ['Ballon à 3 m ou moins', '3 zigzags, 20 m plus loin', 'Impossible à tacler pendant la course'];
    case 'wall':
      return [`Dure ${seconds(ULTI.wall.duration)}`, 'Renvoie le ballon plus fort', 'Bloque tout le monde'];
    case 'freeze':
      return [
        `Dure ${seconds(ULTI.freeze.duration)}`,
        'Ralentit tous les autres',
        'Le lanceur garde sa vitesse',
      ];
  }
};

/**
 * The ulti cards: what each one does, its counter, and its numbers. Opened from the main menu, the vestiaire and
 * the pause menu (during a match).
 */
export const ultiGuide = (onBack: () => void, highlight?: UltiKind | null) =>
  h(
    'div',
    'panel wide ulti-guide',
    title('Les ultis'),
    h(
      'div',
      'guide-cards',
      ...ULTI_KINDS.map((kind) => {
        const category = ULTI_CATEGORY[kind];
        const card = h(
          'div',
          `guide-card ${category}${kind === highlight ? ' mine' : ''}`,
          h('div', 'guide-icon', ultiIcon(kind)),
          h('div', 'guide-name', nameOf(kind)),
          h('span', 'ulti-card-badge', CATEGORY_LABELS[category]),
          ...(kind === highlight ? [h('span', 'guide-mine', 'Ton ulti')] : []),
          h('p', 'guide-effect', ULTI_INFO[kind].effect),
          h('p', 'guide-counter', h('b', '', 'Contre : '), ULTI_INFO[kind].counter),
          h('ul', 'guide-facts', ...facts(kind).map((fact) => h('li', '', fact))),
        );
        card.style.setProperty('--ulti', ULTI_TINTS[kind]);
        return card;
      }),
    ),
    h('p', 'hint', 'La jauge se remplit en jouant : passes, interceptions, tacles, tirs cadrés.'),
    h('div', 'menu', button('Retour', onBack, 'secondary')),
  );
