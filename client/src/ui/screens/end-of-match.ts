import type { Team } from '@crazy-strikerz/shared';
import { teamColor, teamName } from '../../teams.ts';
import { button, h, panel } from '../components.ts';

export interface EndOfMatch {
  winner: Team | null;
  score: readonly [number, number];
  /** The team of the player at this computer, to say "Victoire !" or "Défaite…". */
  localTeam: Team | null;
  /** The buttons, the first one being the main action. */
  actions: [label: string, onClick: () => void][];
  /** A line under the score ("L'hôte choisit la suite…"). */
  note?: string;
  /** Where the XP earned appears once the server answers (empty until then). */
  xp?: HTMLElement;
  /** Every player's statistics and the MVP (filled when known). */
  stats?: HTMLElement;
}

/** Final score, winner, and what to do next (play again, back to the lobby or the menu). */
export const endOfMatch = ({ winner, score, localTeam, actions, note, xp, stats }: EndOfMatch) => {
  const result =
    winner === null
      ? 'Match nul !'
      : localTeam === null
        ? `Victoire des ${teamName(winner)} !`
        : winner === localTeam
          ? 'Victoire !'
          : 'Défaite…';
  const heading = h('h1', '', result);
  if (winner !== null) heading.style.setProperty('--head', teamColor(winner));

  const side = (team: Team) => {
    const name = h('span', '', teamName(team));
    name.style.color = teamColor(team);
    return name;
  };
  const screen = panel(
    heading,
    h('div', 'final-score', side(0), h('strong', '', `${score[0]} - ${score[1]}`), side(1)),
    ...(stats ? [stats] : []),
    ...(xp ? [xp] : []),
    ...(note ? [h('p', 'hint', note)] : []),
    h(
      'div',
      'menu',
      ...actions.map(([label, onClick], i) => button(label, onClick, i === 0 ? 'primary' : 'secondary')),
    ),
  );
  screen.classList.add('wide', 'end');
  return screen;
};
