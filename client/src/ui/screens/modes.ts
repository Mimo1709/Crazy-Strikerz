import { MODES, TEAM_SIZE, type Mode } from '@crazy-strikerz/shared';
import { button, h, title } from '../components.ts';

/** What the play button of the lobby launches. */
export type HomeMode =
  | { kind: 'quick'; mode: Mode }
  | { kind: 'ranked'; mode: Mode }
  | { kind: 'bots' }
  | { kind: 'party' }
  | { kind: 'tutorial' };

export const homeModeLabel = (mode: HomeMode): { label: string; sub: string } => {
  switch (mode.kind) {
    case 'quick':
      return { label: `Matchmaking ${mode.mode}`, sub: 'Contre des joueurs' };
    case 'ranked':
      return { label: `Classé ${mode.mode}`, sub: 'Bronze → Légende' };
    case 'bots':
      return { label: 'Contre des bots', sub: 'Entraînement' };
    case 'party':
      return { label: 'Partie privée', sub: 'Salon avec code' };
    case 'tutorial':
      return { label: 'Tutoriel', sub: 'Les bases' };
  }
};

export interface ModeSelect {
  current: HomeMode;
  /** Players in the group (1 alone): a mode must fit them all in one team. */
  groupSize: number;
  /** The ranked queue needs an account. */
  signedIn: boolean;
  onPick: (mode: HomeMode) => void;
  onBack: () => void;
}

/** Choosing what to play; the play button of the lobby then launches it. */
export const modeSelect = ({ current, groupSize, signedIn, onPick, onBack }: ModeSelect) => {
  const card = (label: string, sub: string, selected: boolean, onClick: (() => void) | null) => {
    const node = h(
      'button',
      `mode-card${selected ? ' selected' : ''}`,
      h('span', 'mode-label', label),
      h('span', 'mode-sub', sub),
    );
    node.disabled = onClick === null;
    if (onClick) node.addEventListener('click', onClick);
    return node;
  };
  const same = (m: HomeMode) => JSON.stringify(m) === JSON.stringify(current);
  return h(
    'div',
    'panel wide modes',
    title('Modes'),
    h('div', 'mode-group-label', 'En ligne'),
    h(
      'div',
      'mode-cards',
      ...MODES.map((m) =>
        card(
          m,
          m === '1v1' ? 'Sans ulti' : 'Avec ultis',
          same({ kind: 'quick', mode: m }),
          TEAM_SIZE[m] >= groupSize ? () => onPick({ kind: 'quick', mode: m }) : null,
        ),
      ),
    ),
    h('div', 'mode-group-label', 'Classé'),
    h(
      'div',
      'mode-cards',
      ...MODES.map((m) =>
        card(
          m,
          signedIn ? 'Gagne des points, monte en rang' : 'Connecte-toi pour jouer',
          same({ kind: 'ranked', mode: m }),
          signedIn && TEAM_SIZE[m] >= groupSize ? () => onPick({ kind: 'ranked', mode: m }) : null,
        ),
      ),
    ),
    h('div', 'mode-group-label', 'Entre vous'),
    h(
      'div',
      'mode-cards',
      card(
        'Contre des bots',
        groupSize > 1 ? 'Ton groupe contre des bots' : 'Facile à difficile',
        same({ kind: 'bots' }),
        () => onPick({ kind: 'bots' }),
      ),
      card('Partie privée', 'Salon avec code', same({ kind: 'party' }), () => onPick({ kind: 'party' })),
      ...(groupSize > 1
        ? []
        : [card('Tutoriel', 'Les bases', same({ kind: 'tutorial' }), () => onPick({ kind: 'tutorial' }))]),
    ),
    h('div', 'menu', button('Retour', onBack, 'secondary')),
  );
};
