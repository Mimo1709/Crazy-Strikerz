import type { Tier } from '@crazy-strikerz/shared';
import { h } from '../components.ts';
import { icon, type IconName } from '../icons.ts';
import { logo } from './main-menu.ts';

/** One of the three places of the lobby. */
export type HomeSlot =
  | {
      kind: 'player';
      name: string;
      level: number | null;
      leader: boolean;
      ready: boolean | null;
      me: boolean;
      /** Shown in ranked only: the emblem of the player's rank next to the name. */
      tier: Tier | null;
    }
  | { kind: 'empty' };

/** Everything the lobby shows; `HomeView.update` redraws only what changed. */
export interface HomeState {
  slots: HomeSlot[];
  modeLabel: string;
  modeSub: string;
  canChangeMode: boolean;
  play: { label: string; variant: 'go' | 'ready' | 'waiting'; enabled: boolean };
  status: string | null;
  account: { label: string; level: number | null } | null;
  friends: { requests: number } | null;
  /** In a group of several: its size and whether the player can pick their ulti. */
  group: { size: number; ulti: boolean } | null;
  resume: boolean;
  tutorialInvite: boolean;
}

export interface HomeActions {
  onPlay: () => void;
  onMode: () => void;
  onInvite: () => void;
  onFriends: () => void;
  onAccount: () => void;
  onLeaveGroup: () => void;
  onUlti: () => void;
  onResume: () => void;
  onTutorial: () => void;
  onSkipTutorial: () => void;
  onProfile: () => void;
  onUltis: () => void;
  onControls: () => void;
  onSettings: () => void;
  onLeaderboard: () => void;
  onPatchNotes: () => void;
  onBalance: () => void;
}

const btn = (className: string, label: string, onClick: () => void) => {
  const node = h('button', className, label);
  node.addEventListener('click', onClick);
  return node;
};

/** The emblem of a rank (Bronze → Légende), its name as a tooltip. */
export const rankBadge = (tier: Tier): HTMLImageElement => {
  const img = h('img', 'rank-badge');
  img.src = `ranks/${tier.id}.png`;
  img.alt = tier.name;
  img.title = tier.name;
  return img;
};

const setText = (node: HTMLElement, text: string) => {
  if (node.textContent !== text) node.textContent = text;
};

/**
 * The lobby, home of the game: the 3D characters in the middle (drawn by the game), their names and the "+" of
 * the empty places over them, the mode and the play button bottom right. Built once: changes (a friend joins,
 * says ready…) only update the texts, so nothing flickers and no click is lost.
 */
export class HomeView {
  readonly element = h('div', 'home fresh');
  private readonly slots: HTMLElement[];
  private readonly friendsChip: HTMLButtonElement;
  private readonly friendsBadge = h('span', 'friends-badge');
  private readonly accountChip: HTMLButtonElement;
  private readonly accountName = h('span', 'chip-name');
  private readonly accountLevel = h('span', 'level-badge');
  private readonly invite: HTMLElement;
  private readonly groupBox: HTMLElement;
  private readonly groupTitle = h('span', 'home-group-title');
  private readonly ultiButton: HTMLButtonElement;
  private readonly resume: HTMLButtonElement;
  private readonly status = h('div', 'home-status');
  private readonly mode: HTMLButtonElement;
  private readonly modeLabel = h('span', 'home-mode-label');
  private readonly modeSub = h('span', 'home-mode-sub');
  private readonly play: HTMLButtonElement;
  private readonly drawer: HTMLElement;
  private readonly leave: HTMLButtonElement;

