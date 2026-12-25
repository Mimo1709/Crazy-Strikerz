import type { GameState, PlayerState, Team } from '@crazy-strikerz/shared';
import { teamColor, teamName } from '../teams.ts';
import { h } from './components.ts';
import { ChatBox } from './chat.ts';
import { ClashScreen } from './clash.ts';
import { Nameplates } from '../render/nameplates.ts';
import { Hud } from './hud/hud.ts';

/**
 * The HTML layer over the 3D view: the HUD during a match, the countdown, the goal banner,
 * and one screen at a time (menu, pause, settings, end of match…).
 */
export class GameUI {
  readonly hud = new Hud();
  readonly clash = new ClashScreen();
  readonly chat = new ChatBox();
  readonly plates = new Nameplates();
  private readonly tutorialCard = h('div', 'tutorial-card hidden');
  private readonly tipBubble = h('div', 'tip-bubble hidden');
  private tipTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly center = h('div', 'countdown');
  private readonly banner = h('div', 'goal-banner hidden');
  private readonly overlay = h('div', 'overlay hidden');
  private readonly notices = h('div', 'notices');
  private readonly letterbox = h('div', 'letterbox');
  private readonly cinematicTitle = h('div', 'cinematic-title');
  private readonly frost = h('div', 'frost', h('div', 'frost-text', 'GELÉ'));
  private readonly replayTag = h('div', 'replay-tag hidden');
  private readonly watch = h('div', 'watch-tag hidden');
  private readonly status = h('div', 'notice warning hidden');
  private readonly whiteFlash = h('div', 'screen-flash');
  private readonly callouts = h('div', 'callouts');
  private flashTimer = 0;
  private bannerTimer = 0;

  constructor(root: HTMLElement) {
    this.notices.append(this.status);
    this.letterbox.append(h('div', 'bar top'), this.cinematicTitle, h('div', 'bar bottom'));
    root.append(
      this.plates.element,
      this.whiteFlash,
      this.callouts,
      this.hud.element,
      this.tutorialCard,
      this.tipBubble,
      this.frost,
      this.letterbox,
      this.replayTag,
      this.watch,
      this.clash.element,
      this.center,
      this.banner,
      this.overlay,
      this.chat.element,
      this.notices,
    );
  }

  /**
   * The tutorial's card at the top of the screen: the step, what to do, and a bar filling as it is done.
   * Null hides it.
   */
  setTutorial(
    view: { index: number; total: number; title: string; text: string; progress: number } | null,
  ): void {
    this.tutorialCard.classList.toggle('hidden', view === null);
    if (!view) return;
    const key = `${view.index}|${view.text}`;
    if (this.tutorialCard.dataset.key !== key) {
      this.tutorialCard.dataset.key = key;
      const bar = h('div', 'tutorial-progress', h('div', 'tutorial-fill'));
      this.tutorialCard.replaceChildren(
        h('div', 'tutorial-step', `Étape ${view.index + 1} / ${view.total}`),
        h('div', 'tutorial-title', view.title),
        h('div', 'tutorial-text', view.text),
        bar,
      );
      this.tutorialCard.classList.remove('slide');
      void this.tutorialCard.offsetWidth;
      this.tutorialCard.classList.add('slide');
    }
    const fill = this.tutorialCard.querySelector<HTMLElement>('.tutorial-fill');
    if (fill) fill.style.width = `${Math.round(view.progress * 100)}%`;
  }

  /**
   * A question with buttons, top right, for a while: "Léa t'invite dans son groupe [Rejoindre] [Non merci]".
   * It goes away by itself after `seconds`.
   */
  ask(text: string, actions: [label: string, onClick: () => void][], seconds = 20): void {
    const node = h('div', 'notice ask', h('span', 'ask-text', text));
    const buttons = h('div', 'ask-buttons');
    actions.forEach(([label, onClick], i) => {
      const b = h('button', `ask-btn${i === 0 ? ' primary' : ''}`, label);
      b.addEventListener('click', () => {
        node.remove();
        onClick();
      });
      buttons.append(b);
    });
    node.append(buttons);
    this.notices.append(node);
    this.trimNotices();
    setTimeout(() => this.dismiss(node), seconds * 1000);
  }

  /** A tip of the first matches, for a few seconds at the bottom of the screen. */
  tip(text: string, seconds = 6): void {
    this.tipBubble.replaceChildren(text);
    this.tipBubble.classList.remove('hidden');
    if (this.tipTimer) clearTimeout(this.tipTimer);
    this.tipTimer = setTimeout(() => this.tipBubble.classList.add('hidden'), seconds * 1000);
  }

  hideTip(): void {
    this.tipBubble.classList.add('hidden');
  }

  /** The slow-motion moment of an ulti: cinema bars and its name, in its colour (null hides them). */
  setCinematic(title: string | null, color = '#ffffff'): void {
    // An empty title shows the bars only.
    this.letterbox.classList.toggle('on', title !== null);
    // The gauge, stamina and crosshair step aside: the screen belongs to the ulti.
    this.hud.element.classList.toggle('cinematic', title !== null);
    if (title === null) return;
    if (this.cinematicTitle.textContent !== title) {
      this.cinematicTitle.textContent = title;
      // Restart the slam-in animation for a new ulti.
      this.cinematicTitle.classList.remove('slam');
      void this.cinematicTitle.offsetWidth;
      this.cinematicTitle.classList.add('slam');
    }
    this.cinematicTitle.style.setProperty('--ulti', color);
  }

