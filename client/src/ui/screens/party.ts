import {
  CODE_LENGTH,
  DIFFICULTIES,
  MAX_TEAM_SIZE,
  type Difficulty,
  type KitId,
  type LobbyInfo,
  type PlayerId,
  type Section,
  type StadiumId,
  type Team,
  type UltiKind,
} from '@crazy-strikerz/shared';
import { teamColor, teamName } from '../../teams.ts';
import { button, choice, h, panel, tagline, title } from '../components.ts';
import { DIFFICULTY_LABELS, DURATION_OPTIONS, ULTI_LABELS } from './labels.ts';
import { stadiumPicker } from './stadiums.ts';
import { kitPicker } from './kits.ts';
import { ultiCards } from './ulti-draft.ts';

const MAX_SPECTATORS = 5;

const textInput = (value: string, placeholder: string, maxLength: number) => {
  const input = h('input', 'text-input');
  Object.assign(input, { value, placeholder, maxLength, spellcheck: false });
  return input;
};

export interface PartyJoinOptions {
  /** True when this page was served by a game server (LAN host or online): no address to type. */
  servedByServer: boolean;
  address: string;
  name: string;
  /** Signed in: the pseudo is the account's. */
  nameLocked: boolean;
  /** Pre-filled when the page was opened from a shared link. */
  code: string;
  error?: string;
  onCreate: (address: string, name: string) => void;
  onJoin: (address: string, code: string, name: string) => void;
  /** Application only: play on the wifi, this computer or a friend's being the server. */
  lan?: { shown: boolean; onShow: (lan: boolean) => void; onHost: (name: string) => void };
  onBack: () => void;
}

/** Create a private party, or join one with the code a friend gave. */
export const partyJoin = (options: PartyJoinOptions) => {
  const name = textInput(options.name, 'Ton pseudo', 16);
  name.disabled = options.nameLocked;
  const address = textInput(options.address, '192.168.1.23:2567', 80);
  const code = textInput(options.code, 'ABCDE', CODE_LENGTH);
  code.classList.add('code-input');
  const { lan } = options;
  let onLan = lan?.shown ?? false;
  const serverAddress = () => (options.servedByServer && !onLan ? '' : address.value);
  const join = () => options.onJoin(serverAddress(), code.value, name.value);
  const addressField = h('label', 'field', h('span', 'field-label', 'Adresse du serveur'), address);
  const create = button('Créer une partie', () =>
    onLan ? lan?.onHost(name.value) : options.onCreate(serverAddress(), name.value),
  );
  const showSide = () => {
    addressField.hidden = options.servedByServer && !onLan;
    create.textContent = onLan ? 'Héberger en LAN' : 'Créer une partie';
  };
  showSide();
  code.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') join();
  });

  return panel(
    title('Partie privée'),
    ...(options.error ? [h('p', 'error', options.error)] : []),
    h('label', 'field', h('span', 'field-label', 'Pseudo'), name),
    ...(lan
      ? [
          choice(
            'Où ?',
            [
              { value: false, label: 'En ligne' },
              { value: true, label: 'En LAN (même wifi)' },
            ],
            onLan,
            (side) => {
              onLan = side;
              lan.onShow(side);
              showSide();
            },
          ),
        ]
      : []),
    h('div', 'menu', create),
    h('p', 'separator', 'ou'),
    addressField,
    h('label', 'field', h('span', 'field-label', 'Code de la partie'), code),
    h('div', 'menu', button('Rejoindre', join), button('Retour', options.onBack, 'secondary')),
  );
};

export const partyConnecting = (tip: string) => panel(title('Connexion…'), h('p', 'loading-tip', tip));

export interface LobbyScreen {
  lobby: LobbyInfo;
  me: PlayerId;
  /** Links that open the party directly: the host's local addresses in LAN, the game's address online. */
  share: { lan: boolean; links: string[] };
  botLevel: Difficulty;
  onMove: (section: Section) => void;
  onAddBot: (team: Team) => void;
  onRemoveBot: (id: PlayerId) => void;
  onBotLevel: (difficulty: Difficulty) => void;
  onDuration: (duration: number) => void;
  onKit: (team: Team, kit: KitId) => void;
  onUlti: (ulti: UltiKind) => void;
  onFiesta: (fiesta: boolean) => void;
  onVote: (stadium: StadiumId) => void;
  onStart: () => void;
  onQuit: () => void;
}

