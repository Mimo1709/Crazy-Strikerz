import * as THREE from 'three';
import {
  BALL,
  CHANGELOG,
  GAME_VERSION,
  unseenNotes,
  levelOf,
  tierOf,
  contrastingKit,
  DEFAULT_KITS,
  matchResult,
  MATCH,
  formatClock,
  QUICK_CHAT,
  chillFactor,
  ULTI,
  canCounter,
  CLASH,
  fieldForTeamSize,
  halfLength,
  halfWidth,
  lerp,
  normalizeCode,
  TEAM_SIZE,
  vec3,
  type Difficulty,
  type FieldSize,
  type GroupInfo,
  type GameEvent,
  type GameState,
  type BalanceInfo,
  type LeaderboardEntry,
  type PatchNote,
  type MatchHistoryEntry,
  type MatchReport,
  type MatchPhase,
  type Mode,
  type PlayerId,
  type PlayerInput,
  type PlayerState,
  type StadiumId,
  type Team,
  type UltiKind,
  type Vec3,
} from '@crazy-strikerz/shared';
import { SoundBoard } from './audio/sound.ts';
import { ThirdPersonCamera } from './core/camera.ts';
import {
  applyQuality,
  applyTheme,
  createRenderer,
  fitToWindow,
  followShadow,
  type Stage,
} from './core/renderer.ts';
import { ResolutionGovernor } from './core/resolution.ts';
import { desktop, homeServer } from './desktop.ts';
import { PitchFx } from './render/pitch-fx.ts';
import { Juice, type Tier } from './core/juice.ts';
import { PostFx } from './core/post.ts';
import { loadSettings, saveSettings, type Settings } from './core/settings.ts';
import { buttonLabel, keyLabel, type KeyAction, type PadAction } from './input/bindings.ts';
import { BUTTON, GamepadInput, letterForButton, padButtonFor, FACE_BUTTONS } from './input/gamepad.ts';
import { AIM_PITCH_OFFSET, KeyboardMouseInput, MAX_PITCH, MIN_PITCH } from './input/keyboard-mouse.ts';
import { activate, goBack, moveFocus, nudgeSlider, type Direction } from './input/menu-nav.ts';
import { AccountClient } from './net/accounts.ts';
import { LobbyStage } from './render/lobby-stage.ts';
import type { Plate } from './render/nameplates.ts';
import { BallView } from './render/ball-view.ts';
import { Confetti } from './render/celebration.ts';
import { FiestaFx, ITEM_COLORS } from './render/fiesta-fx.ts';
import { drawItemIcons } from './render/item-icons.ts';
import { FieldView } from './render/field-view.ts';
import { Ghosts } from './render/ghosts.ts';
import { lookOf, PlayerView, type Mood } from './render/player-view.ts';
import { TrajectoryLine } from './render/trajectory-line.ts';
import { ULTI_COLORS, UltiFx } from './render/ulti-fx.ts';
import { setTeamKits, teamColor, teamKits } from './teams.ts';
import type { ClashView } from './ui/clash.ts';
import { describeBadNetwork } from './session/bad-network.ts';
import { LocalSession } from './session/local-session.ts';
import { GroupSession, type SeatReservation } from './session/group-session.ts';
import { SocialSession } from './session/social-session.ts';
import { FriendsPanel } from './ui/friends-panel.ts';
import { NetworkSession, normalizeAddress, resumableParty } from './session/network-session.ts';
import { ReplayRecorder } from './session/replay.ts';
import type { Session } from './session/session.ts';
import { tensionOf } from './session/tension.ts';
import { ITEM_LABELS, itemGuide } from './ui/screens/item-guide.ts';
import { botSetup, type BotMatchOptions } from './ui/screens/bot-setup.ts';
import { accountScreen } from './ui/screens/account.ts';
import { controlsScreen } from './ui/screens/controls.ts';
import { HomeView, type HomeSlot } from './ui/screens/home.ts';
import { homeModeLabel, modeSelect, type HomeMode } from './ui/screens/modes.ts';
import { xpGain } from './ui/screens/progress.ts';
import { ultiGuide } from './ui/screens/ulti-guide.ts';
import { endOfMatch } from './ui/screens/end-of-match.ts';
import { matchSummary, summaryRows } from './ui/screens/match-summary.ts';
import { historyScreen } from './ui/screens/history.ts';
import { patchNotes } from './ui/screens/patch-notes.ts';
import { balanceScreen } from './ui/screens/balance.ts';
import { leaderboardScreen, type LeaderboardScope } from './ui/screens/leaderboard.ts';
import { DIFFICULTY_LABELS, ULTI_LABELS } from './ui/screens/labels.ts';
import { matchmakingSetup, searching } from './ui/screens/matchmaking.ts';
import { lobbyScreen, matchReady, partyConnecting, partyJoin } from './ui/screens/party.ts';
import { pauseMenu } from './ui/screens/pause.ts';
import { profileScreen } from './ui/screens/profile.ts';
import { settingsScreen } from './ui/screens/settings.ts';
import { ultiDraft } from './ui/screens/ulti-draft.ts';
import { button, h, panel, tagline, title } from './ui/components.ts';
import { nextTip, MATCH_TIPS, randomLoadingTip } from './ui/tips.ts';
import { GameUI } from './ui/ui.ts';
import { DUMMY, TUTORIAL_STEPS, type TutorialKey } from './tutorial/tutorial.ts';
import { TutorialSession } from './tutorial/tutorial-session.ts';

const MAX_FRAME = 0.1;
/** At least this long between two tips of the first matches (seconds). */
const TIP_GAP = 12;
/** Holding a direction in a menu with a controller: first repeat after this, then every REPEAT seconds. */
const NAV_DELAY = 0.35;
const NAV_REPEAT = 0.13;
const GOAL_CELEBRATION = 3;
const SHIRT_NUMBERS = [10, 7, 9, 11, 8, 4];
/** Said when the same player scores several goals in a row. */
const STREAKS: Record<number, string> = {
  2: 'DOUBLÉ !',
  3: 'TRIPLÉ !',
  4: 'QUADRUPLÉ !',
  5: 'INARRÊTABLE !',
};

/** What the game server that served this page says about itself (see the server's /server-info). */
interface ServerInfo {
  lan: boolean;
  addresses: string[];
}

/** Far ahead of a player, where they aim. */
const aimed = (player: PlayerState): Vec3 =>
  vec3(player.position.x + Math.cos(player.yaw) * 20, 1.5, player.position.z + Math.sin(player.yaw) * 20);

/** Main loop: read the inputs, advance the session, react to events, draw the frame. */
export class Game {
  private session: Session | null = null;
  private readonly stage3d: Stage;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;
  private readonly post: PostFx;
  private readonly camera = new ThirdPersonCamera();
  private readonly input: KeyboardMouseInput;
  private readonly gamepad = new GamepadInput();
  /** The player's account (from the game server), or a guest. */
  private readonly accounts = new AccountClient();
  /** The group lobby this player is in, kept open during its matches. */
  private group: GroupSession | null = null;
  /** Friends, while signed in: who is online, requests, invitations. */
  private social: SocialSession | null = null;
  private socialConnecting = false;
  /** Last "in a match" sent to the friends. */
  private shownPlaying = false;
  private readonly friendsPanel = new FriendsPanel({
    onAdd: (tag) => this.social?.add(tag),
    onRespond: (tag, accept) => this.social?.respond(tag, accept),
    onRemove: (tag) => this.social?.remove(tag),
    onInvite: (friend) => void this.inviteFriend(friend.tag, friend.name),
    onSignUp: () => {
      this.friendsPanel.close();
      this.openAccount('register', () => this.showMainMenu());
    },
  });
  /** The lobby's characters. */
  private readonly stage = new LobbyStage();
  /** What the lobby's play button launches. */
  private home: HomeMode = { kind: 'quick', mode: '2v2' };
  /** The lobby's screen, built once. */
  private readonly homeView = new HomeView({
    onPlay: () => this.playHome(),
    onMode: () => this.openModes(),
    onInvite: () => this.openFriends(),
    onFriends: () => this.friendsPanel.toggle(),
    onAccount: () => {
      this.friendsPanel.close();
      if (this.accounts.signedIn) this.openProfile();
      else this.openAccount('login', () => this.showMainMenu());
    },
    onLeaveGroup: () => {
      this.leaveGroup();
      this.showMainMenu();
    },
    onUlti: () => this.pickGroupUlti(),
    onResume: () => {
      const ticket = resumableParty();
      if (ticket) void this.connect(() => NetworkSession.resume(ticket));
      else this.refreshHome();
    },
    onTutorial: () => this.startTutorial(),
    onSkipTutorial: () => {
      this.markTutorialDone();
      this.refreshHome();
    },
    onProfile: () => this.openProfile(),
    onUltis: () => this.openUltis(() => this.showMainMenu()),
    onControls: () => this.openControls(() => this.showMainMenu()),
    onSettings: () => this.openSettings(() => this.showMainMenu()),
    onLeaderboard: () => this.openLeaderboard('global', () => this.showMainMenu()),
    onPatchNotes: () => this.openPatchNotes(CHANGELOG),
    onBalance: () => this.openBalance(),
  });
  private shownGroup = -1;
  /** Goals of the player at this computer in the current match (for the XP against bots). */
  private myGoals = 0;
  /** When the last tip of the first matches was shown (game time). */
  private lastTip = -Infinity;
  /** The Commandes screen waits for a controller button. */
  private buttonWaiter: ((button: number | null) => void) | null = null;
  private axisWaiter: ((axis: number | null) => void) | null = null;
  /** A direction held in a menu with a controller, and when it moves again. */
  private nav: { direction: Direction | null; next: number } = { direction: null, next: 0 };
  private readonly sound = new SoundBoard();
  private readonly ui: GameUI;
  /** Rebuilt when a match is played on another pitch size (2v2 and 3v3 are bigger). */
  private field: FieldView;
  private readonly ball = new BallView();
  private readonly trajectory = new TrajectoryLine();
  private readonly confetti = new Confetti();
  private readonly ultiFx = new UltiFx();
  private readonly fiestaFx = new FiestaFx();
  private readonly pitchFx = new PitchFx();
  /** Fewer pixels when the computer cannot follow. */
  private readonly resolution = new ResolutionGovernor();
  /** Images skipped behind a full screen: the 3D is barely seen there. */
  private hiddenFrames = 0;
  private readonly replay = new ReplayRecorder();
  /** The replay on screen: the side of the goal, and the camera gliding after the ball. */
  private replayView = {
    side: 1,
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fresh: true,
    slow: false,
  };
  private replayKeyHeld = true;
  private frameEvents: GameEvent[] = [];
  /** What a spectator watches: the ball, the TV view, or a player. */
  private watching: 'ball' | 'tv' | PlayerId = 'ball';
  private watchHeld = { next: true, previous: true };
  private tvAt = new THREE.Vector3();
  /** Afterimages of the player doing a Dribble éclair. */
  private readonly ghosts = new Ghosts();
  private ghostIn = 0;
  private readonly players = new Map<PlayerId, PlayerView>();
  private settings: Settings = loadSettings();
  private botOptions: BotMatchOptions = {
    difficulty: 'normal',
    duration: 180,
    mode: '1v1',
    kit: this.settings.kit,
    fiesta: this.settings.fiesta,
    stadium: this.settings.stadium,
  };
  /** The game server that served this page (LAN host or online), or null in development. */
  private servedBy: ServerInfo | null = null;
  private party = {
    address: '',
    code: normalizeCode(new URLSearchParams(location.search).get('partie') ?? ''),
    botLevel: 'normal' as Difficulty,
    /** In the application: the party screen shows the LAN side. */
    lan: false,
    share: { lan: false, links: [] as string[] },
    shownLobby: -1,
  };
  /** Matchmaking: the last mode asked for (used again by "Rejouer"), and when the search started. */
  private quick = { mode: '2v2' as Mode, ranked: false, since: 0, shownSecond: -1, tip: '' };
  private latestInput: PlayerInput;
  private lastPhase: MatchPhase | null = null;
  /** Online, the "Le match commence !" screen was shown for the current match. */
  private matchAnnounced = false;
  private lastFrame = 0;
  private time = 0;
  /** Where players and ball were drawn last frame (for the effects triggered by events). */
  private drawnAt = new Map<PlayerId, Vec3>();
  private drawnBall: Vec3 = vec3(0, BALL.radius, 0);
  /** 0..1: how far the camera has moved from the player's view to the ulti's cinematic view. */
  private cinematicBlend = 0;
  /** Shake, hit-stop, flash and FOV kick of the events (game feel). */
  private readonly juice = new Juice();
  /** When each letter of the current clash first appeared on screen (performance.now), by index. */
  private letterShownAt = new Map<number, number>();
  /** Who scored the last goal of this match, and how many in a row. */
  private lastScorer: { id: PlayerId | null; count: number } = { id: null, count: 0 };
  /** 0..1: how close a goal is (the crowd and the music follow). */
  private tension = 0;
  /** 0..1: how white the air is (a Gel's blizzard). */
  private blizzard = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.stage3d = createRenderer(canvas);
    ({ renderer: this.renderer, scene: this.scene, sun: this.sun } = this.stage3d);
    this.field = new FieldView(fieldForTeamSize(1), this.settings.stadium, this.settings.quality);
    applyTheme(this.stage3d, this.field.theme);
    fitToWindow(this.renderer, this.camera.camera);
    this.post = new PostFx(this.renderer, this.scene, this.camera.camera);
    this.scene.add(
      this.field.group,
      this.ball.group,
      this.trajectory.group,
      this.confetti.mesh,
      this.ultiFx.group,
      this.ultiFx.lights,
      this.fiestaFx.group,
      this.pitchFx.group,
      this.ghosts.group,
      this.stage.group,
    );

