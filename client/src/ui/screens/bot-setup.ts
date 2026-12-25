import {
  DIFFICULTIES,
  MODES,
  TEAM_SIZE,
  type Difficulty,
  type KitId,
  type Mode,
  type StadiumId,
} from '@crazy-strikerz/shared';
import { button, choice, h, panel, tagline, title } from '../components.ts';
import { kitPicker } from './kits.ts';
import { stadiumPicker } from './stadiums.ts';
import { DIFFICULTY_LABELS, DURATION_OPTIONS } from './labels.ts';

export interface BotMatchOptions {
  difficulty: Difficulty;
  duration: number;
  mode: Mode;
  /** The player's colours; the bots take a contrasting kit. */
  kit: KitId;
  /** Items instead of ultis (2v2 and 3v3). */
  fiesta: boolean;
  stadium: StadiumId;
}

/** Before a match against bots: choose the mode, their level and the length of the match (the ulti is in the profile). */
export const botSetup = (
  initial: BotMatchOptions,
  onStart: (options: BotMatchOptions) => void,
  onBack: () => void,
  /** Players of the group: the mode must fit them all in one team; their kit is the usual one. */
  groupSize = 1,
) => {
  const modes = MODES.filter((m) => TEAM_SIZE[m] >= groupSize);
  const options = { ...initial, mode: modes.includes(initial.mode) ? initial.mode : modes[0]! };
  const rules = choice(
    'Règles',
    [
      { value: false, label: 'Classique (ultis)' },
      { value: true, label: 'Fiesta (objets)' },
    ],
    options.fiesta,
    (value) => (options.fiesta = value),
  );
  // Pure football in 1v1: neither ultis nor items.
  const showRules = () => rules.classList.toggle('hidden', options.mode === '1v1');
  showRules();
  const screen = panel(
    title('Contre des bots'),
    ...(groupSize > 1 ? [tagline(`Ton groupe de ${groupSize} dans la même équipe`)] : []),
    choice(
      'Mode',
      modes.map((m) => ({ value: m, label: m })),
      options.mode,
      (value) => {
        options.mode = value;
        showRules();
      },
    ),
    rules,
    choice(
      'Difficulté',
      DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] })),
      options.difficulty,
      (value) => (options.difficulty = value),
    ),
    choice('Durée du match', DURATION_OPTIONS, options.duration, (value) => (options.duration = value)),
    stadiumPicker({ selected: options.stadium, onPick: (stadium) => (options.stadium = stadium) }),
    ...(groupSize > 1 ? [] : [kitPicker('Maillot', options.kit, (kit) => (options.kit = kit))]),
    h(
      'div',
      'menu',
      button('Jouer', () => onStart(options)),
      button('Retour', onBack, 'secondary'),
    ),
  );
  screen.classList.add('wide', 'columns');
  return screen;
};
