import { ULTI_KINDS, type BalanceInfo, type UltiBalance, type UltiKind } from '@crazy-strikerz/shared';
import { button, h, panel, title } from '../components.ts';
import { ULTI_LABELS } from './labels.ts';

/** A share as "47 %". */
export const percent = (rate: number): string => `${Math.round(rate * 100)} %`;

/** How a win rate reads: balanced between 45 and 55 %, too strong or too weak outside. */
export const verdict = (balance: UltiBalance): 'équilibré' | 'trop fort' | 'trop faible' | '—' => {
  if (balance.wins + balance.losses === 0) return '—';
  if (balance.winRate > 0.55) return 'trop fort';
  if (balance.winRate < 0.45) return 'trop faible';
  return 'équilibré';
};

const table = (ultis: Record<UltiKind, UltiBalance>) =>
  h(
    'table',
    'summary-table',
    h(
      'thead',
      '',
      h(
        'tr',
        '',
        ...['Ulti', 'Utilisations', 'But dans les 5 s', 'Victoires', 'Verdict'].map((t) => h('th', '', t)),
      ),
    ),
    h(
      'tbody',
      '',
      ...ULTI_KINDS.map((kind) => {
        const u = ultis[kind];
        return h(
          'tr',
          '',
          h('td', 'summary-name', ULTI_LABELS[kind]),
          h('td', '', String(u.uses)),
          h('td', '', percent(u.goalRate)),
          h('td', '', percent(u.winRate)),
          h('td', `verdict ${verdict(u).replace(' ', '-')}`, verdict(u)),
        );
      }),
    ),
  );

/** Every ulti's figures: hundreds of bot matches simulated on the server, and the real matches played online. */
export const balanceScreen = (info: BalanceInfo | null, error: string | null, onBack: () => void) =>
  panel(
    title('Équilibrage des ultis'),
    error
      ? h('p', 'hint', error)
      : info === null
        ? h('p', 'hint', 'Chargement…')
        : h(
            'div',
            'balance',
            ...(info.simulation?.results ?? []).flatMap((result) => [
              h('h2', '', `Simulation ${result.mode} · ${result.matches} matchs de bots`),
              h('div', 'summary-scroll', table(result.ultis)),
            ]),
            h('h2', '', 'Matchs joués sur ce serveur'),
            ULTI_KINDS.some((k) => info.live[k].uses > 0)
              ? h('div', 'summary-scroll', table(info.live))
              : h('p', 'hint', 'Pas encore de match avec des ultis depuis le démarrage du serveur.'),
          ),
    h(
      'p',
      'hint',
      'Victoires : matchs gagnés par les équipes qui l’ont utilisé. Un ulti équilibré gagne entre 45 et 55 %.',
    ),
    h('div', 'menu', button('Retour', onBack, 'secondary')),
  );
