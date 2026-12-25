import { levelOf, rankOf, tierOf, type AccountProfile } from '@crazy-strikerz/shared';
import { button, h, panel, title } from '../components.ts';
import { levelBadge, xpBar } from './progress.ts';

export interface ProfileScreen {
  /** The account signed in, or null for a guest. */
  account: AccountProfile | null;
  /** Accounts need the game server (not there with `npm run dev`). */
  accountsAvailable: boolean;
  /** A guest's pseudo, saved in the browser. */
  guestName: string;
  onGuestName: (name: string) => void;
  onLogin: () => void;
  onRegister: () => void;
  onLogout: () => void;
  onHistory: () => void;
  onLeaderboard: () => void;
  onBack: () => void;
}

const stat = (value: string | number, label: string) =>
  h('div', 'stat', h('span', 'stat-value', String(value)), h('span', 'stat-label', label));

/** The page of a player signed in: pseudo, level and rank, XP, and their main statistics. */
const accountPage = (account: AccountProfile, screen: ProfileScreen) => {
  const { level } = levelOf(account.xp);
  const rank = rankOf(level);
  const tier = tierOf(account.rating);
  const winRate = account.matches ? Math.round((100 * account.wins) / account.matches) : 0;
  const since = new Date(account.since).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return panel(
    h(
      'div',
      'profile-head',
      h('div', 'profile-avatar', account.name.slice(0, 1).toUpperCase()),
      h(
        'div',
        'profile-who',
        h('div', 'profile-name', account.name),
        h('div', 'profile-rank', levelBadge(account.xp), ` ${rank.name}`),
        h(
          'div',
          'profile-ranked',
          account.rankedMatches
            ? `Classé : ${tier.icon} ${tier.name} · ${account.rating} pts`
            : 'Classé : pas encore joué',
        ),
        h('div', 'profile-tag', `Ton ID : #${account.tag}`),
      ),
    ),
    xpBar(account.xp),
    h(
      'div',
      'stats',
      stat(account.matches, 'Matchs'),
      stat(account.wins, 'Victoires'),
      stat(account.draws, 'Nuls'),
      stat(account.losses, 'Défaites'),
      stat(account.goals, 'Buts'),
      stat(`${winRate} %`, 'Victoires'),
      stat(account.mvps, 'MVP'),
      stat(account.rankedMatches, 'Matchs classés'),
    ),
    h('p', 'hint', `Joueur depuis ${since}. Chaque match terminé rapporte de l’XP, même perdu.`),
    h(
      'div',
      'menu',
      h(
        'div',
        'menu row',
        button('Historique', screen.onHistory),
        button('Classement', screen.onLeaderboard),
      ),
      button('Retour', screen.onBack, 'secondary'),
      button('Se déconnecter', screen.onLogout, 'secondary'),
    ),
  );
};

/** A guest: their pseudo, and why an account is worth it. */
const guestPage = (screen: ProfileScreen) => {
  const name = h('input', 'text-input');
  Object.assign(name, {
    value: screen.guestName,
    placeholder: 'Ton pseudo',
    maxLength: 16,
    spellcheck: false,
  });
  name.addEventListener('input', () => screen.onGuestName(name.value.trim()));
  return panel(
    title('Profil'),
    h('label', 'field', h('span', 'field-label', 'Pseudo'), name),
    screen.accountsAvailable
      ? h(
          'div',
          'account-pitch',
          h('p', '', 'Un compte garde ton niveau, ton XP et tes stats, et te donne un ID pour tes amis.'),
          h(
            'div',
            'menu row',
            button('Créer un compte', screen.onRegister),
            button('Se connecter', screen.onLogin, 'secondary'),
          ),
        )
      : h('p', 'hint', 'Les comptes marchent sur le jeu en ligne et en LAN (npm run lan).'),
    h('div', 'menu', button('Retour', screen.onBack, 'secondary')),
  );
};

export const profileScreen = (screen: ProfileScreen) =>
  screen.account ? accountPage(screen.account, screen) : guestPage(screen);