/** The lobby of a private party: Équipe 1, Équipe 2 and Spectateurs, the bots, and the host's settings. */
export const lobbyScreen = (screen: LobbyScreen) => {
  const { lobby, me } = screen;
  const isHost = lobby.hostId === me;
  const self = lobby.members.find((m) => m.id === me);
  const mine = self?.section;

  const column = (section: Section) => {
    const members = lobby.members.filter((m) => m.section === section);
    const bots = lobby.bots.filter((b) => b.team === section);
    const size = members.length + bots.length;
    const max = section === 'spectators' ? MAX_SPECTATORS : MAX_TEAM_SIZE;
    const heading = h(
      'div',
      'lobby-heading',
      section === 'spectators' ? 'Spectateurs' : `Équipe ${section + 1} · ${teamName(section)}`,
      h('span', 'lobby-count', `${size}/${max}`),
    );
    const col = h('div', 'lobby-column', heading);
    if (section !== 'spectators') col.style.setProperty('--team', teamColor(section));

    for (const member of members) {
      const tags = [
        member.id === me ? 'toi' : '',
        member.id === lobby.hostId ? 'hôte' : '',
        member.connected ? '' : 'déconnecté',
      ].filter(Boolean);
      const row = h(
        'div',
        `lobby-member${member.id === me ? ' me' : ''}`,
        member.name,
        h('span', 'lobby-ulti', ULTI_LABELS[member.ulti]),
        ...(member.level !== null ? [h('span', 'level-badge small', `Nv ${member.level}`)] : []),
      );
      if (tags.length) row.append(h('span', 'lobby-tags', tags.join(' · ')));
      col.append(row);
    }
    for (const bot of bots) {
      const row = h('div', 'lobby-member bot', `Bot ${DIFFICULTY_LABELS[bot.difficulty]}`);
      if (isHost) row.append(button('Retirer', () => screen.onRemoveBot(bot.id), 'secondary'));
      col.append(row);
    }

    const actions = h('div', 'lobby-actions');
    if (mine !== section && size < max)
      actions.append(button('Rejoindre', () => screen.onMove(section), 'secondary'));
    if (isHost && section !== 'spectators' && size < max)
      actions.append(button('+ Bot', () => screen.onAddBot(section), 'secondary'));
    col.append(actions);
    return col;
  };

  const share = [
    h(
      'p',
      'hint',
      screen.share.lan ? 'Envoie ce lien à tes potes (même wifi) :' : 'Envoie ce lien à tes potes :',
    ),
    h('div', 'addresses', ...screen.share.links.map((link) => h('code', '', link))),
  ];

  const teams = (team: Team) =>
    lobby.members.filter((m) => m.section === team).length + lobby.bots.filter((b) => b.team === team).length;
  const canStart = teams(0) > 0 && teams(1) > 0;

  return h(
    'div',
    'panel wide',
    tagline('Code de la partie'),
    h('div', 'party-code', lobby.code),
    ...share,
    h('div', 'lobby-columns', column(0), column(1), column('spectators')),
    stadiumPicker({
      label: 'Vote pour le stade',
      selected: lobby.votes[me] ?? null,
      onPick: screen.onVote,
      votes: {
        counts: Object.values(lobby.votes).reduce<Partial<Record<StadiumId, number>>>(
          (all, id) => ({ ...all, [id]: (all[id] ?? 0) + 1 }),
          {},
        ),
        leader: lobby.stadium,
      },
    }),
    ...(self && mine !== 'spectators' && !lobby.fiesta
      ? [
          h(
            'div',
            'field',
            h('span', 'field-label', 'Ton ulti (2v2 et 3v3)'),
            ultiCards(self.ulti, screen.onUlti, true).grid,
          ),
        ]
      : []),
    ...(isHost
      ? [
          choice(
            'Règles',
            [
              { value: false, label: 'Classique (ultis)' },
              { value: true, label: 'Fiesta (objets)' },
            ],
            lobby.fiesta,
            screen.onFiesta,
          ),
          ...(lobby.fiesta && Math.max(teams(0), teams(1)) < 2
            ? [h('p', 'hint', 'La Fiesta demande au moins 2 joueurs ou bots dans une équipe.')]
            : []),
          choice(
            'Niveau des bots ajoutés',
            DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] })),
            screen.botLevel,
            screen.onBotLevel,
          ),
          choice('Durée du match', DURATION_OPTIONS, lobby.duration, screen.onDuration),
          h(
            'div',
            'kit-pickers',
            kitPicker('Couleur équipe 1', lobby.kits[0], (kit) => screen.onKit(0, kit)),
            kitPicker('Couleur équipe 2', lobby.kits[1], (kit) => screen.onKit(1, kit)),
          ),
        ]
      : [
          h(
            'p',
            'hint',
            `${lobby.fiesta ? 'Mode Fiesta' : 'Mode classique'} · ${lobby.duration / 60} min. L'hôte lance la partie.`,
          ),
        ]),
    h(
      'div',
      'menu',
      ...(isHost
        ? [
            canStart
              ? button('Lancer la partie', screen.onStart)
              : h('p', 'hint', 'Il faut au moins un joueur ou un bot dans chaque équipe.'),
          ]
        : []),
      button('Quitter', screen.onQuit, 'secondary'),
    ),
  );
};

/** The match starts: one click to capture the mouse (browsers require it) and play, or watch. */
export const matchReady = (spectator: boolean, onPlay: () => void) =>
  panel(
    title('Le match commence !'),
    ...(spectator ? [tagline('Tu regardes le match en spectateur')] : []),
    h('div', 'menu', button(spectator ? 'Regarder' : 'Jouer', onPlay)),
  );
