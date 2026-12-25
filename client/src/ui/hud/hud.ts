import {
  ballInReach,
  FIESTA,
  needsBall,
  formatClock,
  gaugeFull,
  STAMINA,
  teamUltiRunning,
  ULTI,
  type GameState,
  type PlayerState,
} from '@crazy-strikerz/shared';
import { teamColor, teamName } from '../../teams.ts';
import { h } from '../components.ts';
import { ultiIcon } from '../icons.ts';
import { ITEM_LABELS, itemImage } from '../screens/item-guide.ts';
import { ITEM_COLORS } from '../../render/fiesta-fx.ts';
import { ULTI_TINTS, ULTI_WORDS } from '../screens/labels.ts';

/** The last seconds of a match make the clock pulse. */
const URGENT_SECONDS = 10;

/** Always on screen during a match: score with who plays which team, clock, stamina, ping. */
export class Hud {
  readonly element = h('div', 'hud');
  private readonly scores: HTMLElement[];
  private readonly labels: HTMLElement[];
  private readonly teams: HTMLElement[];
  private readonly clock = h('div', 'clock');
  private readonly staminaBar = h('div', 'stamina');
  private readonly staminaFill = h('div', 'stamina-fill');
  private readonly staminaLabel = h('span', 'stamina-label', 'Endurance');
  private readonly ping = h('div', 'ping hidden');
  private readonly ulti = h('div', 'ulti-gauge hidden');
  private readonly ultiIcon = h('div', 'ulti-icon');
  private shownUlti: string | null = null;
  private readonly ultiName = h('span', 'ulti-name');
  private readonly ultiState = h('span', 'ulti-state');
  private readonly item = h('div', 'item-slot hidden');
  private shownItem = '';
  /** The key that uses the item, on the device in hand. */
  itemKey = 'F';
  private lastScore: [number, number] = [0, 0];

  constructor() {
    this.teams = [h('div', 'team'), h('div', 'team')];
    this.scores = [h('div', 'score', '0'), h('div', 'score', '0')];
    this.labels = [h('div', 'player-label'), h('div', 'player-label')];
    const scoreboard = h(
      'div',
      'scoreboard',
      this.teams[0]!,
      this.scores[0]!,
      this.clock,
      this.scores[1]!,
      this.teams[1]!,
    );
    const labels = h('div', 'player-labels', this.labels[0]!, this.labels[1]!);
    this.staminaBar.append(this.staminaFill, this.staminaLabel);
    this.ulti.append(this.ultiIcon, this.ultiState, this.ultiName);
    this.element.append(
      this.ulti,
      this.item,
      h('div', 'top', scoreboard, labels),
      h('div', 'crosshair'),
      this.staminaBar,
      this.ping,
    );
  }

  /** Who plays each team, e.g. "Toi" and "Bot · Normal". */
  setLabels(team0: string, team1: string): void {
    this.labels[0]!.textContent = team0;
    this.labels[1]!.textContent = team1;
  }

  update(state: GameState, local: PlayerState | undefined, ping: number | null): void {
    const { score, clock, phase } = state.match;
    for (const team of [0, 1] as const) {
      // The colours of the match (picked in the lobby, or against bots).
      const name = teamName(team);
      if (this.teams[team]!.textContent !== name) {
        this.teams[team]!.textContent = name;
        this.teams[team]!.style.setProperty('--team', teamColor(team));
      }
      this.scores[team]!.textContent = String(score[team]);
      if (score[team] !== this.lastScore[team]) this.bump(this.scores[team]!);
    }
    this.lastScore = [score[0], score[1]];

    this.clock.textContent = formatClock(clock);
    this.clock.classList.toggle('urgent', phase === 'playing' && clock <= URGENT_SECONDS);

    if (local) {
      this.staminaFill.style.width = `${(local.stamina / STAMINA.max) * 100}%`;
      this.staminaBar.classList.toggle('exhausted', local.exhausted);
      this.staminaLabel.textContent = local.exhausted ? 'Épuisé !' : 'Endurance';
    }

    this.updateUlti(state, local);
    this.updateItem(state, local);

    this.ping.classList.toggle('hidden', ping === null);
    if (ping !== null) {
      this.ping.textContent = `Ping ${ping} ms`;
      this.ping.dataset.quality = ping < 60 ? 'good' : ping < 120 ? 'ok' : 'bad';
    }
  }

  /** The ulti gauge (2v2 and 3v3): filling, ready (press F), announced, active, or waiting for a teammate's. */
  private updateUlti(state: GameState, local: PlayerState | undefined): void {
    const kind = local?.ulti ?? null;
    this.ulti.classList.toggle('hidden', !kind);
    if (!local || !kind) return;
    if (this.shownUlti !== kind) {
      this.shownUlti = kind;
      this.ultiIcon.replaceChildren(ultiIcon(kind));
    }
    this.ulti.style.setProperty('--ulti', ULTI_TINTS[kind]);
    this.ulti.style.setProperty('--left', `${((local.gauge / ULTI.gaugeMax) * 360).toFixed(0)}deg`);
    const ready = gaugeFull(local) && local.ultiPhase === 'none';
    const blocked = ready && teamUltiRunning(state, local.team);
    // Beside the gauge: what is missing, or the name once it is ready.
    this.ultiName.textContent = ready && !blocked ? ULTI_WORDS[kind] : '';
    // Short on purpose: a key, a percentage, or an icon, never a sentence over the game.
    const text =
      local.ultiPhase !== 'none'
        ? '!!'
        : blocked
          ? '⏳'
          : ready && needsBall(local) && !ballInReach(state, local)
            ? 'BALLON'
            : ready
              ? this.itemKey
              : `${Math.floor((local.gauge / ULTI.gaugeMax) * 100)} %`;
    this.ultiState.classList.toggle('key', text === this.itemKey);
    this.ultiState.textContent = text;
    this.ulti.dataset.state =
      local.ultiPhase !== 'none' ? local.ultiPhase : ready && !blocked ? 'ready' : 'charging';
  }

  /** Fiesta: the item in hand (a big round slot), empty until the next box. */
  private updateItem(state: GameState, local: PlayerState | undefined): void {
    this.item.classList.toggle('hidden', !state.fiesta || !local);
    if (!state.fiesta || !local) return;
    const kind = local.item;
    const shown = `${kind}|${this.itemKey}`;
    if (shown !== this.shownItem) {
      this.shownItem = shown;
      this.item.classList.toggle('full', kind !== null);
      this.item.style.setProperty('--item', kind ? ITEM_COLORS[kind] : '#ffffff');
      this.item.replaceChildren(
        ...(kind
          ? [
              itemImage(kind, 'item-icon'),
              h('span', 'item-key', this.itemKey),
              h('span', 'item-name', ITEM_LABELS[kind]),
            ]
          : [h('span', 'item-empty', '?')]),
      );
      if (kind) this.bump(this.item);
    }
    // How long the running bonus still lasts.
    const { turbo, magnet } = local.effects;
    const left = Math.max(turbo / FIESTA.turbo.duration, magnet / FIESTA.magnet.duration);
    this.item.style.setProperty('--left', `${(left * 360).toFixed(0)}deg`);
  }

  private bump(node: HTMLElement): void {
    node.classList.remove('bump');
    void node.offsetWidth; // restart the CSS animation
    node.classList.add('bump');
  }
}