    drawItemIcons(this.renderer);
    this.input = new KeyboardMouseInput(canvas);
    this.latestInput = this.input.sample();
    this.ui = new GameUI(uiRoot);
    this.listenToButtons(uiRoot);
    this.applySettings();
    this.input.onKey = (code) => this.onGameKey(code);
    uiRoot.append(this.friendsPanel.element);
    this.ui.chat.onSend = (message) => this.sendChat(message);
    this.ui.chat.onClose = () => {
      if (this.session?.status === 'playing' && this.ui.screen === null) this.capture();
    };
    this.accounts.onChange = () => {
      // Signed in, the pseudo is the account's everywhere.
      const profile = this.accounts.profile;
      if (profile && profile.name !== this.settings.name) {
        this.settings = { ...this.settings, name: profile.name };
        saveSettings(this.settings);
      }
      void this.syncSocial();
      this.updateFriends();
      if (this.ui.screen === 'menu') this.showMainMenu();
    };

    // Escape releases the mouse: during a match, that opens the pause menu.
    document.addEventListener('pointerlockchange', () => {
      const phase = this.session?.state.match.phase;
      if (
        this.session?.status === 'playing' &&
        !this.input.locked &&
        this.ui.screen === null &&
        phase !== 'ended'
      )
        this.openPause();
    });
    canvas.addEventListener('click', () => {
      if (this.session && !this.input.locked && this.ui.screen === null) this.capture();
    });

    // Browsers start audio only after a gesture: the first click anywhere starts the music of the menu.
    document.addEventListener('pointerdown', () => this.sound.unlock(), { once: true });

