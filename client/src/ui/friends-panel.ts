import type { FriendEntry, FriendsInfo } from '@crazy-strikerz/shared';
import { h } from './components.ts';

export interface FriendsPanelView {
  /** Null for a guest: friends need an account. */
  myTag: string | null;
  info: FriendsInfo;
  /** Friends already in the player's group (no invite button for them). */
  inGroup: string[];
  /** The group is full (3): no more invitations. */
  groupFull: boolean;
}

export interface FriendsPanelActions {
  onAdd: (tag: string) => void;
  onRespond: (tag: string, accept: boolean) => void;
  onRemove: (tag: string) => void;
  onInvite: (friend: FriendEntry) => void;
  onSignUp: () => void;
}

const STATUS = { online: 'En ligne', playing: 'En match', offline: 'Hors ligne' } as const;

/**
 * The friends panel, sliding in from the right like in most online games: the player's ID to copy, a field to
 * add a friend by theirs, requests received, then friends (online first) with an invite button.
 */
export class FriendsPanel {
  readonly element = h('aside', 'friends-panel');
  private view: FriendsPanelView | null = null;
  private draft = '';

  constructor(private readonly actions: FriendsPanelActions) {}

  get isOpen(): boolean {
    return this.element.classList.contains('open');
  }

  open(): void {
    this.element.classList.add('open');
    this.render();
  }

  close(): void {
    this.element.classList.remove('open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  update(view: FriendsPanelView): void {
    this.view = view;
    if (this.isOpen) this.render();
  }

  private render(): void {
    const view = this.view;
    const close = h('button', 'friends-close', 'Fermer');
    close.setAttribute('aria-label', 'Fermer');
    close.addEventListener('click', () => this.close());
    const head = h('div', 'friends-head', h('h2', '', 'Amis'), close);

    if (!view?.myTag) {
      const signUp = h('button', 'friends-btn primary', 'Créer un compte');
      signUp.addEventListener('click', this.actions.onSignUp);
      this.element.replaceChildren(
        head,
        h(
          'div',
          'friends-empty',
          h('p', '', 'Les amis ont besoin d’un compte : il te donne ton ID de joueur à partager.'),
          signUp,
        ),
      );
      return;
    }

    // My ID, to copy and send.
    const copy = h('button', 'friends-btn', 'Copier');
    copy.addEventListener('click', () => {
      void navigator.clipboard
        ?.writeText(`#${view.myTag}`)
        .then(() => (copy.textContent = 'Copié !'))
        .catch(() => (copy.textContent = 'Sélectionne-le'));
    });
    const mine = h(
      'div',
      'friends-id',
      h('span', 'friends-id-label', 'Ton ID'),
      h('span', 'friends-id-tag', `#${view.myTag}`),
      copy,
    );

    // Add by ID.
    const input = h('input', 'friends-input');
    Object.assign(input, {
      placeholder: 'ID d’un ami, ex. #K7Q2PX',
      maxLength: 10,
      spellcheck: false,
      value: this.draft,
    });
    input.addEventListener('input', () => (this.draft = input.value));
    const send = () => {
      if (!input.value.trim()) return;
      this.actions.onAdd(input.value);
      this.draft = '';
      input.value = '';
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') send();
    });
    const add = h('button', 'friends-btn primary', 'Ajouter');
    add.addEventListener('click', send);

    const row = (friend: FriendEntry, ...buttons: HTMLElement[]) =>
      h(
        'div',
        `friend ${friend.status}`,
        h('span', 'friend-dot'),
        h(
          'span',
          'friend-who',
          h('span', 'friend-name', friend.name),
          h('span', 'friend-sub', `Niveau ${friend.level} · #${friend.tag}`),
        ),
        ...buttons,
      );
    const small = (label: string, title: string, onClick: () => void, variant = '') => {
      const b = h('button', `friend-btn ${variant}`, label);
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', onClick);
      return b;
    };
    const section = (title: string, rows: HTMLElement[]) =>
      rows.length ? [h('div', 'friends-section', `${title} (${rows.length})`), ...rows] : [];

    const { friends, incoming, outgoing } = view.info;
    const online = friends.filter((f) => f.status !== 'offline');
    const offline = friends.filter((f) => f.status === 'offline');
    const content = h(
      'div',
      'friends-list',
      ...section(
        'Demandes reçues',
        incoming.map((f) =>
          row(
            f,
            small('✓', `Accepter ${f.name}`, () => this.actions.onRespond(f.tag, true), 'yes'),
            small('✕', `Refuser ${f.name}`, () => this.actions.onRespond(f.tag, false), 'no'),
          ),
        ),
      ),
      ...section(
        'En ligne',
        online.map((f) => {
          const status = h('span', 'friend-status', STATUS[f.status]);
          if (view.inGroup.includes(f.tag)) return row(f, h('span', 'friend-status', 'Dans ton groupe'));
          if (f.status === 'playing' || view.groupFull) return row(f, status);
          const invite = h('button', 'friends-btn primary', 'Inviter');
          invite.addEventListener('click', () => {
            invite.disabled = true;
            invite.textContent = 'Invité';
            this.actions.onInvite(f);
          });
          return row(f, invite);
        }),
      ),
      ...section(
        'Hors ligne',
        offline.map((f) =>
          row(
            f,
            small('✕', `Retirer ${f.name} de tes amis`, () => this.actions.onRemove(f.tag), 'no'),
          ),
        ),
      ),
      ...section(
        'Demandes envoyées',
        outgoing.map((f) =>
          row(
            { ...f, status: 'offline' },
            h('span', 'friend-status', 'En attente'),
            small('✕', `Annuler la demande à ${f.name}`, () => this.actions.onRemove(f.tag), 'no'),
          ),
        ),
      ),
    );
    const empty =
      friends.length + incoming.length + outgoing.length === 0
        ? [
            h(
              'p',
              'friends-empty',
              'Pas encore d’amis. Copie ton ID et envoie-le à tes potes, ou entre le leur ci-dessus : ils devront accepter.',
            ),
          ]
        : [];
    // A list update must not take the field away from the player typing in it.
    const typing = document.activeElement?.classList.contains('friends-input') ?? false;
    this.element.replaceChildren(head, mine, h('div', 'friends-add', input, add), ...empty, content);
    if (typing) input.focus();
  }
}
