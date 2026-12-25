import type { MatchReport, PlayerId, PlayerMatchStats, Team } from '@crazy-strikerz/shared';
import { teamColor } from '../../teams.ts';
import { h } from '../components.ts';

/** The columns of the summary, in order. */
export const STAT_COLUMNS: { key: keyof PlayerMatchStats; label: string; title: string }[] = [
  { key: 'goals', label: 'Buts', title: 'Buts marqués' },
  { key: 'assists', label: 'P.D.', title: 'Passes décisives' },
  { key: 'shots', label: 'Tirs', title: 'Tirs vers le but' },
  { key: 'passes', label: 'Passes', title: 'Passes réussies' },
  { key: 'tackles', label: 'Tacles', title: 'Adversaires taclés' },
  { key: 'interceptions', label: 'Interc.', title: 'Ballons récupérés' },
  { key: 'distance', label: 'Course', title: 'Distance parcourue' },
];

/** Metres as shown: "850 m", "1,2 km". */
export const formatDistance = (metres: number): string =>
  metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1).replace('.', ',')} km`;

export interface SummaryRow {
  id: PlayerId;
  name: string;
  team: Team;
  stats: PlayerMatchStats;
  score: number;
  mvp: boolean;
  me: boolean;
}

/** The lines of the summary: team 1 then team 2, the best score first in each. */
export const summaryRows = (
  report: MatchReport,
  nameOf: (id: PlayerId) => string,
  localId: PlayerId | null,
): SummaryRow[] =>
  [...report.players]
    .sort((a, b) => a.team - b.team || b.score - a.score)
    .map((p) => ({
      id: p.id,
      name: nameOf(p.id),
      team: p.team,
      stats: p.stats,
      score: p.score,
      mvp: p.id === report.mvp,
      me: p.id === localId,
    }));

/** The end-of-match summary: the MVP, then every player's statistics. */
export const matchSummary = (rows: SummaryRow[]) => {
  const mvp = rows.find((r) => r.mvp);
  const cell = (row: SummaryRow, key: keyof PlayerMatchStats) =>
    h('td', '', key === 'distance' ? formatDistance(row.stats.distance) : String(row.stats[key]));
  const table = h(
    'table',
    'summary-table',
    h(
      'thead',
      '',
      h(
        'tr',
        '',
        h('th', '', 'Joueur'),
        ...STAT_COLUMNS.map((c) => {
          const th = h('th', '', c.label);
          th.title = c.title;
          return th;
        }),
        h('th', '', 'Note'),
      ),
    ),
    h(
      'tbody',
      '',
      ...rows.map((row) => {
        const name = h('td', 'summary-name', `${row.mvp ? '👑 ' : ''}${row.name}`);
        name.style.color = teamColor(row.team);
        return h(
          'tr',
          row.me ? 'me' : '',
          name,
          ...STAT_COLUMNS.map((c) => cell(row, c.key)),
          h('td', 'summary-score', String(row.score)),
        );
      }),
    ),
  );
  return h(
    'div',
    'match-summary',
    mvp
      ? h('div', 'mvp', h('span', 'mvp-crown', '👑'), h('span', '', `MVP : ${mvp.me ? 'Toi !' : mvp.name}`))
      : h('div', 'mvp', 'Pas de MVP ce coup-ci.'),
    h('div', 'summary-scroll', table),
  );
};
