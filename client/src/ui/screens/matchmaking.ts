import { MODES, type Mode, type QuickMatchInfo } from '@crazy-strikerz/shared';
import { button, choice, h, panel, tagline, title } from '../components.ts';

export interface MatchmakingOptions {
  /** True when this page was served by a game server (online or LAN): no address to type. */
  servedByServer: boolean;
  address: string;
  name: string;
  /** Signed in: the pseudo is the account's. */
  nameLocked: boolean;
  mode: Mode;
  error?: string;
  onSearch: (choice: { address: string; name: string; mode: Mode }) => void;
  onBack: () => void;
}

/** "Jouer": pick a mode, then the server finds the other players (the ulti comes from the profile). */
export const matchmakingSetup = (options: MatchmakingOptions) => {
  const picked = { mode: options.mode };
  const name = h('input', 'text-input');
  Object.assign(name, { value: options.name, placeholder: 'Ton pseudo', maxLength: 16, spellcheck: false });
  name.disabled = options.nameLocked;
  const address = h('input', 'text-input');
  Object.assign(address, { value: options.address, placeholder: '192.168.1.23:2567', spellcheck: false });

  return panel(
    title('Jouer'),
    ...(options.error ? [h('p', 'error', options.error)] : []),
    h('label', 'field', h('span', 'field-label', 'Pseudo'), name),
    ...(options.servedByServer
      ? []
      : [h('label', 'field', h('span', 'field-label', 'Adresse du serveur'), address)]),
    choice(
      'Mode',
      MODES.map((m) => ({ value: m, label: m })),
      picked.mode,
      (mode) => (picked.mode = mode),
    ),
    h(
      'div',
      'menu',
      button('Rechercher une partie', () =>
        options.onSearch({
          address: options.servedByServer ? '' : address.value,
          name: name.value,
          mode: picked.mode,
        }),
      ),
      button('Retour', options.onBack, 'secondary'),
    ),
  );
};

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export interface SearchingScreen {
  quick: QuickMatchInfo;
  /** Players already in the match being formed (bots included). */
  found: number;
  /** Seconds since the search started. */
  elapsed: number;
  onFillWithBots: () => void;
  onCancel: () => void;
  /** An astuce to read while waiting. */
  tip: string;
}

/** While matchmaking looks for players: who is found, how long it should take, and how to stop waiting. */
export const searching = ({ quick, found, elapsed, onFillWithBots, onCancel, tip }: SearchingScreen) =>
  panel(
    title('Recherche…'),
    tagline(`${quick.ranked ? 'Classé ' : ''}${quick.mode} · ${found}/${quick.needed} joueurs`),
    h('div', 'party-code', clock(elapsed)),
    h(
      'p',
      'hint',
      quick.estimate === null
        ? 'Temps d’attente estimé : on le saura après les premières parties.'
        : `Temps d’attente estimé : environ ${clock(quick.estimate)}.`,
    ),
    h('p', 'loading-tip', tip),
    h(
      'div',
      'menu',
      // Ranked: real players only.
      ...(quick.ranked ? [] : [button('Compléter avec des bots', onFillWithBots, 'secondary')]),
      button('Annuler', onCancel, 'secondary'),
    ),
  );
