import type { MatchHistoryEntry } from '@crazy-strikerz/shared';
import { button, h, panel, title } from '../components.ts';
import { formatDistance } from './match-summary.ts';

const RESULTS = { win: 'Victoire', draw: 'Nul', loss: 'Défaite' } as const;

/** When a match was played, in words: "à l’instant", "il y a 5 min", "il y a 3 h", "12 déc.". */
export const playedAgo = (at: string, now = Date.now()): string => {
  const minutes = Math.floor((now - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 24 * 60) return `il y a ${Math.floor(minutes / 60)} h`;
  return new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

/** One match, as the history lists it. */
export const historyLine = (entry: MatchHistoryEntry, now = Date.now()) => ({
  result: RESULTS[entry.result],
  score: `${entry.score[0]} - ${entry.score[1]}`,
  kind: `${entry.ranked ? 'Classé' : 'Partie'} ${entry.mode}`,
  details: [
    `${entry.stats.goals} but${entry.stats.goals > 1 ? 's' : ''}`,
    ...(entry.stats.assists
      ? [`${entry.stats.assists} passe${entry.stats.assists > 1 ? 's' : ''} déc.`]
      : []),
    ...(entry.stats.tackles ? [`${entry.stats.tackles} tacle${entry.stats.tackles > 1 ? 's' : ''}`] : []),
    ...(entry.stats.distance ? [formatDistance(entry.stats.distance)] : []),
  ].join(' · '),
  rating:
    entry.ratingChange === null ? null : `${entry.ratingChange >= 0 ? '+' : ''}${entry.ratingChange} pts`,
  mvp: entry.mvp,
  when: playedAgo(entry.at, now),
});

export interface HistoryScreen {
  /** Null while loading. */
  entries: MatchHistoryEntry[] | null;
  error?: string;
  onBack: () => void;
}

/** The latest matches of the player, newest first. */
export const historyScreen = ({ entries, error, onBack }: HistoryScreen) => {
  const screen = panel(
    title('Historique'),
    error
      ? h('p', 'hint', error)
      : entries === null
        ? h('p', 'hint', 'Chargement…')
        : entries.length === 0
          ? h('p', 'hint', 'Aucun match pour l’instant : lance une partie !')
          : h(
              'ul',
              'history',
              ...entries.map((entry) => {
                const line = historyLine(entry);
                return h(
                  'li',
                  `history-item ${entry.result}`,
                  h('span', 'history-result', line.result),
                  h('strong', 'history-score', line.score),
                  h(
                    'span',
                    'history-main',
                    h('span', 'history-kind', `${line.kind}${line.mvp ? ' · 👑 MVP' : ''}`),
                    h('span', 'history-details', line.details),
                  ),
                  ...(line.rating ? [h('span', 'history-rating', line.rating)] : []),
                  h('span', 'history-when', line.when),
                );
              }),
            ),
    h('div', 'menu', button('Retour', onBack, 'secondary')),
  );
  screen.classList.add('wide');
  return screen;
};
