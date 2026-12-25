import { ULTI_CATEGORY, ULTI_KINDS, type Mode, type UltiKind } from '@crazy-strikerz/shared';
import { button, h, title } from '../components.ts';
import { ultiIcon } from '../icons.ts';
import { ULTI_INFO, ULTI_LABELS, ULTI_TINTS } from './labels.ts';

const CATEGORY_LABELS = { offensive: 'Offensive', defensive: 'Défensive' } as const;

/** The name of an ulti without its emoji ("Frappe de feu"). */
const ultiName = (kind: UltiKind) => ULTI_LABELS[kind];

/**
 * The four ulti cards, two offensive then two defensive. `compact` is the small version of the lobby
 * (icon and name only, the effect in a tooltip).
 */
export const ultiCards = (selected: UltiKind, onPick: (ulti: UltiKind) => void, compact = false) => {
  const grid = h('div', `ulti-cards${compact ? ' compact' : ''}`);
  const cards = ULTI_KINDS.map((kind, i) => {
    const category = ULTI_CATEGORY[kind];
    const card = h(
      'button',
      `ulti-card ${category}`,
      h('span', 'ulti-card-key', String(i + 1)),
      h('span', 'ulti-card-icon', ultiIcon(kind)),
      h('span', 'ulti-card-name', ultiName(kind)),
      h('span', 'ulti-card-badge', CATEGORY_LABELS[category]),
      ...(compact
        ? []
        : [
            h('span', 'ulti-card-effect', ULTI_INFO[kind].effect),
            h('span', 'ulti-card-counter', h('b', '', 'Contre : '), ULTI_INFO[kind].counter),
          ]),
    );
    if (compact) card.title = `${ULTI_INFO[kind].effect} Contre : ${ULTI_INFO[kind].counter}`;
    card.style.setProperty('--i', String(i));
    card.style.setProperty('--ulti', ULTI_TINTS[kind]);
    card.classList.toggle('selected', kind === selected);
    card.addEventListener('click', () => {
      cards.forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      // Restart the "picked" bounce.
      card.classList.remove('picked');
      void card.offsetWidth;
      card.classList.add('picked');
      onPick(kind);
    });
    return card;
  });
  grid.append(...cards);
  return { grid, cards };
};

export interface UltiDraft {
  mode: Mode;
  initial: UltiKind;
  /** The button that starts what comes next ("C'est parti !", "Rechercher une partie"). */
  confirm: string;
  onConfirm: (ulti: UltiKind) => void;
  onBack: () => void;
}

/**
 * The vestiaire: right before a 2v2 or 3v3 match, every player picks the ulti they bring onto the pitch.
 * Keys 1 to 4 pick a card, Enter confirms.
 */
export const ultiDraft = ({ mode, initial, confirm, onConfirm, onBack }: UltiDraft) => {
  let picked = initial;
  const { grid, cards } = ultiCards(initial, (ulti) => (picked = ulti));
  const root = h(
    'div',
    'panel wide vestiaire',
    h('div', 'vestiaire-mode', `Match ${mode}`),
    title('Vestiaire'),
    grid,
    h(
      'div',
      'menu row',
      button('Retour', () => leave(onBack), 'secondary'),
      button(confirm, () => leave(() => onConfirm(picked))),
    ),
  );

  const onKey = (event: KeyboardEvent) => {
    // The screen was replaced without going through its buttons.
    if (!root.isConnected) return document.removeEventListener('keydown', onKey);
    const index = Number(event.key) - 1;
    if (index >= 0 && index < cards.length) cards[index]!.click();
    if (event.key === 'Enter') leave(() => onConfirm(picked));
  };
  const leave = (then: () => void) => {
    document.removeEventListener('keydown', onKey);
    then();
  };
  document.addEventListener('keydown', onKey);
  return root;
};