  /** The replay of a goal: its tag, who scored and how to skip it (null hides it). */
  setReplay(view: { scorer: string; skip: string; slow: boolean } | null): void {
    this.replayTag.classList.toggle('hidden', view === null);
    this.hud.element.classList.toggle('replaying', view !== null);
    if (!view) return;
    this.replayTag.classList.toggle('slow', view.slow);
    const key = `${view.scorer}|${view.skip}`;
    if (this.replayTag.dataset.key === key) return;
    this.replayTag.dataset.key = key;
    this.replayTag.replaceChildren(
      h('div', 'replay-badge', 'REPLAY'),
      h('div', 'replay-scorer', view.scorer),
      h('div', 'replay-skip', `${view.skip} : passer`),
    );
  }

  hideGoalBanner(): void {
    this.bannerTimer = 0;
  }

  /** What a spectator is watching, and how many people watch (null hides it). */
  setWatching(text: string | null): void {
    this.watch.classList.toggle('hidden', text === null);
    if (text !== null && this.watch.textContent !== text) this.watch.textContent = text;
  }

  /**
   * A big word slamming onto the screen for a moment ("POTEAU !", "DOUBLÉ !"): it tells what happened even
   * with the sound off. A new one replaces the previous one.
   */
  callout(text: string, color = '#ffd23f'): void {
    const node = h('div', 'callout', text);
    node.style.setProperty('--callout', color);
    // A slight random tilt, so two in a row do not look the same.
    node.style.setProperty('--tilt', `${(Math.random() - 0.5) * 10}deg`);
    this.callouts.replaceChildren(node);
    setTimeout(() => node.remove(), 1400);
  }

  /** A white flash over the picture on the biggest impacts (0..1). */
  setFlash(amount: number): void {
    this.whiteFlash.style.opacity = amount > 0.01 ? String(amount * 0.3) : '0';
  }

  /** Frost on the edges of the screen while somebody else's blizzard slows the player down. */
  setChilled(chilled: boolean): void {
    this.frost.classList.toggle('on', chilled);
  }

  /**
   * A short message for a few seconds, top centre, over everything. The same message twice is shown once, and
   * never more than three at a time: the oldest goes.
   */
  notice(text: string, seconds = 4): void {
    for (const old of this.notices.querySelectorAll<HTMLElement>('.notice:not(.warning):not(.ask)'))
      if (old.textContent === text) old.remove();
    const node = h('div', 'notice', text);
    this.notices.append(node);
    this.trimNotices();
    setTimeout(() => this.dismiss(node), seconds * 1000);
  }

  /** Fades a message out, then removes it. */
  private dismiss(node: HTMLElement): void {
    if (!node.isConnected) return;
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 180);
  }

  private trimNotices(): void {
    const shown = [...this.notices.querySelectorAll<HTMLElement>('.notice:not(.warning)')];
    for (const node of shown.slice(0, Math.max(0, shown.length - 3))) node.remove();
  }

  /** A message that stays until it is cleared (connection lost, simulated bad connection…). */
  setStatus(text: string | null): void {
    this.status.textContent = text ?? '';
    this.status.classList.toggle('hidden', text === null);
  }

  /** Name of the screen on display, or null during play. */
  screen: string | null = null;

  /** `seeThrough`: the 3D scene stays visible behind (the lobby, with the characters). */
  showScreen(name: string, content: HTMLElement, seeThrough = false): void {
    // The same screen redrawn (a vote, a second of waiting): it stays in place, no entrance, same scroll.
    const again = this.screen === name;
    const scroll = again ? (this.overlay.firstElementChild?.scrollTop ?? 0) : 0;
    this.screen = name;
    this.overlay.dataset.screen = name;
    content.classList.toggle('still', again);
    this.overlay.replaceChildren(content);
    if (scroll) content.scrollTop = scroll;
    this.overlay.classList.remove('hidden');
    this.overlay.classList.toggle('see-through', seeThrough);
  }

  hideScreen(): void {
    this.screen = null;
    this.overlay.classList.add('hidden');
    this.overlay.replaceChildren();
  }

  setHudVisible(visible: boolean): void {
    this.hud.element.classList.toggle('hidden', !visible);
    if (!visible) {
      this.center.textContent = '';
      this.banner.classList.add('hidden');
    }
  }

  /** Big text in the middle of the screen for a short time ("GO !"). */
  flash(text: string, seconds = 0.8): void {
    this.center.textContent = text;
    this.flashTimer = seconds;
  }

  goal(scoringTeam: Team, scorer: PlayerState | undefined): void {
    const ownGoal = scorer !== undefined && scorer.team !== scoringTeam;
    this.banner.replaceChildren(
      h('div', 'goal-title', 'BUUUT !'),
      h('div', 'goal-sub', ownGoal ? 'Contre son camp !' : `Les ${teamName(scoringTeam)} marquent !`),
    );
    this.banner.style.setProperty('--team', teamColor(scoringTeam));
    this.banner.classList.remove('hidden');
    this.bannerTimer = 2.3;
  }

  update(state: GameState, local: PlayerState | undefined, ping: number | null, dt: number): void {
    this.hud.update(state, local, ping);

    this.flashTimer = Math.max(0, this.flashTimer - dt);
    if (state.match.phase === 'countdown' && state.players.length > 0) {
      this.center.textContent = String(Math.ceil(state.match.phaseTime));
    } else if (this.flashTimer === 0) {
      this.center.textContent = '';
    }

    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.bannerTimer === 0) this.banner.classList.add('hidden');
  }
}