  constructor(actions: HomeActions) {
    this.slots = [0, 1, 2].map((i) => {
      const node = h('div', 'home-slot');
      node.dataset.slot = String(i);
      node.addEventListener('click', () => node.classList.contains('empty') && actions.onInvite());
      node.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && node.classList.contains('empty')) actions.onInvite();
      });
      return node;
    });
    this.friendsChip = h('button', 'chip friends-chip', icon('friends'), 'Amis', this.friendsBadge);
    this.friendsChip.addEventListener('click', actions.onFriends);
    this.accountChip = h('button', 'chip account-chip', this.accountName, this.accountLevel);
    this.accountChip.addEventListener('click', actions.onAccount);
    this.invite = h(
      'div',
      'home-invite',
      h('span', '', 'Première partie ?'),
      btn('pill primary', 'Faire le tutoriel', actions.onTutorial),
      btn('pill', 'Plus tard', actions.onSkipTutorial),
    );
    this.ultiButton = btn('pill', 'Mon ulti', actions.onUlti);
    this.groupBox = h('div', 'home-group', this.groupTitle, this.ultiButton);
    // The rest of the menu, in a drawer that slides from the left ("Plus" opens it).
    const item = (label: string, onClick: () => void) =>
      btn('drawer-item', label, () => {
        this.closeDrawer();
        onClick();
      });
    this.drawer = h(
      'nav',
      'home-drawer',
      btn('drawer-close', 'Fermer', () => this.closeDrawer()),
      item('Tutoriel', actions.onTutorial),
      item('Équilibrage des ultis', actions.onBalance),
      item('Nouveautés', actions.onPatchNotes),
    );
    // The most used screens, as big round buttons; the rest is behind "Plus".
    const round = (name: IconName, label: string, color: string, onClick: () => void) => {
      const node = h('button', `dock-btn ${color}`, icon(name), h('span', 'dock-label', label));
      node.setAttribute('aria-label', label);
      node.addEventListener('click', onClick);
      return node;
    };
    const dock = h(
      'div',
      'home-dock',
      round('profile', 'Profil', 'blue', actions.onProfile),
      round('trophy', 'Classement', 'yellow', actions.onLeaderboard),
      round('bolt', 'Ultis', 'purple', actions.onUltis),
      round('gamepad', 'Commandes', 'green', actions.onControls),
      round('gear', 'Réglages', 'grey', actions.onSettings),
      round('more', 'Plus', 'grey', () => this.drawer.classList.toggle('open')),
    );
    this.leave = btn('pill leave', 'Quitter le groupe', actions.onLeaveGroup);
    this.resume = btn('pill primary', 'Reprendre la partie', actions.onResume);
    this.mode = h(
      'button',
      'home-mode',
      h('span', 'home-mode-text', this.modeLabel, this.modeSub),
      h('span', 'home-mode-change', 'Changer'),
    );
    this.mode.addEventListener('click', actions.onMode);
    this.play = btn('home-play go', 'JOUER', actions.onPlay);

    this.element.append(
      h('div', 'home-top', logo()),
      h('div', 'home-chips', this.friendsChip, this.accountChip),
      h('div', 'home-slots', ...this.slots),
      this.invite,
      this.drawer,
      h('div', 'home-left', h('div', 'home-left-row', this.groupBox, this.leave), dock),
      h('div', 'home-right', this.resume, this.status, this.mode, this.play),
    );
    // The arrival animation plays once, when the game opens.
    setTimeout(() => this.element.classList.remove('fresh'), 1500);
  }

  update(state: HomeState): void {
    state.slots.forEach((slot, i) => this.updateSlot(this.slots[i]!, slot));

    this.friendsChip.hidden = state.friends === null;
    setText(this.friendsBadge, state.friends?.requests ? String(state.friends.requests) : '');
    this.friendsBadge.hidden = !state.friends?.requests;
    this.accountChip.hidden = state.account === null;
    if (state.account) {
      setText(this.accountName, state.account.label);
      this.accountLevel.hidden = state.account.level === null;
      setText(this.accountLevel, state.account.level === null ? '' : `Nv ${state.account.level}`);
    }

    this.invite.hidden = !state.tutorialInvite;
    this.groupBox.hidden = state.group === null;
    this.leave.hidden = state.group === null;
    if (state.group) setText(this.groupTitle, `Groupe ${state.group.size}/3`);
    this.ultiButton.hidden = !state.group?.ulti;
    this.resume.hidden = !state.resume;

    this.status.hidden = state.status === null;
    setText(this.status, state.status ?? '');
    setText(this.modeLabel, state.modeLabel);
    setText(this.modeSub, state.modeSub);
    this.mode.disabled = !state.canChangeMode;
    setText(this.play, state.play.label);
    const playClass = `home-play ${state.play.variant}`;
    if (this.play.className !== playClass) this.play.className = playClass;
    this.play.disabled = !state.play.enabled;
  }

  closeDrawer(): void {
    this.drawer.classList.remove('open');
  }

  /** The place of a player (name, level, ready) or an empty one ("+ Inviter"). */
  private updateSlot(node: HTMLElement, slot: HomeSlot): void {
    const key = JSON.stringify(slot);
    if (node.dataset.key === key) return;
    node.dataset.key = key;
    if (slot.kind === 'empty') {
      node.className = 'home-slot empty';
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', 'Inviter un ami');
      node.tabIndex = 0;
      node.replaceChildren(h('span', 'home-plus', '+'), h('span', 'home-slot-label', 'Inviter'));
      return;
    }
    node.style.height = '';
    node.style.width = '';
    node.className = `home-slot player${slot.me ? ' me' : ''}${slot.ready ? ' ready' : ''}`;
    node.removeAttribute('role');
    node.removeAttribute('aria-label');
    node.removeAttribute('tabindex');
    const sub = [
      slot.level === null ? 'Invité' : `Niveau ${slot.level}`,
      ...(slot.leader ? ['Chef'] : slot.ready === null ? [] : [slot.ready ? 'Prêt' : 'Pas prêt']),
    ].join(' · ');
    node.replaceChildren(
      h('span', 'home-slot-name', ...(slot.tier ? [rankBadge(slot.tier)] : []), slot.name),
      h('span', 'home-slot-sub', sub),
    );
  }
}