    this.showMainMenu();
    this.showNewPatchNotes();
    void this.detectServer().then(async () => {
      // Accounts live on the game server that served the page.
      this.accounts.setServer(this.servedBy ? homeServer() : null);
      if (this.ui.screen === 'menu') this.showMainMenu();
      // Opened from a shared link (…/?partie=ABCDE): straight to the party screen.
      if (this.party.code && this.ui.screen === 'menu') this.openParty();
      await this.accounts.restore();
      await this.syncSocial();
    });
  }

  /** Every button of the interface answers with a sound, with the mouse as with a controller. */
  private listenToButtons(root: HTMLElement): void {
    let last: Element | null = null;
    const over = (event: Event) => {
      const target =
        event.target instanceof Element ? event.target.closest('button, .home-slot.empty') : null;
      if (target && target !== last) this.sound.ui('move');
      last = target;
    };
    root.addEventListener('pointerover', over);
    root.addEventListener('focusin', over);
    root.addEventListener(
      'click',
      (event) => {
        const target =
          event.target instanceof Element ? event.target.closest('button, .home-slot.empty') : null;
        if (!target) return;
        const label = target.textContent ?? '';
        const back = /^(Retour|Annuler|Quitter|Fermer|Plus tard|Non merci)/.test(label);
        this.sound.ui(
          target.classList.contains('home-play') || label === 'Jouer' ? 'start' : back ? 'back' : 'select',
        );
      },
      true,
    );
  }

  start(): void {
    requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    const dt = this.lastFrame === 0 ? 0 : Math.min((now - this.lastFrame) / 1000, MAX_FRAME);
    if (this.lastFrame && this.resolution.update(now - this.lastFrame)) this.applyResolution();
    this.lastFrame = now;
    this.time += dt;

    this.juice.update(dt);
    this.readGamepad(dt);
    // Hit-stop: against bots the game itself almost stops for an instant; online the server runs the game,
    // so only the animations freeze (the positions keep coming).
    const slowed = dt * this.juice.timeScale;
    if (this.session) {
      this.latestInput = { ...this.sampleInput(dt), ...this.clashAnswer() };
      this.session.setInput(this.latestInput);
      this.frameEvents = this.session.update(this.session.kind === 'local' ? slowed : dt);
      for (const event of this.frameEvents) this.handle(event);
      this.watchSession();
      this.showTutorial();
    }
    this.watchGroup();
    this.watchPlaying();
    this.draw(slowed);
    requestAnimationFrame(this.frame);
  };

  // ── Screens ────────────────────────────────────────────────────────────────

  /**
   * The lobby, home of the game (like Fortnite or Valorant): the player's character in the middle, the friends of
   * the group next to them, "+" to invite, the mode bottom right and the big play button. Built once
   * (`HomeView`): coming back to it or a change in the group only updates it.
   */
  private showMainMenu(message?: string): void {
    this.endSession();
    setTeamKits(DEFAULT_KITS);
    if (this.ui.screen !== 'menu') this.ui.showScreen('menu', this.homeView.element, true);
    this.refreshHome();
    if (message) this.ui.notice(message, 6);
  }

  /** Redraws the lobby from the group, the account and the friends (only what changed). */
  private refreshHome(): void {
    const profile = this.accounts.profile;
    const group = this.group;
    const info = group?.info ?? null;
    const together = info !== null && info.members.length > 1;
    const leader = !info || info.leaderId === group?.me;
    // In a group, what the group plays is the leader's choice.
    if (info && together) this.home = this.groupHomeMode(info);
    const me = info?.members.find((m) => m.id === group?.me);
    const others = info?.members.filter((m) => m.id !== group?.me) ?? [];
    // In ranked, each signed-in player shows the emblem of their rank next to the name.
    const ranked = this.home.kind === 'ranked';
    const tier = (rating: number | null | undefined) =>
      ranked && rating !== null && rating !== undefined ? tierOf(rating) : null;
    const slots: HomeSlot[] = [
      {
        kind: 'player',
        name: profile?.name ?? (this.settings.name || 'Toi'),
        level: profile ? levelOf(profile.xp).level : null,
        leader: together && leader,
        // Alone, there is nobody to be ready for.
        ready: together && !leader ? (me?.ready ?? false) : null,
        me: true,
        tier: tier(profile?.rating),
      },
      ...[0, 1].map((i): HomeSlot => {
        const m = others[i];
        return m
          ? {
              kind: 'player',
              name: m.name,
              level: m.level,
              leader: m.id === info?.leaderId,
              ready: m.id === info?.leaderId ? null : m.ready,
              me: false,
              tier: tier(m.rating),
            }
          : { kind: 'empty' };
      }),
    ];
    this.stage.setMembers([
      { id: 'me', name: profile?.name ?? (this.settings.name || 'Toi'), kit: this.settings.kit },
      ...[0, 1].map((i) =>
        others[i] ? { id: others[i]!.id, name: others[i]!.name, kit: this.settings.kit } : null,
      ),
    ]);
    const waiting = others.filter((m) => !m.ready && m.id !== info?.leaderId);
    const searching = info?.status === 'searching';
    const { label, sub } = homeModeLabel(this.home);
    this.ui.chat.setVisible(together);
    this.ui.chat.setDocked(together);
    this.homeView.update({
      slots,
      modeLabel: label,
      modeSub: together ? `Groupe de ${info!.members.length}` : sub,
      canChangeMode: leader && !searching,
      play: searching
        ? { label: 'RECHERCHE…', variant: 'waiting', enabled: false }
        : together && !leader
          ? me?.ready
            ? { label: 'PAS PRÊT', variant: 'waiting', enabled: true }
            : { label: 'PRÊT', variant: 'ready', enabled: true }
          : { label: 'JOUER', variant: 'go', enabled: true },
      status: searching
        ? 'Recherche en cours…'
        : together && leader && waiting.length
          ? `En attente de ${waiting.map((m) => m.name).join(', ')}`
          : together && !leader
            ? 'Le chef lance la partie.'
            : null,
      account: !this.accounts.available
        ? null
        : profile
          ? { label: profile.name, level: levelOf(profile.xp).level }
          : { label: 'Se connecter', level: null },
      friends: this.accounts.signedIn ? { requests: this.social?.info.incoming.length ?? 0 } : null,
      group: together ? { size: info!.members.length, ulti: info!.mode !== '1v1' && !leader } : null,
      resume: resumableParty() !== null,
      tutorialInvite: !this.settings.tutorialDone && !together,
    });
  }

  /** What the group plays, as the lobby's mode. */
  private groupHomeMode(info: GroupInfo): HomeMode {
    return info.kind === 'quick' || info.kind === 'ranked'
      ? { kind: info.kind, mode: info.mode }
      : { kind: info.kind };
  }

  /** JOUER (or PRÊT for a member of a group). */
  private playHome(): void {
    const group = this.group;
    const info = group?.info;
    const together = info !== undefined && info !== null && info.members.length > 1;
    if (together && info.leaderId !== group!.me) {
      const me = info.members.find((m) => m.id === group!.me);
      group!.setReady(!me?.ready);
      return;
    }
    const mode = this.home;
    if (together) {
      // The leader starts for the whole group.
      if (mode.kind === 'quick' || mode.kind === 'ranked')
        return this.throughVestiaire(
          mode.mode,
          'Lancer la recherche',
          () => {
            group!.setUlti(this.settings.ulti);
            group!.search({ kind: mode.kind });
            this.showMainMenu();
          },
          () => this.showMainMenu(),
        );
      if (mode.kind === 'party') {
        group!.search({ kind: 'party', duration: this.botOptions.duration });
        return;
      }
      if (mode.kind === 'bots') return this.openBotSetup();
    }
    switch (mode.kind) {
      case 'ranked':
      case 'quick':
        if (mode.kind === 'ranked' && !this.accounts.signedIn)
          return this.openAccount('login', () => this.showMainMenu());
        this.quick.mode = mode.mode;
        this.quick.ranked = mode.kind === 'ranked';
        this.throughVestiaire(
          mode.mode,
          'Rechercher',
          () => this.searchMatch(),
          () => this.showMainMenu(),
        );
        return;
      case 'bots':
        return this.openBotSetup();
      case 'party':
        return this.openParty();
      case 'tutorial':
        return this.startTutorial();
    }
  }

  private openModes(): void {
    this.friendsPanel.close();
    this.ui.showScreen(
      'modes',
      modeSelect({
        current: this.home,
        groupSize: this.group?.info?.members.length ?? 1,
        signedIn: this.accounts.signedIn,
        onPick: (mode) => {
          this.home = mode;
          if (mode.kind === 'quick' || mode.kind === 'ranked') this.quick.mode = mode.mode;
          // The group follows the leader's choice.
          const info = this.group?.info;
          if (info && info.leaderId === this.group!.me) {
            if (mode.kind === 'quick' || mode.kind === 'ranked') this.group!.setMode(mode.mode, mode.kind);
            else if (mode.kind === 'party' || mode.kind === 'bots') this.group!.setMode(info.mode, mode.kind);
          }
          this.showMainMenu();
        },
        onBack: () => this.showMainMenu(),
      }),
    );
  }

  /** A member of the group picks the ulti they bring (the leader picks it when starting the search). */
  private pickGroupUlti(): void {
    const mode = this.group?.info?.mode ?? '2v2';
    this.throughVestiaire(
      mode,
      'Valider',
      () => {
        this.group?.setUlti(this.settings.ulti);
        this.showMainMenu();
      },
      () => this.showMainMenu(),
    );
  }

  /** Leaves a match: back to the lobby (with the group, if any). */
  private leaveMatch(message?: string): void {
    this.showMainMenu(message);
  }

  /** Signing in or creating an account; `back` is where to go afterwards. */
  private openAccount(mode: 'login' | 'register', back: () => void): void {
    this.ui.showScreen(
      'account',
      accountScreen({
        mode,
        name: this.settings.name,
        onSubmit: async (chosen, name, password) => {
          if (chosen === 'login') await this.accounts.login(name, password);
          else await this.accounts.register(name, password);
          this.ui.notice(
            chosen === 'login'
              ? `Content de te revoir, ${this.accounts.profile?.name} !`
              : `Bienvenue ${this.accounts.profile?.name} ! Chaque match te rapporte de l’XP.`,
          );
          back();
        },
        onBack: back,
      }),
    );
  }

  private openUltis(back: () => void): void {
    this.ui.showScreen('ultis', ultiGuide(back, this.settings.ulti));
  }

  /** Keys and controller buttons, every one can be changed. */
  private openControls(back: () => void): void {
    this.ui.showScreen(
      'controls',
      controlsScreen({
        bindings: this.settings.bindings,
        layout: this.input.layout,
        gamepad: this.gamepad.connected,
        waitButton: () =>
          new Promise<number | null>((resolve) => {
            this.buttonWaiter?.(null);
            const timer = setTimeout(() => finish(null), 8000);
            const finish = (button: number | null) => {
              clearTimeout(timer);
              this.buttonWaiter = null;
              resolve(button);
            };
            this.buttonWaiter = finish;
          }),
        waitAxis: () =>
          new Promise<number | null>((resolve) => {
            this.axisWaiter?.(null);
            this.gamepad.firstMovedAxis();
            const timer = setTimeout(() => finish(null), 8000);
            const finish = (axis: number | null) => {
              clearTimeout(timer);
              this.axisWaiter = null;
              resolve(axis);
            };
            this.axisWaiter = finish;
          }),
        onChange: (bindings) => {
          this.settings = { ...this.settings, bindings };
          saveSettings(this.settings);
          this.applySettings();
        },
        onBack: back,
      }),
    );
  }

  /** Against bots: alone (in the browser), or with the group (on the server, the friends in the same team). */
  private openBotSetup(): void {
    this.friendsPanel.close();
    const group = this.group;
    const size = group?.info && group.info.members.length > 1 ? group.info.members.length : 1;
    this.ui.showScreen(
      'bot-setup',
      botSetup(
        this.botOptions,
        (options) => {
          this.botOptions = options;
          this.settings = {
            ...this.settings,
            kit: options.kit,
            fiesta: options.fiesta,
            stadium: options.stadium,
          };
          saveSettings(this.settings);
          this.throughVestiaire(
            options.mode,
            'Jouer',
            () => {
              if (size === 1 || !group) return this.startBotMatch();
              group.setUlti(this.settings.ulti);
              group.setMode(options.mode, 'bots');
              group.search({
                kind: 'bots',
                difficulty: options.difficulty,
                duration: options.duration,
                fiesta: options.fiesta,
                stadium: options.stadium,
              });
              this.showMainMenu();
            },
            () => this.openBotSetup(),
            options.fiesta,
          );
        },
        () => this.showMainMenu(),
        size,
      ),
    );
  }

  private startBotMatch(): void {
    const options = this.botOptions;
    // The player's colours, and a contrasting kit for the bots.
    setTeamKits([options.kit, contrastingKit(options.kit)]);
    this.startSession(new LocalSession({ ...options, ulti: this.settings.ulti }));
    const bots = TEAM_SIZE[options.mode];
    const level = DIFFICULTY_LABELS[options.difficulty];
    this.ui.hud.setLabels(
      bots === 1 ? 'Toi' : `Toi + ${bots - 1} bot${bots > 2 ? 's' : ''}`,
      bots === 1 ? `Bot · ${level}` : `${bots} bots · ${level}`,
    );
    this.capture();
  }

  /**
   * The vestiaire before a 2v2 or 3v3 match: the player picks the ulti they bring, then `next` runs.
   * A 1v1 and a Fiesta match have no ulti, so they go straight on.
   */
  private throughVestiaire(
    mode: Mode,
    confirm: string,
    next: () => void,
    back: () => void,
    fiesta = false,
  ): void {
    if (mode === '1v1' || fiesta) return next();
    this.ui.showScreen(
      'vestiaire',
      ultiDraft({
        mode,
        initial: this.settings.ulti,
        confirm,
        onConfirm: (ulti) => {
          this.saveUlti(ulti);
          next();
        },
        onBack: back,
      }),
    );
  }

  /** The last ulti picked is remembered, to be the one selected next time. */
  private saveUlti(ulti: UltiKind): void {
    this.settings = { ...this.settings, ulti };
    saveSettings(this.settings);
  }

  private openParty(error?: string): void {
    this.ui.showScreen(
      'party',
      partyJoin({
        servedByServer: this.servedBy !== null || desktop !== null,
        address: this.party.address,
        name: this.settings.name,
        nameLocked: this.accounts.signedIn,
        code: this.party.code,
        error,
        onCreate: (address, name) =>
          void this.connect(
            (url) =>
              NetworkSession.create(
                url,
                name,
                this.botOptions.duration,
                this.settings.ulti,
                this.tokenFor(url),
              ),
            address,
            name,
          ),
        onJoin: (address, typed, name) => {
          const code = normalizeCode(typed);
          this.party.code = code;
          if (code === '') {
            this.openParty('Entre le code de la partie (5 lettres).');
            return;
          }
          void this.connect(
            (url) => NetworkSession.join(url, code, name, this.settings.ulti, this.tokenFor(url)),
            address,
            name,
            () =>
              this.openParty(
                `Impossible de rejoindre la partie ${code} : vérifie le code (la partie est peut-être pleine ou terminée).`,
              ),
          );
        },
        lan: desktop
          ? {
              shown: this.party.lan,
              onShow: (lan) => (this.party.lan = lan),
              onHost: (name) => void this.hostLan(name),
            }
          : undefined,
        onBack: () => this.showMainMenu(),
      }),
    );
  }

  /** The account only exists on its own server: its token is never shown to a friend's LAN server. */
  private tokenFor(serverUrl: string): string | null {
    return serverUrl === homeServer() ? this.accounts.sessionToken : null;
  }

  /** "Héberger en LAN" (application only): this computer becomes the server of the party. */
  private async hostLan(name: string): Promise<void> {
    let address: string;
    try {
      address = await desktop!.hostLan();
    } catch {
      this.openParty('Impossible de lancer la partie en LAN sur ce PC.');
      return;
    }
    await this.connect(
      (url) => NetworkSession.create(url, name, this.botOptions.duration, this.settings.ulti, null),
      address,
      name,
    );
    this.party.address = '';
  }

  /** Connects to a party (new, joined by code, or resumed) and shows its lobby. */
  private async connect(
    open: (serverUrl: string) => Promise<NetworkSession>,
    address = '',
    name = this.settings.name,
    retry: (error: string) => void = (error) => this.openParty(error),
  ): Promise<void> {
    if (name.trim() !== this.settings.name) {
      this.settings = { ...this.settings, name: name.trim() };
      saveSettings(this.settings);
    }
    this.party.address = address;
    let serverUrl: string;
    try {
      serverUrl = normalizeAddress(address, homeServer());
    } catch {
      retry(`« ${address} » n'est pas une adresse valide.`);
      return;
    }
    this.quick.tip = randomLoadingTip();
    this.ui.showScreen('connecting', partyConnecting(this.quick.tip));
    let session: NetworkSession;
    try {
      session = await open(serverUrl);
    } catch {
      retry(
        desktop && !address
          ? 'Impossible de joindre le serveur en ligne. Vérifie ta connexion à Internet, puis réessaie.'
          : `Impossible de joindre le serveur ${address || location.host}. En LAN, l'hôte a-t-il lancé sa partie, sur le même wifi ?`,
      );
      return;
    }
    session.onDisconnect = () => this.leaveMatch('La connexion avec la partie a été perdue.');
    session.onNotice = (text) => this.ui.notice(text);
    session.onChat = (message) => this.ui.chat.add(message);
    session.onProgress = (progress) => {
      this.showXp(xpGain(progress));
      void this.accounts.refresh();
    };
    this.startSession(session);
    // Not the links of the party before, while the server gives its own.
    this.party.share = { lan: false, links: [] };
    this.party.shownLobby = -1;
    this.quick.since = performance.now();
    this.quick.shownSecond = -1;
    void this.loadShareLinks(serverUrl);
  }

  /** The account's page (level, rank, statistics), or a guest's pseudo and why an account is worth it. */
  private openProfile(): void {
    this.showProfile();
    // The latest statistics (a match may have ended on another device).
    if (this.accounts.signedIn)
      void this.accounts.refresh().then(() => {
        if (this.ui.screen === 'profile' && this.accounts.signedIn) this.showProfile();
      });
  }

  private showProfile(): void {
    this.ui.showScreen(
      'profile',
      profileScreen({
        account: this.accounts.profile,
        accountsAvailable: this.accounts.available,
        guestName: this.settings.name,
        onGuestName: (name) => {
          this.settings = { ...this.settings, name };
          saveSettings(this.settings);
        },
        onLogin: () => this.openAccount('login', () => this.openProfile()),
        onRegister: () => this.openAccount('register', () => this.openProfile()),
        onLogout: () => {
          void this.accounts.logout().then(() => this.openProfile());
        },
        onHistory: () => this.openHistory(),
        onLeaderboard: () => this.openLeaderboard('global', () => this.openProfile()),
        onBack: () => this.showMainMenu(),
      }),
    );
  }

  /** What changed in the game. */
  private openPatchNotes(notes: readonly PatchNote[]): void {
    this.ui.showScreen(
      'patch-notes',
      patchNotes(notes, () => this.showMainMenu()),
    );
  }

  /**
   * At start, once per new version: what changed since the player's last visit. A new player sees nothing (the
   * tutorial is for them): their version is just remembered.
   */
  private showNewPatchNotes(): void {
    const unseen = unseenNotes(this.settings.seenVersion);
    const firstVisit = this.settings.seenVersion === null;
    if (this.settings.seenVersion !== GAME_VERSION()) {
      this.settings = { ...this.settings, seenVersion: GAME_VERSION() };
      saveSettings(this.settings);
    }
    if (!firstVisit && unseen.length) this.openPatchNotes(unseen);
  }

  /** The win rate and goals of every ulti: simulated bot matches and the real ones. */
  private openBalance(): void {
    const show = (info: BalanceInfo | null, error: string | null) =>
      this.ui.showScreen(
        'balance',
        balanceScreen(info, error, () => this.showMainMenu()),
      );
    show(null, this.accounts.available ? null : 'Les statistiques demandent le serveur du jeu.');
    if (!this.accounts.available) return;
    void this.accounts
      .balance()
      .then((info) => this.ui.screen === 'balance' && show(info, null))
      .catch((error: Error) => this.ui.screen === 'balance' && show(null, error.message));
  }

  /** The latest matches of the account. */
  private openHistory(): void {
    const show = (entries: MatchHistoryEntry[] | null, error?: string) =>
      this.ui.showScreen('history', historyScreen({ entries, error, onBack: () => this.openProfile() }));
    show(null);
    void this.accounts
      .history()
      .then((entries) => this.ui.screen === 'history' && show(entries))
      .catch((error: Error) => this.ui.screen === 'history' && show(null, error.message));
  }

  /** The ranked leaderboard, everybody or between friends. */
  private openLeaderboard(scope: LeaderboardScope, back: () => void): void {
    const show = (entries: LeaderboardEntry[] | null, error?: string) =>
      this.ui.showScreen(
        'leaderboard',
        leaderboardScreen({
          scope,
          entries,
          error,
          signedIn: this.accounts.signedIn,
          onScope: (next) => this.openLeaderboard(next, back),
          onBack: back,
        }),
      );
    show(null);
    if (!this.accounts.available) return show(null, 'Le classement demande le serveur du jeu.');
    void this.accounts
      .leaderboard(scope)
      .then((entries) => this.ui.screen === 'leaderboard' && show(entries))
      .catch((error: Error) => this.ui.screen === 'leaderboard' && show(null, error.message));
  }

  /** "Jouer": choose a mode, then the server looks for other players. */
  private openMatchmaking(error?: string): void {
    this.ui.showScreen(
      'matchmaking',
      matchmakingSetup({
        servedByServer: this.servedBy !== null || desktop !== null,
        address: this.party.address,
        name: this.settings.name,
        nameLocked: this.accounts.signedIn,
        mode: this.quick.mode,
        error,
        onSearch: ({ address, name, mode }) => {
          this.quick.mode = mode;
          this.throughVestiaire(
            mode,
            'Rechercher une partie',
            () => this.searchMatch(address, name),
            () => this.openMatchmaking(),
          );
        },
        onBack: () => this.showMainMenu(),
      }),
    );
  }

  private searchMatch(address = this.party.address, name = this.settings.name): void {
    const { mode } = this.quick;
    void this.connect(
      (url) =>
        NetworkSession.quick(
          url,
          mode,
          name,
          this.settings.ulti,
          this.accounts.sessionToken,
          this.quick.ranked,
        ),
      address,
      name,
      (error) => this.openMatchmaking(error),
    );
  }

  /** Waiting for a quick match: redrawn every second for the timer. */
  private showSearching(session: NetworkSession): void {
    const quick = session.quick;
    const lobby = session.lobby;
    if (!quick || !lobby) return;
    const elapsed = (performance.now() - this.quick.since) / 1000;
    this.quick.shownSecond = Math.floor(elapsed);
    this.party.shownLobby = session.lobbyVersion;
    this.ui.showScreen(
      'searching',
      searching({
        quick,
        found: lobby.members.length + lobby.bots.length,
        elapsed,
        onFillWithBots: () => session.fillWithBots(),
        onCancel: () => this.leaveMatch(),
        tip: this.quick.tip,
      }),
    );
  }

  /** The links to send to friends: the host's wifi addresses on a local server, the game's address online. */
  private async loadShareLinks(serverUrl: string): Promise<void> {
    let info: ServerInfo = { lan: false, addresses: [] };
    try {
      info = (await (await fetch(`${serverUrl}/server-info`)).json()) as ServerInfo;
    } catch {
      // Without it, the lobby simply shows the address of the server.
    }
    // Local addresses come in LAN mode, or when this computer opened the game as "localhost".
    const local = info.addresses.length > 0;
    this.party.share = { lan: local, links: local ? info.addresses : [serverUrl] };
    this.party.shownLobby = -1;
  }

  private showLobby(session: NetworkSession): void {
    const lobby = session.lobby;
    if (!lobby) return;
    this.party.shownLobby = session.lobbyVersion;
    this.ui.showScreen(
      'lobby',
      lobbyScreen({
        lobby,
        me: session.localPlayerId,
        share: {
          lan: this.party.share.lan,
          links: this.party.share.links.map((base) => `${base}/?partie=${lobby.code}`),
        },
        botLevel: this.party.botLevel,
        onMove: (section) => session.moveTo(section),
        onAddBot: (team) => session.addBot(team, this.party.botLevel),
        onRemoveBot: (id) => session.removeBot(id),
        onBotLevel: (level) => (this.party.botLevel = level),
        onDuration: (duration) => session.setDuration(duration),
        onKit: (team, kit) => session.setKit(team, kit),
        onUlti: (ulti) => {
          this.saveUlti(ulti);
          session.setUlti(ulti);
        },
        onFiesta: (fiesta) => session.setFiesta(fiesta),
        onVote: (stadium) => session.vote(stadium),
        onStart: () => session.startMatch(),
        onQuit: () => this.showMainMenu(),
      }),
    );
  }

  private openPause(): void {
    if (!this.session) return;
    this.session.setPaused(true);
    this.ui.showScreen(
      'pause',
      pauseMenu({
        online: this.session.kind === 'network',
        tutorial: this.session instanceof TutorialSession,
        onResume: () => this.resume(),
        onControls: () => this.openControls(() => this.openPause()),
        onSettings: () => this.openSettings(() => this.openPause()),
        fiesta: this.session.state.fiesta,
        onUltis: () =>
          this.session?.state.fiesta
            ? this.ui.showScreen(
                'ultis',
                itemGuide(() => this.openPause()),
              )
            : this.openUltis(() => this.openPause()),
        onQuit: () => {
          if (this.session instanceof TutorialSession) this.markTutorialDone();
          this.leaveMatch();
        },
      }),
    );
  }

  private resume(): void {
    this.session?.setPaused(false);
    this.ui.hideScreen();
    this.capture();
  }

  private openSettings(back: () => void): void {
    this.ui.showScreen(
      'settings',
      settingsScreen(
        this.settings,
        (settings) => {
          this.settings = settings;
          saveSettings(settings);
          this.applySettings();
        },
        back,
      ),
    );
  }

  private applySettings(): void {
    this.sound.setVolume(this.settings.volume);
    this.sound.setMusicVolume(this.settings.music);
    this.input.sensitivity = this.settings.sensitivity;
    this.input.bindings = this.settings.bindings;
    this.gamepad.bindings = this.settings.bindings;
    this.gamepad.sensitivity = this.settings.sensitivity;
    if (this.shownQuality !== this.settings.quality) {
      this.shownQuality = this.settings.quality;
      this.resolution.reset(this.settings.quality);
    }
    this.applyResolution();
    this.juice.shakeStrength = this.settings.shake;
    this.juice.reduceFlashes = this.settings.reduceFlashes;
    this.post.reduceFlashes = this.settings.reduceFlashes;
  }

  private shownQuality: Settings['quality'] | null = null;

  private applyResolution(): void {
    applyQuality(this.renderer, this.sun, this.settings.quality, this.resolution.scale);
    this.post.setQuality(this.settings.quality);
  }

  /** The game was opened from a game server (`npm run lan`, or online): parties are on that server. */
  private async detectServer(): Promise<void> {
    // The application is not served by the online server: it may be asleep, or the wifi may come back later.
    while (desktop && !this.servedBy) {
      try {
        const response = await fetch(`${homeServer()}/server-info`);
        if (response.ok) this.servedBy = { lan: false, addresses: [] };
      } catch {
        // Offline: the bots and the LAN still work.
      }
      if (!this.servedBy) await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
    if (desktop) return;
    try {
      const response = await fetch('/server-info');
      const info = response.ok ? ((await response.json()) as Partial<ServerInfo>) : null;
      this.servedBy =
        typeof info?.lan === 'boolean' ? { lan: info.lan, addresses: info.addresses ?? [] } : null;
    } catch {
      this.servedBy = null;
    }
  }

  // ── Session ────────────────────────────────────────────────────────────────

  private startSession(session: Session): void {
    this.endSession();
    this.session = session;
    this.lastPhase = null;
    this.matchAnnounced = false;
    this.myGoals = 0;
    this.ui.hideScreen();
    this.ui.setHudVisible(true);
    this.ui.chat.clear();
    this.faceAttack();
  }

  private endSession(): void {
    this.session?.dispose();
    this.session = null;
    for (const view of this.players.values()) this.scene.remove(view.root);
    this.players.clear();
    this.trajectory.group.visible = false;
    this.ui.setHudVisible(false);
    this.ui.setStatus(null);
    this.ui.setCinematic(null);
    this.ui.clash.update(null);
    this.ui.setChilled(false);
    this.ui.setTutorial(null);
    this.ui.hideTip();
    this.ui.plates.clear();
    this.stopReplay();
    this.replay.reset();
    this.fiestaFx.clear();
    this.pitchFx.clear();
    this.fiestaFx.group.visible = false;
    this.watching = 'ball';
    this.ui.setWatching(null);
    this.tension = 0;
    this.ui.chat.setVisible(this.group !== null);
    this.cinematicBlend = 0;
    this.juice.trauma = 0;
    this.lastScorer = { id: null, count: 0 };
    this.camera.camera.fov = 62;
    this.camera.camera.updateProjectionMatrix();
    this.input.releaseLock();
  }

  private capture(): void {
    this.sound.unlock();
    this.input.requestLock();
  }

  private localPlayer() {
    return this.session?.state.players.find((p) => p.id === this.session!.localPlayerId);
  }

  /** Turns the camera toward the goal the local player attacks. */
  private faceAttack(): void {
    this.input.faceYaw(this.localPlayer()?.team === 1 ? Math.PI : 0);
  }

  /** Reacts to what changes on its own: a new kick-off, the lobby, the host starting or ending a match. */
  private watchSession(): void {
    const session = this.session!;
    const phase = session.state.match.phase;
    if (phase === 'countdown' && this.lastPhase !== 'countdown') {
      this.faceAttack();
      this.replay.reset();
    }
    this.lastPhase = phase;
    if (!(session instanceof NetworkSession)) return;
    if (session.lobby) setTeamKits(session.lobby.kits);
    this.ui.chat.setVisible(true);
    this.ui.chat.setDocked(this.ui.screen === 'lobby' || this.ui.screen === 'searching');

    this.ui.setStatus(
      session.reconnecting
        ? 'Connexion perdue… reconnexion en cours'
        : session.badNetwork
          ? describeBadNetwork(session.badNetwork)
          : null,
    );

    if (session.status === 'lobby') {
      this.matchAnnounced = false;
      this.ui.setHudVisible(false);
      const screen = session.quick ? 'searching' : 'lobby';
      const second = Math.floor((performance.now() - this.quick.since) / 1000);
      const outdated =
        this.party.shownLobby !== session.lobbyVersion ||
        (session.quick && second !== this.quick.shownSecond);
      if (this.ui.screen !== screen || outdated) {
        if (this.ui.screen !== screen) this.input.releaseLock();
        if (session.quick) this.showSearching(session);
        else this.showLobby(session);
      }
      return;
    }

    // In a match: names in the HUD follow the lobby (a bot taking a seat, a player coming back).
    if (this.party.shownLobby !== session.lobbyVersion) {
      this.party.shownLobby = session.lobbyVersion;
      this.updatePartyLabels(session);
    }
    // The match has just started (from the lobby, matchmaking, or straight after joining), or the host
    // started a rematch: one click to capture the mouse.
    if (!this.matchAnnounced || (this.ui.screen === 'end' && phase !== 'ended')) {
      this.matchAnnounced = true;
      this.ui.setHudVisible(true);
      this.faceAttack();
      this.ui.showScreen(
        'ready',
        matchReady(session.isSpectator, () => this.play()),
      );
    }
  }

  /** Who plays in each team, e.g. "Toi · Léa" and "Bot Normal · Max (bot)". */
  private updatePartyLabels(session: NetworkSession): void {
    const lobby = session.lobby;
    if (!lobby) return;
    const names = (team: Team) =>
      [
        ...lobby.members
          .filter((m) => m.section === team)
          .map((m) =>
            m.id === session.localPlayerId
              ? 'Toi'
              : lobby.replaced.includes(m.id)
                ? `${m.name} (bot)`
                : m.name,
          ),
        ...lobby.bots.filter((b) => b.team === team).map((b) => `Bot ${DIFFICULTY_LABELS[b.difficulty]}`),
      ].join(' · ');
    this.ui.hud.setLabels(names(0), names(1));
  }

  private play(): void {
    this.ui.hideScreen();
    this.capture();
  }

  /** What to do after the final whistle. Online, the host decides for everybody. */
  private endActions(): { actions: [string, () => void][]; note?: string } {
    const session = this.session;
    if (!(session instanceof NetworkSession))
      return {
        actions: [
          [
            'Rejouer',
            () => {
              this.session?.restart();
              this.myGoals = 0;
              this.faceAttack();
              this.play();
            },
          ],
          ['Menu principal', () => this.showMainMenu()],
        ],
      };
    // With a group: everybody finds the group lobby again, the leader starts the next search.
    if (session.quick && this.group)
      return {
        actions: [
          ['Retour au groupe', () => this.leaveMatch()],
          [
            'Quitter le groupe',
            () => {
              this.leaveGroup();
              this.showMainMenu();
            },
          ],
        ],
      };
    // A quick match: "Rejouer" looks for a new one, with the same mode and ulti.
    if (session.quick)
      return {
        actions: [
          ['Rejouer', () => this.searchMatch()],
          ['Menu principal', () => this.showMainMenu()],
        ],
      };
    if (!session.isHost)
      return {
        actions: [['Quitter la partie', () => this.showMainMenu()]],
        note: "L'hôte choisit la suite : rejouer ou revenir au salon.",
      };
    return {
      actions: [
        [
          'Rejouer',
          () => {
            session.restart();
            this.faceAttack();
            this.play();
          },
        ],
        ['Retour au salon', () => session.backToLobby()],
        ['Quitter la partie', () => this.showMainMenu()],
      ],
    };
  }

  /**
   * The weight of each event (see `Juice`): what the local player does or suffers is felt in full,
   * what happens elsewhere on the pitch only shakes a little. Ultis and goals are felt by everybody.
   */
  private feel(event: GameEvent): void {
    const me = this.session?.localPlayerId;
    const mine = (id: PlayerId) => id === me;
    const tier = (t: Tier, id: PlayerId) => {
      if (mine(id)) this.juice.feedback(t);
      else if (t !== 'small') this.juice.addTrauma(t === 'large' ? 0.3 : 0.08);
    };
    switch (event.type) {
      case 'kick':
        if (event.fire) {
          this.juice.feedback('large');
          this.post.punch(1);
        } else tier(event.power > 0.6 ? 'medium' : 'small', event.playerId);
        if (!event.fire && event.power > 0.92 && mine(event.playerId))
          this.ui.callout('MISSILE !', '#ff9f1c');
        this.ball.punch(0.3 + event.power * 0.5);
        break;
      case 'header':
        tier('small', event.playerId);
        this.ball.punch(0.3);
        break;
      case 'stun':
        // Felt by both: the one who tackles and the one knocked down.
        if (mine(event.by) || mine(event.playerId)) this.juice.feedback('medium');
        if (mine(event.by)) this.ui.callout('BIM !', '#ff5c8a');
        else if (mine(event.playerId)) this.ui.callout('AÏE…', '#b8c0ff');
        break;
      case 'post':
        this.ui.callout('POTEAU !', '#ffffff');
        this.juice.addTrauma(0.35);
        this.ball.punch(0.5);
        break;
      case 'goal': {
        this.juice.feedback('large');
        // The same player scoring again: doublé, triplé…
        const streak =
          event.scorerId && event.scorerId === this.lastScorer.id ? this.lastScorer.count + 1 : 1;
        this.lastScorer = { id: event.scorerId, count: streak };
        const label = STREAKS[streak];
        if (label) setTimeout(() => this.ui.callout(label, '#ff5c8a'), 900);
        this.post.punch(0.7);
        break;
      }
      case 'ulti-windup':
        this.juice.addTrauma(0.2);
        this.post.punch(0.4);
        break;
      case 'ulti':
        this.juice.feedback('large');
        this.post.punch(1);
        break;
      case 'item-use':
        if (event.item === 'bolt') {
          this.juice.addTrauma(0.35);
          this.post.punch(0.9);
          if (event.targetId && mine(event.targetId)) this.ui.callout('FOUDROYÉ !', ITEM_COLORS.bolt);
        } else if (mine(event.playerId)) this.post.punch(0.35);
        break;
      case 'item-hit':
        if (mine(event.playerId)) this.ui.callout('GLISSADE !', ITEM_COLORS.banana);
        break;
      case 'dash-turn':
        tier('medium', event.playerId);
        this.post.punch(0.5);
        break;
      case 'clash-end':
        this.juice.feedback('large');
        this.post.punch(0.8);
        break;
    }
  }

  private handle(event: GameEvent): void {
    const state = this.session!.state;
    this.ultiFx.onEvent(event, state, this.drawnAt, this.drawnBall);
    this.fiestaFx.onEvent(event, state, this.drawnAt);
    this.pitchFx.onEvent(event, state, this.drawnAt, this.drawnBall);
    this.feel(event);
    switch (event.type) {
      case 'item-pickup':
        if (event.playerId === this.session?.localPlayerId) {
          this.sound.itemPickup();
          this.ui.callout(`${ITEM_LABELS[event.item].toUpperCase()} !`, ITEM_COLORS[event.item]);
        }
        break;
      case 'item-use':
        this.sound.item(event.item);
        break;
      case 'item-hit':
        this.sound.slip();
        break;
      case 'kick':
        this.sound.kick(event.power);
        if (event.fire) this.sound.ulti('fire-shot');
        this.players.get(event.playerId)?.playKick();
        break;
      case 'ulti-windup': {
        this.sound.ultiWindup();
        // Right next to an opponent's offensive ulti, with ours ready: they can counter it.
        const attacker = state.players.find((p) => p.id === event.playerId);
        const me = this.localPlayer();
        if (attacker && me && canCounter(state, attacker, me)) this.ui.callout('F : CONTRE !', '#ff3b3b');
        break;
      }
      case 'ulti':
        this.sound.ulti(event.kind);
        this.sound.ooh();
        if (event.kind === 'freeze') this.sound.blizzard(ULTI.freeze.duration);
        break;
      case 'ulti-cancel':
        this.sound.ultiCancel();
        break;
      case 'dash-turn': {
        this.sound.ulti('flash-dribble');
        // A brighter copy, left at each corner of the zigzag.
        const runner = this.players.get(event.playerId);
        if (runner) this.ghosts.spawn(runner.root, '#ffffff', 0.7, 0.8);
        break;
      }
      case 'clash':
        this.sound.ulti('wall');
        this.sound.ultiWindup();
        this.ui.callout('CONTRE !', '#ff3b3b');
        break;
      case 'clash-letter':
        this.sound.beep(true);
        break;
      case 'clash-hit':
        if (event.playerId === this.session?.localPlayerId) {
          if (event.correct) this.sound.beep();
          else this.sound.ultiCancel();
        }
        break;
      case 'clash-result':
        this.sound.cheer();
        break;
      case 'clash-end':
        this.letterShownAt.clear();
        break;
      case 'gauge-full':
        if (event.playerId === this.session?.localPlayerId) {
          this.sound.gaugeFull();
          this.ui.flash('ULTI PRÊTE !', 1.2);
        }
        break;
      case 'header':
        this.sound.header(event.power);
        this.players.get(event.playerId)?.playHeader();
        break;
      case 'tackle':
        this.sound.tackle();
        break;
      case 'stun':
        this.sound.stun();
        break;
      case 'bounce':
        this.sound.bounce(event.speed);
        break;
      case 'post':
        this.sound.post();
        this.sound.ooh();
        break;
      case 'countdown':
        this.sound.beep();
        break;
      case 'kickoff':
        // A new match (Rejouer): the last summary is the previous one's.
        if (this.session instanceof NetworkSession && state.match.clock === state.match.duration)
          this.session.summary = null;
        this.sound.whistle('kickoff');
        this.ui.flash('GO !');
        break;
      case 'goal': {
        if (event.scorerId === this.session?.localPlayerId && event.team === this.localPlayer()?.team)
          this.myGoals += 1;
        const side = event.team === 0 ? 1 : -1;
        const scorer = state.players.find((p) => p.id === event.scorerId);
        this.sound.whistle('goal');
        this.sound.cheer();
        this.field.celebrate(GOAL_CELEBRATION);
        this.field.shakeNet(side, state.ball.position.y, state.ball.position.z);
        this.confetti.burst({ x: side * (halfLength(state.field) + 0.5), y: 1.2, z: 0 }, -side);
        if (event.scorerId) this.players.get(event.scorerId)?.celebrate();
        this.ui.goal(event.team, scorer);
        this.replay.goal(this.time);
        this.replayView.side = side;
        break;
      }
      case 'end':
        this.sound.whistle('end');
        this.input.releaseLock();
        this.ui.showScreen(
          'end',
          endOfMatch({
            winner: event.winner,
            score: state.match.score,
            localTeam: this.localPlayer()?.team ?? null,
            xp: this.xpSlot(event.winner),
            stats: this.statsSlot(event.winner),
            ...this.endActions(),
          }),
        );
        break;
    }
  }

  // ── XP ─────────────────────────────────────────────────────────────────────

  /** The end-of-match statistics and MVP: computed here against bots, sent by the server online. */
  private statsSlot(winner: Team | null): HTMLElement | undefined {
    const session = this.session;
    if (!session || session instanceof TutorialSession) return undefined;
    const slot = h('div', 'stats-slot');
    const localId = session.localPlayerId;
    const fill = (report: MatchReport, names: Record<PlayerId, string> = {}) =>
      slot.replaceChildren(
        matchSummary(
          summaryRows(report, (id) => (id === localId ? 'Toi' : (names[id] ?? this.nameOf(id))), localId),
        ),
      );
    if (session instanceof LocalSession) fill(session.stats.report(winner));
    else if (session instanceof NetworkSession) {
      if (session.summary) fill(session.summary.report, session.summary.names);
      else {
        slot.append(h('p', 'hint', 'Calcul des statistiques…'));
        session.onSummary = (summary) => fill(summary.report, summary.names);
      }
    }
    return slot;
  }

  /** The end-of-match screen's XP line: filled when the server answers, or an invitation to create an account. */
  private xpSlot(winner: Team | null): HTMLElement | undefined {
    const session = this.session;
    if (!session || session instanceof TutorialSession || !this.accounts.available) return undefined;
    const me = this.localPlayer();
    if (!me) return undefined;
    const slot = h('div', 'xp-slot');
    if (!this.accounts.signedIn) {
      slot.append(h('p', 'hint', '🏅 Crée un compte (Profil) pour gagner de l’XP à chaque match.'));
      return slot;
    }
    slot.append(h('p', 'hint', 'Calcul de l’XP…'));
    if (session instanceof LocalSession) {
      void this.accounts
        .reportBotMatch({
          result: matchResult(winner, me.team),
          goals: this.myGoals,
          difficulty: this.botOptions.difficulty,
          duration: this.botOptions.duration,
          mode: this.botOptions.mode,
          score:
            me.team === 0
              ? [session.state.match.score[0], session.state.match.score[1]]
              : [session.state.match.score[1], session.state.match.score[0]],
        })
        .then((progress) => this.showXp(xpGain(progress)))
        .catch((error: Error) => this.showXp(h('p', 'hint', error.message)));
    }
    return slot;
  }

  private showXp(content: HTMLElement): void {
    document.querySelector('.xp-slot')?.replaceChildren(content);
  }

  // ── Tutorial ───────────────────────────────────────────────────────────────

  private startTutorial(): void {
    setTeamKits(DEFAULT_KITS);
    const session = new TutorialSession();
    session.tutorial.onSetup = () => this.faceAttack();
    session.onStepDone = () => {
      this.sound.gaugeFull();
      this.ui.callout(session.tutorial.done ? 'BRAVO !' : 'BIEN JOUÉ !', '#3bceac');
      if (session.tutorial.done) setTimeout(() => this.finishTutorial(), 1200);
    };
    this.startSession(session);
    this.ui.hud.setLabels('Toi', 'Mannequin');
    this.capture();
  }

  private markTutorialDone(): void {
    if (this.settings.tutorialDone) return;
    this.settings = { ...this.settings, tutorialDone: true };
    saveSettings(this.settings);
  }

  private finishTutorial(): void {
    if (!(this.session instanceof TutorialSession)) return;
    this.markTutorialDone();
    this.input.releaseLock();
    this.ui.setTutorial(null);
    this.ui.showScreen(
      'tutorial-end',
      panel(
        title('Bravo !'),
        tagline('Tu sais tout faire. À toi de jouer !'),
        h(
          'p',
          'hint',
          'Astuce : les fiches des ultis (menu ou pause) disent ce que fait chaque ulti et comment la contrer.',
        ),
        h(
          'div',
          'menu',
          button('Jouer contre des joueurs', () => this.openMatchmaking()),
          button('Contre des bots', () => this.openBotSetup(), 'secondary'),
          button('Menu principal', () => this.showMainMenu(), 'secondary'),
        ),
      ),
    );
  }

  /** The tutorial's card: the current step and how far it is done. */
  private showTutorial(): void {
    const session = this.session;
    if (!(session instanceof TutorialSession)) return;
    const step = session.tutorial.step;
    this.ui.setTutorial(
      step && this.ui.screen === null
        ? {
            index: session.tutorial.index,
            total: TUTORIAL_STEPS.length,
            title: step.title,
            text: step.text((key) => this.tutorialKey(key)),
            progress: session.tutorial.progress,
          }
        : null,
    );
  }

  private tutorialKey(key: TutorialKey): string {
    const pad = this.usingGamepad;
    if (key === 'look') return pad ? 'le stick droit' : 'la souris';
    if (key === 'move') {
      if (pad) return 'le stick gauche';
      const k = this.settings.bindings.keyboard;
      return [k.forward, k.left, k.backward, k.right]
        .map((c) => keyLabel(c[0]!, this.input.layout))
        .join(' ');
    }
    return this.keyName(key);
  }

  /** The key (or button) of an action on the device in use, as printed: "Maj", "Clic gauche", "RT"… */
  private keyName(action: KeyAction & PadAction): string {
    return this.usingGamepad
      ? buttonLabel(this.settings.bindings.gamepad[action])
      : keyLabel(this.settings.bindings.keyboard[action][0]!, this.input.layout);
  }

  /** The controller was used more recently than the keyboard and mouse. */
  private get usingGamepad(): boolean {
    return this.gamepad.activeOver(this.input.lastUsed);
  }

  /** The tips of the first matches, one at a time, each one once. */
  private showTips(state: GameState, local: PlayerState | undefined): void {
    if (!local || this.session instanceof TutorialSession || this.ui.screen !== null) return;
    if (this.time - this.lastTip < TIP_GAP || this.settings.seenTips.length >= MATCH_TIPS.length) return;
    const tip = nextTip(state, local, this.settings.seenTips);
    if (!tip) return;
    this.lastTip = this.time;
    this.ui.tip(tip.text((action) => this.keyName(action)));
    this.settings = { ...this.settings, seenTips: [...this.settings.seenTips, tip.id] };
    saveSettings(this.settings);
  }

  // ── Controller ─────────────────────────────────────────────────────────────

  /** The player's input for this frame: from the controller when it is the device in use. */
  private sampleInput(dt: number): PlayerInput {
    if (!this.usingGamepad || this.ui.screen !== null || this.ui.chat.isOpen)
      return this.ui.chat.isOpen ? { ...this.input.sample(), moveX: 0, moveZ: 0 } : this.input.sample();
    this.gamepad.turn(this.input, dt, MIN_PITCH, MAX_PITCH);
    return this.gamepad.sample({ aimYaw: this.input.yaw, aimPitch: this.input.pitch + AIM_PITCH_OFFSET });
  }

  /** Menus with the controller (move, A, B), pause with Start, quick messages with the D-pad. */
  private readGamepad(dt: number): void {
    this.gamepad.poll();
    if (!this.gamepad.connected) return;
    if (this.buttonWaiter) {
      const pressed = this.gamepad.firstJustPressed();
      if (pressed !== null) this.buttonWaiter(pressed);
      return;
    }
    if (this.axisWaiter) {
      const moved = this.gamepad.firstMovedAxis();
      if (moved !== null) this.axisWaiter(moved);
      else if (this.gamepad.justPressed(BUTTON.B)) this.axisWaiter(null);
      return;
    }
    const pad = this.gamepad;
    const { moveX, moveY } = this.settings.bindings.axes;
    if (this.ui.screen !== null) {
      const root = document.querySelector<HTMLElement>('.overlay');
      if (!root) return;
      const direction: Direction | null =
        pad.down(BUTTON.UP) || pad.stick(moveY) < -0.5
          ? 'up'
          : pad.down(BUTTON.DOWN) || pad.stick(moveY) > 0.5
            ? 'down'
            : pad.down(BUTTON.LEFT) || pad.stick(moveX) < -0.5
              ? 'left'
              : pad.down(BUTTON.RIGHT) || pad.stick(moveX) > 0.5
                ? 'right'
                : null;
      if (direction !== this.nav.direction) {
        this.nav = { direction, next: this.time + NAV_DELAY };
        if (direction && !nudgeSlider(root, direction)) moveFocus(root, direction);
      } else if (direction && this.time >= this.nav.next) {
        this.nav.next = this.time + NAV_REPEAT;
        if (!nudgeSlider(root, direction)) moveFocus(root, direction);
      }
      if (pad.justPressed(BUTTON.A)) activate(root);
      if (pad.justPressed(BUTTON.B)) goBack(root);
      if (pad.justPressed(BUTTON.START) && this.ui.screen === 'pause') this.resume();
      return;
    }
    if (this.session?.status !== 'playing') return;
    if (pad.justPressed(BUTTON.START)) this.openPause();
    // The D-pad sends the quick messages (up, right, down, left).
    [BUTTON.UP, BUTTON.RIGHT, BUTTON.DOWN, BUTTON.LEFT].forEach((button, i) => {
      if (pad.justPressed(button)) this.sendChat({ quick: i });
    });
    void dt;
  }

  // ── Chat ───────────────────────────────────────────────────────────────────

  /** A key pressed during play: quick messages (1 to 4) and the chat key. */
  private onGameKey(code: string): void {
    if (this.session?.status !== 'playing' || this.ui.screen !== null || this.ui.chat.isOpen) return;
    const quick = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(code);
    if (quick !== -1) this.sendChat({ quick });
    else if (this.settings.bindings.keyboard.chat.includes(code) && this.session instanceof NetworkSession)
      this.ui.chat.open();
  }

  /** Online, to everybody in the room (or the group); against bots, only shown here. */
  private sendChat(message: { text: string } | { quick: number }): void {
    const session = this.session;
    if (session instanceof NetworkSession) session.sendChat(message);
    else if (this.group && !session) this.group.sendChat(message);
    else if ('quick' in message) {
      this.ui.chat.setVisible(true);
      this.ui.chat.add({ from: 'Toi', section: 0, text: QUICK_CHAT[message.quick] ?? '', quick: true }, true);
    }
  }

  // ── Group ──────────────────────────────────────────────────────────────────

  /** Creates or joins a group; the lobby then shows its members. */
  private async enterGroup(
    open: (
      url: string,
      options: { name: string; ulti: UltiKind; token: string | null },
    ) => Promise<GroupSession>,
    failed: () => void,
    toLobby = true,
  ): Promise<void> {
    let group: GroupSession;
    try {
      group = await open(homeServer(), {
        name: this.settings.name || 'Joueur',
        ulti: this.settings.ulti,
        token: this.accounts.sessionToken,
      });
    } catch {
      return failed();
    }
    this.leaveGroup();
    this.group = group;
    this.shownGroup = -1;
    group.onMatch = (reservation) => this.joinGroupMatch(group, reservation);
    group.onChat = (message) => this.ui.chat.add(message);
    group.onNotice = (text) => this.ui.notice(text);
    group.onLost = () => {
      if (this.group !== group) return;
      this.group = null;
      if (!this.session) this.showMainMenu('Le groupe a été perdu.');
    };
    this.ui.chat.clear();
    if (toLobby) this.showMainMenu();
  }

  /** The leader found a match: this member takes the seat the server kept, next to the others. */
  private joinGroupMatch(group: GroupSession, reservation: SeatReservation): void {
    this.quick.mode = group.info?.mode ?? this.quick.mode;
    void this.connect(
      (url) => NetworkSession.fromReservation(url, reservation),
      '',
      this.settings.name,
      (error) => this.showMainMenu(error),
    );
  }

  /** The lobby follows the group's changes (a friend joins, says ready…). */
  private watchGroup(): void {
    const group = this.group;
    if (!group || this.session) return;
    if (group.version === this.shownGroup) return;
    this.shownGroup = group.version;
    this.updateFriends();
    if (this.ui.screen === 'menu') this.showMainMenu();
  }

  private leaveGroup(): void {
    this.group?.leave();
    this.group = null;
    this.ui.chat.setVisible(false);
    this.ui.chat.setDocked(false);
  }

  // ── Friends ────────────────────────────────────────────────────────────────

  /** Signed in: connected to the friends; signed out: not any more. */
  private async syncSocial(): Promise<void> {
    const token = this.accounts.sessionToken;
    if (!token || !this.servedBy) {
      this.social?.close();
      this.social = null;
      return;
    }
    if (this.social || this.socialConnecting) return;
    this.socialConnecting = true;
    try {
      const social = await SocialSession.connect(homeServer(), token);
      this.social = social;
      social.onChange = () => {
        this.updateFriends();
        if (this.ui.screen === 'menu') this.showMainMenu();
      };
      social.onNotice = (text) => this.ui.notice(text);
      social.onInvite = (invite) =>
        this.ui.ask(`${invite.from} t’invite dans son groupe !`, [
          ['Rejoindre', () => void this.joinFriendGroup(invite.group)],
          ['Non merci', () => undefined],
        ]);
      this.shownPlaying = false;
      // The first list may have arrived before these handlers: shown now.
      social.onChange();
    } catch {
      // The friends come back at the next sign-in or reload.
    } finally {
      this.socialConnecting = false;
    }
  }

  private updateFriends(): void {
    const info = this.group?.info;
    this.friendsPanel.update({
      myTag: this.accounts.profile?.tag ?? null,
      info: this.social?.info ?? { friends: [], incoming: [], outgoing: [] },
      inGroup: info?.members.flatMap((m) => (m.tag ? [m.tag] : [])) ?? [],
      groupFull: (info?.members.length ?? 1) >= 3,
    });
  }

  /** "+" in the lobby: the friends panel. */
  private openFriends(): void {
    if (!this.servedBy) {
      this.ui.notice(
        desktop
          ? 'Le serveur en ligne ne répond pas encore : il se réveille, réessaie dans un instant.'
          : 'Les amis demandent le serveur du jeu (en ligne, ou npm run lan).',
        6,
      );
      return;
    }
    this.updateFriends();
    this.friendsPanel.open();
  }

  /** Invites a friend: the group is created first if the player has none. */
  private async inviteFriend(tag: string, name: string): Promise<void> {
    if (!this.group)
      await this.enterGroup(
        (url, options) => GroupSession.create(url, options),
        () => this.ui.notice('Impossible de créer le groupe, réessaie.'),
        false,
      );
    const group = this.group;
    if (!group) return;
    // The code arrives with the group's first update.
    for (let i = 0; i < 50 && !group.info; i++) await new Promise((r) => setTimeout(r, 100));
    if (!group.info) return this.ui.notice(`Impossible d’inviter ${name}, réessaie.`);
    this.social?.invite(tag, group.info.code);
    if (this.ui.screen === 'menu') this.showMainMenu();
  }

  /** A friend's invitation accepted: joins their group (leaving one's own). */
  private async joinFriendGroup(code: string): Promise<void> {
    if (this.session) {
      this.ui.notice('Finis ton match avant de rejoindre un groupe.');
      return;
    }
    await this.enterGroup(
      (url, options) => GroupSession.join(url, code, options),
      () => this.ui.notice('Le groupe est complet ou n’existe plus.'),
    );
  }

  /** Friends see when the player is in a match. */
  private watchPlaying(): void {
    const playing = this.session?.status === 'playing';
    if (!this.social || playing === this.shownPlaying) return;
    this.shownPlaying = playing;
    this.social.setPlaying(playing);
  }

  // ── Drawing ────────────────────────────────────────────────────────────────

  private draw(dt: number): void {
    const session = this.session;
    this.sound.setScene(session?.status === 'playing' ? 'match' : 'menu');
    if (session?.status !== 'playing') this.tension = 0;
    this.sound.setTension(this.tension);
    if (session && session.status === 'playing') {
      this.stage.group.visible = false;
      this.drawMatch(session, dt);
    } else {
      this.ultiFx.group.visible = false;
      this.ui.plates.clear();
      this.useField(
        // The size does not show from the lobby: the pitch of the last match stays, nothing to rebuild.
        session?.kind === 'local' ? session.state.field : this.field.field,
        session instanceof NetworkSession
          ? (session.lobby?.stadium ?? this.settings.stadium)
          : this.settings.stadium,
      );
      for (const view of this.players.values()) this.scene.remove(view.root);
      this.players.clear();
      this.trajectory.group.visible = false;
      // The lobby (no match): the characters on their stage. In a party's lobby: the camera circles the stadium.
      this.stage.group.visible = !session;
      // The names of the lobby are shown there.
      this.field.scoreboard.group.visible = session !== null;
      if (!session) {
        this.stage.update(dt);
        this.stage.placeCamera(this.camera.camera);
        this.placeHomeSlots();
        // No ball in the lobby: all eyes on the characters.
        this.ball.update(vec3(0, -10, 0), vec3(), dt);
      } else {
        const angle = this.time * 0.08;
        const { field } = this.field;
        this.camera.camera.position.set(
          Math.cos(angle) * (halfLength(field) + 9),
          13,
          Math.sin(angle) * (halfWidth(field) + 10),
        );
        this.camera.camera.lookAt(0, 0, 0);
        this.ball.update(vec3(0, BALL.radius, 0), vec3(), dt);
      }
    }
    this.field.update(this.time, dt, this.camera.camera, this.tension);
    this.confetti.update(dt);
    followShadow(this.sun, session?.status === 'playing' ? this.camera.target : { x: 0, z: 0 });
    // Behind a menu that covers everything, one image in three is enough.
    const covered = this.ui.screen !== null && this.ui.screen !== 'menu';
    if (covered && ++this.hiddenFrames % 3) return;
    this.post.render(this.scene, this.camera.camera, dt);
  }

  /**
   * The slow-motion moment of an ulti, the same on every screen: the camera swings around the player who
   * triggers it (or rides behind a Frappe de feu), with cinema bars and the ulti's name. Then back to the game.
   */
  private playCinematic(
    state: GameState,
    drawnAt: ReadonlyMap<PlayerId, Vec3>,
    ball: Vec3,
    dt: number,
  ): void {
    const cinematic = state.cinematic;
    const clash = state.clash;
    this.cinematicBlend = Math.max(0, Math.min(1, this.cinematicBlend + (cinematic || clash ? 5 : -4) * dt));
    this.ui.setCinematic(
      clash
        ? '' // The clash screen has its own title.
        : cinematic
          ? cinematic.focus === 'ball'
            ? `${ULTI_LABELS['fire-shot'].toUpperCase()} !`
            : `${ULTI_LABELS[cinematic.kind].toUpperCase()} · ${this.nameOf(cinematic.playerId)}`
          : null,
      cinematic ? ULTI_COLORS[cinematic.kind] : undefined,
    );
    this.ui.clash.update(clash ? this.clashView(state) : null);

    const camera = this.camera.camera;
    const b = this.cinematicBlend;
    if ((cinematic || clash) && b > 0) {
      const target = new THREE.Vector3();
      const position = new THREE.Vector3();
      if (clash) {
        // Slowly circling the two duelists, low, like a fighting game's face-off.
        const a = drawnAt.get(clash.attackerId) ?? vec3();
        const d = drawnAt.get(clash.defenderId) ?? vec3();
        const mid = new THREE.Vector3((a.x + d.x) / 2, 1.1, (a.z + d.z) / 2);
        const angle = this.time * 0.45;
        target.copy(mid);
        position.set(mid.x + Math.cos(angle) * 6, 2.4, mid.z + Math.sin(angle) * 6);
      } else if (cinematic!.focus === 'dash' && state.dash) {
        // Chasing the Dribble éclair from behind, along its overall direction (not each zigzag).
        const points = state.dash.points;
        const first = points[0]!;
        const last = points[points.length - 1]!;
        const length = Math.hypot(last.x - first.x, last.z - first.z) || 1;
        const dir = new THREE.Vector3((last.x - first.x) / length, 0, (last.z - first.z) / length);
        const at = drawnAt.get(cinematic!.playerId) ?? vec3();
        target.set(at.x, 1, at.z).addScaledVector(dir, 6);
        position
          .set(at.x, 3, at.z)
          .addScaledVector(dir, -7)
          .add(new THREE.Vector3(-dir.z * 3, 0, dir.x * 3));
      } else if (cinematic!.focus === 'ball') {
        // Behind and beside the flaming ball, looking where it goes.
        const v = state.ball.velocity;
        const speed = Math.hypot(v.x, v.z) || 1;
        const dir = new THREE.Vector3(v.x / speed, 0, v.z / speed);
        target.set(ball.x, ball.y, ball.z).addScaledVector(dir, 4);
        position
          .set(ball.x, ball.y + 1.6, ball.z)
          .addScaledVector(dir, -5)
          .add(new THREE.Vector3(-dir.z * 2.5, 0, dir.x * 2.5));
      } else {
        // Slowly circling the player, close and low, like a fighting game's special move.
        const at = drawnAt.get(cinematic!.playerId) ?? vec3();
        const player = state.players.find((p) => p.id === cinematic!.playerId);
        const angle = (player?.yaw ?? 0) + Math.PI * 0.7 + this.time * 0.8;
        target.set(at.x, at.y + 1.1, at.z);
        position.set(at.x + Math.cos(angle) * 5.5, at.y + 2.6, at.z + Math.sin(angle) * 5.5);
      }
      const eased = b * b * (3 - 2 * b);
      camera.position.lerp(position, eased);
      camera.lookAt(this.camera.target.clone().lerp(target, eased));
    }
    const fov = 62 - 16 * this.cinematicBlend + this.juice.fovKick;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    // Screen shake, in the camera's own axes: it moves the view, never the game.
    const shake = this.juice.offset;
    camera.translateX(shake.x);
    camera.translateY(shake.y);
    camera.rotateZ(shake.roll);
    this.ui.setFlash(this.juice.flash);
  }

  /**
   * A Gel's blizzard: the air turns white, and the player it slows down sees frost on the edges of the screen.
   */
  private playWeather(state: GameState, local: PlayerState | undefined, dt: number): void {
    const active = state.players.some((p) => p.ulti === 'freeze' && p.ultiPhase === 'active');
    this.blizzard = Math.max(0, Math.min(1, this.blizzard + (active ? 2 : -1) * dt));
    const fog = this.scene.fog as THREE.Fog;
    const haze = this.field.theme.fog;
    fog.color.set(haze.color).lerp(new THREE.Color('#eef7ff'), this.blizzard);
    fog.near = haze.near + (15 - haze.near) * this.blizzard;
    fog.far = haze.far + (70 - haze.far) * this.blizzard;
    this.ui.setChilled(local !== undefined && chillFactor(state, local) < 1);
  }

  /** The clash as the screen shows it: the letter on screen, its time running out, each one's hits and misses. */
  private clashView(state: GameState): ClashView {
    const clash = state.clash!;
    const local = this.session?.localPlayerId;
    // The moment each letter first showed: the reaction time the player is measured on.
    if (clash.phase === 'letters' && !this.letterShownAt.has(clash.index))
      this.letterShownAt.set(clash.index, performance.now());
    const side = (id: PlayerId) => {
      const team = state.players.find((p) => p.id === id)?.team ?? 0;
      return {
        name: this.nameOf(id),
        color: teamColor(team),
        answers: clash.answers[id]!.map((a) => a !== null),
      };
    };
    const mine = local !== undefined ? clash.answers[local] : undefined;
    const kind = state.players.find((p) => p.id === clash.attackerId)?.ulti ?? 'fire-shot';
    return {
      phase: clash.phase,
      letters: clash.letters,
      index: clash.index,
      timeUsed: Math.min(1, clash.letterTime / CLASH.letterTime),
      attacker: side(clash.attackerId),
      defender: side(clash.defenderId),
      ulti: ULTI_LABELS[kind],
      involved: mine !== undefined,
      mine: mine && mine.length > clash.index ? mine[clash.index] !== null : null,
      winner: clash.winner,
      padButton:
        this.usingGamepad && clash.phase === 'letters'
          ? buttonLabel(padButtonFor(clash.letters[clash.index] ?? 'A'))
          : null,
    };
  }

  /**
   * During a clash, the letter the local player typed for the one on screen, and how long it had been shown on
   * their screen: online, that reaction time counts, not the network delay. Sent for a moment, so a tick sees it.
   */
  private clashAnswer(): { clashKey: string; clashTime: number } {
    const clash = this.session?.state.clash;
    // With a controller, a face button answers: right when it is the letter's button.
    if (clash?.phase === 'letters' && this.gamepad.connected) {
      const button = FACE_BUTTONS.find((b) => this.gamepad.justPressed(b));
      const shownAt = this.letterShownAt.get(clash.index);
      if (button !== undefined && shownAt !== undefined)
        return {
          clashKey: letterForButton(button, clash.letters[clash.index]!),
          clashTime: Math.min(CLASH.letterTime, (performance.now() - shownAt) / 1000),
        };
    }
    const pressed = this.input.letterPressed;
    const shownAt = clash?.phase === 'letters' ? this.letterShownAt.get(clash.index) : undefined;
    if (
      !clash ||
      !pressed ||
      shownAt === undefined ||
      pressed.at < shownAt ||
      performance.now() - pressed.at > 120
    )
      return { clashKey: '', clashTime: -1 };
    return { clashKey: pressed.key, clashTime: Math.min(CLASH.letterTime, (pressed.at - shownAt) / 1000) };
  }

  /** A face follows the pseudo: the same in the lobby, against bots and online, on every screen. */
  private faceOf(id: PlayerId): string {
    const session = this.session;
    if (session instanceof NetworkSession) return session.lobby?.members.find((m) => m.id === id)?.name ?? id;
    return id === session?.localPlayerId
      ? (this.accounts.profile?.name ?? (this.settings.name || 'Toi'))
      : id;
  }

  /** After a goal and at the end: the ones who jump for joy, the ones who look at their boots. */
  private moodOf(state: GameState, player: PlayerState): Mood {
    const { phase, lastGoal, score } = state.match;
    if (phase === 'goal' && lastGoal) return lastGoal.team === player.team ? 'happy' : 'sad';
    if (phase === 'ended' && score[0] !== score[1])
      return (score[0] > score[1] ? 0 : 1) === player.team ? 'happy' : 'sad';
    return null;
  }

  /** The name shown in an ulti's cinematic: "Toi" for the local player, the pseudo online, "Bot" otherwise. */
  private nameOf(id: PlayerId): string {
    const session = this.session;
    if (id === session?.localPlayerId) return 'Toi';
    if (session instanceof NetworkSession)
      return session.lobby?.members.find((m) => m.id === id)?.name ?? 'Bot';
    if (id === DUMMY) return 'Mannequin';
    return 'Bot';
  }

  /** The names over the players' heads: "Toi" with an arrow, teammates and opponents in their colours. */
  private drawNameplates(
    state: GameState,
    drawnAt: ReadonlyMap<PlayerId, Vec3>,
    local: PlayerState | undefined,
  ): void {
    const plates: Plate[] = state.players.map((player) => ({
      id: player.id,
      name: this.nameOf(player.id),
      team: player.team,
      kind: player.id === local?.id ? 'me' : local && player.team === local.team ? 'ally' : 'opponent',
      at: drawnAt.get(player.id) ?? player.position,
    }));
    this.ui.plates.update(plates, this.camera.camera, window.innerWidth, window.innerHeight);
  }

  /** The names and "+" buttons of the lobby follow the characters on screen. */
  private placeHomeSlots(): void {
    if (this.ui.screen !== 'menu') return;
    for (const node of document.querySelectorAll<HTMLElement>('.home-slot')) {
      const at = this.stage.slotOnScreen(
        Number(node.dataset.slot),
        this.camera.camera,
        window.innerWidth,
        window.innerHeight,
      );
      node.style.display = at ? '' : 'none';
      if (!at) continue;
      if (node.classList.contains('empty')) {
        // An empty place is the size of a character standing there.
        const tall = at.feet - at.head;
        node.style.height = `${tall.toFixed(0)}px`;
        node.style.width = `${(tall * 0.55).toFixed(0)}px`;
        node.style.transform = `translate(${at.x.toFixed(1)}px, ${at.head.toFixed(1)}px) translateX(-50%)`;
      } else {
        // A friend just took this place: it loses the size of the empty one.
        node.style.height = '';
        node.style.width = '';
        node.style.transform = `translate(${at.x.toFixed(1)}px, ${at.head.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
  }

  /** Shows the right stadium, rebuilt when the pitch size, the place or the quality changes. */
  private useField(field: FieldSize, stadium: StadiumId): void {
    const shown = this.field;
    if (
      shown.field.length === field.length &&
      shown.stadium === stadium &&
      shown.quality === this.settings.quality
    )
      return;
    this.scene.remove(shown.group);
    shown.dispose();
    this.field = new FieldView(field, stadium, this.settings.quality);
    if (shown.stadium !== stadium) applyTheme(this.stage3d, this.field.theme);
    this.scene.add(this.field.group);
    // Everything is prepared for the graphics card now, not at its first appearance in the middle of the match.
    this.renderer.compile(this.scene, this.camera.camera);
  }

  // ── Replay ─────────────────────────────────────────────────────────────────

  private stopReplay(): void {
    this.replayView.fresh = true;
    this.ui.setReplay(null);
  }

  /** After a goal, once the players have celebrated: the last seconds again, the end in slow motion. */
  private drawReplay(state: GameState, dt: number): boolean {
    const { match } = state;
    const due = match.phase === 'goal' && match.phaseTime < MATCH.goalCelebration - MATCH.replayAfter;
    // The skip key must be pressed during the replay (not held since before).
    const pressed = this.latestInput.jump;
    if (this.replay.playing && pressed && !this.replayKeyHeld) {
      this.replay.skip();
      // Against bots nobody waits: straight to the kick-off.
      if (this.session?.kind === 'local') match.phaseTime = Math.min(match.phaseTime, 0.15);
    }
    this.replayKeyHeld = pressed;
    const wasPlaying = this.replay.playing;
    const frame = due ? this.replay.advance(dt) : null;
    if (!frame) {
      if (!this.replayView.fresh) this.stopReplay();
      return false;
    }
    if (!wasPlaying) {
      this.sound.replay();
      this.ui.hideGoalBanner();
      this.ui.plates.clear();
    }

    const slowed = dt * frame.speed;
    for (const event of frame.events) {
      if (event.type === 'kick') {
        this.players.get(event.playerId)?.playKick();
        this.ball.punch(0.3 + event.power * 0.5);
      } else if (event.type === 'header') this.players.get(event.playerId)?.playHeader();
      else if (event.type === 'goal') {
        this.field.shakeNet(event.team === 0 ? 1 : -1, frame.ball.y, frame.ball.z);
        this.field.celebrate(2);
      }
    }
    for (const player of frame.state.players)
      this.players
        .get(player.id)
        ?.update(player, frame.players.get(player.id) ?? player.position, slowed, frame.ball);
    this.ball.update(frame.ball, frame.state.ball.velocity, slowed);
    this.fiestaFx.update(frame.state, frame.players, this.time, slowed);
    this.pitchFx.update(frame.state, frame.players, frame.ball, this.camera.camera, slowed);
    this.ultiFx.group.visible = false;
    this.trajectory.group.visible = false;

    this.placeReplayCamera(frame.ball, state.field, frame.slow, dt);
    const scorer = match.lastGoal?.scorerId;
    this.ui.setReplay({
      scorer: !scorer
        ? 'But !'
        : scorer === this.session?.localPlayerId
          ? 'Ton but !'
          : `But de ${this.nameOf(scorer)}`,
      skip: this.keyName('jump'),
      slow: frame.slow,
    });
    this.ui.update(state, this.localPlayer(), this.session?.ping ?? null, dt);
    return true;
  }

  /** Two shots, like on TV: along the run from the side, then low by the post for the slow motion. */
  private placeReplayCamera(ball: Vec3, field: FieldSize, slow: boolean, dt: number): void {
    const view = this.replayView;
    const { side } = view;
    const near = ball.z >= 0 ? 1 : -1;
    const limitX = halfLength(field) - 1.2;
    const limitZ = halfWidth(field) - 1.2;
    const cut = view.fresh || slow !== view.slow;
    if (cut && slow) {
      // The far post: the ball comes toward the camera.
      view.position.set(side * (halfLength(field) - 3.6), 1.15, -near * Math.min(limitZ, 6.6));
    } else if (!slow) {
      const wanted = new THREE.Vector3(
        Math.max(-limitX, Math.min(limitX, ball.x - side * 6.5)),
        3.3,
        Math.max(-limitZ, Math.min(limitZ, ball.z + near * 6)),
      );
      if (cut) view.position.copy(wanted);
      else view.position.lerp(wanted, 1 - Math.exp(-3 * dt));
    }
    const look = new THREE.Vector3(ball.x, ball.y * 0.7 + 0.45, ball.z);
    if (cut) view.target.copy(look);
    else view.target.lerp(look, 1 - Math.exp(-9 * dt));
    const camera = this.camera.camera;
    camera.position.copy(view.position);
    camera.lookAt(view.target);
    const fov = slow ? 44 : 50;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    view.fresh = false;
    view.slow = slow;
  }

  // ── Spectators ─────────────────────────────────────────────────────────────

  /** A click (or the tackle key) changes what a spectator watches: the ball, the TV view, then each player. */
  private placeSpectatorCamera(
    state: GameState,
    drawnAt: ReadonlyMap<PlayerId, Vec3>,
    ball: Vec3,
    dt: number,
  ): void {
    const views: ('ball' | 'tv' | PlayerId)[] = ['ball', 'tv', ...state.players.map((p) => p.id)];
    const { kick: next, tackle: previous } = this.latestInput;
    const step = (next && !this.watchHeld.next ? 1 : 0) - (previous && !this.watchHeld.previous ? 1 : 0);
    this.watchHeld = { next, previous };
    const index = Math.max(0, views.indexOf(this.watching));
    this.watching = views[(index + step + views.length) % views.length]!;

    if (this.watching === 'tv') {
      const wanted = new THREE.Vector3(ball.x * 0.72, 0.4, ball.z * 0.4);
      this.tvAt.lerp(wanted, 1 - Math.exp(-3.2 * dt));
      this.camera.camera.position.set(this.tvAt.x, 13.5, halfWidth(state.field) + 9);
      this.camera.target.copy(this.tvAt);
      this.camera.camera.lookAt(this.tvAt);
    } else {
      const at = this.watching === 'ball' ? vec3(ball.x, 0, ball.z) : (drawnAt.get(this.watching) ?? ball);
      this.camera.follow(at, this.input.yaw, this.input.pitch);
    }
    const label =
      this.watching === 'ball'
        ? 'Le ballon'
        : this.watching === 'tv'
          ? 'Vue télé'
          : this.nameOf(this.watching);
    const session = this.session;
    const watchers =
      session instanceof NetworkSession
        ? (session.lobby?.members.filter((m) => m.section === 'spectators' && m.connected).length ?? 0)
        : 0;
    this.ui.setWatching(
      `Spectateur · ${label} · ${this.keyName('kick')} : vue suivante${watchers > 1 ? ` · ${watchers} spectateurs` : ''}`,
    );
  }

  private drawMatch(session: Session, dt: number): void {
    const { state, previous, alpha } = session;
    this.useField(state.field, state.stadium);
    this.tension = tensionOf(state);
    this.field.scoreboard.group.visible = true;
    this.field.scoreboard.show({
      score: state.match.score,
      colors: [teamColor(0), teamColor(1)],
      clock: formatClock(state.match.clock),
      message: state.match.phase === 'goal' ? 'BUUUT !' : state.match.phase === 'ended' ? 'TERMINÉ' : null,
    });
    if (this.drawReplay(state, dt)) return;
    this.ultiFx.group.visible = true;
    const present = new Set(state.players.map((p) => p.id));
    for (const [id, view] of this.players) {
      if (present.has(id)) continue;
      this.scene.remove(view.root);
      this.players.delete(id);
    }
    const drawnAt = new Map<PlayerId, Vec3>();
    const ballAt = lerp(previous.ball, state.ball.position, alpha);
    for (const player of state.players) {
      let view = this.players.get(player.id);
      if (!view) {
        // Classic numbers, in the order of the team: the same on every screen.
        const rank = state.players.filter((p) => p.team === player.team).indexOf(player);
        view = new PlayerView(
          player.team,
          SHIRT_NUMBERS[rank % SHIRT_NUMBERS.length],
          teamKits()[player.team],
          lookOf(this.faceOf(player.id)),
        );
        this.players.set(player.id, view);
        this.scene.add(view.root);
      }
      const from = previous.players.get(player.id) ?? player.position;
      const at = lerp(from, player.position, alpha);
      drawnAt.set(player.id, at);
      view.mood = this.moodOf(state, player);
      // Everybody follows the ball, except on the way to a shot: then the goal.
      view.update(
        player,
        at,
        dt,
        player.kickCharge !== null && player.kickCharge > 0.35 ? aimed(player) : ballAt,
      );
    }

    const ball = lerp(previous.ball, state.ball.position, alpha);
    this.ball.update(ball, state.ball.velocity, dt);
    this.ultiFx.update(state, drawnAt, ball, this.time, dt);
    // A Dribble éclair leaves a string of electric copies of the player behind it.
    if (state.dash) {
      this.ghostIn -= dt;
      const runner = this.players.get(state.dash.playerId);
      if (runner && this.ghostIn <= 0) {
        this.ghosts.spawn(runner.root, ULTI_COLORS['flash-dribble'], 0.35, 0.5);
        this.ghostIn = 0.035;
      }
    }
    this.ghosts.update(dt);
    this.drawnAt = drawnAt;
    this.drawnBall = ball;
    this.fiestaFx.update(state, drawnAt, this.time, dt);
    this.pitchFx.update(state, drawnAt, ball, this.camera.camera, dt);
    this.replay.record(this.time, state, drawnAt, ball, this.frameEvents);

    const local = this.localPlayer();
    this.trajectory.update(local, state.ball, this.latestInput, state.field);
    if (local) {
      const feet = lerp(previous.players.get(local.id) ?? local.position, local.position, alpha);
      this.camera.follow(feet, this.input.yaw, this.input.pitch);
    } else {
      this.placeSpectatorCamera(state, drawnAt, ball, dt);
    }
    this.playCinematic(state, drawnAt, ball, dt);
    this.playWeather(state, local, dt);
    this.ui.hud.itemKey = this.keyName('ulti');
    this.ui.update(state, local, session.ping, dt);
    this.drawNameplates(state, drawnAt, local);
    this.showTips(state, local);
  }
}
