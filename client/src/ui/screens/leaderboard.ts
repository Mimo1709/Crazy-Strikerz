import { tierOf, type LeaderboardEntry } from '@crazy-strikerz/shared';
import { button, h, panel, title } from '../components.ts';

export type LeaderboardScope = 'global' | 'friends';

export interface LeaderboardScreen {
  scope: LeaderboardScope;
  /** Null while loading. */
  entries: LeaderboardEntry[] | null;
  error?: string;
  /** Friends need an account. */
  signedIn: boolean;
  onScope: (scope: LeaderboardScope) => void;
  onBack: () => void;
}

/** A gap in the positions (the player far below the top) gets a "…" line before it. */
export const withGaps = (entries: LeaderboardEntry[]): (LeaderboardEntry | null)[] =>
  entries.flatMap((entry, i) =>
    i > 0 && entry.position > entries[i - 1]!.position + 1 ? [null, entry] : [entry],
  );

/** The ranked leaderboard: everybody, or between friends. */
export const leaderboardScreen = ({
  scope,
  entries,
  error,
  signedIn,
  onScope,
  onBack,
}: LeaderboardScreen) => {
  const tab = (value: LeaderboardScope, label: string) => {
    const node = button(label, () => onScope(value), value === scope ? 'primary' : 'secondary');
    node.disabled = value === 'friends' && !signedIn;
    return node;
  };
  return panel(
    title('Classement'),
    h('div', 'menu row', tab('global', 'Mondial'), tab('friends', 'Entre amis')),
    error
      ? h('p', 'hint', error)
      : entries === null
        ? h('p', 'hint', 'Chargement…')
        : entries.length === 0
          ? h('p', 'hint', 'Personne n’a encore joué en classé : sois le premier !')
          : h(
              'ol',
              'leaderboard',
              ...withGaps(entries).map((entry) => {
                if (!entry) return h('li', 'leaderboard-gap', '…');
                const tier = tierOf(entry.rating);
                return h(
                  'li',
                  `leaderboard-item${entry.me ? ' me' : ''}`,
                  h('span', 'leaderboard-position', `${entry.position}`),
                  h('span', 'leaderboard-name', entry.me ? `${entry.name} (toi)` : entry.name),
                  h('span', 'leaderboard-tier', `${tier.icon} ${tier.name}`),
                  h('strong', 'leaderboard-rating', String(entry.rating)),
                );
              }),
            ),
    h(
      'p',
      'hint',
      'Le classement compte les matchs classés. Gagner contre plus fort rapporte plus de points.',
    ),
    h('div', 'menu', button('Retour', onBack, 'secondary')),
  );
};
