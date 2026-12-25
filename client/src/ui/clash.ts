import { CLASH, type ClashPhase, type ClashWinner } from '@crazy-strikerz/shared';
import { h } from './components.ts';

export interface ClashSide {
  name: string;
  color: string;
  /** Per letter so far: true typed right, false a mistake. */
  answers: boolean[];
}

export interface ClashView {
  phase: ClashPhase;
  letters: string[];
  index: number;
  /** 0..1: how much of the letter's time is gone. */
  timeUsed: number;
  attacker: ClashSide;
  defender: ClashSide;
  /** The name of the ulti being countered ("Dribble éclair"). */
  ulti: string;
  /** The player at this computer is one of the two: they must type. */
  involved: boolean;
  /** What the local player typed for the letter on screen: right, wrong, or not yet. */
  mine: boolean | null;
  winner: ClashWinner | null;
  /** With a controller: the button that answers the letter on screen ("A", "Y"…), null on the keyboard. */
  padButton: string | null;
}

const RING = 2 * Math.PI * 54;

/**
 * The clash, like the quick-time events of console games: a big key in the middle of the screen with a ring of
 * time running out around it, the five letters below, each player's hits and misses on their side, and the edges
 * of the screen closing in, dark red and pulsing like a heartbeat.
 */
export class ClashScreen {
  readonly element = h('div', 'clash hidden');
  private readonly vignette = h('div', 'clash-vignette');
  private readonly title = h('div', 'clash-title', 'CLASH !');
  private readonly subtitle = h('div', 'clash-subtitle');
  private readonly key = h('div', 'qte-key');
  private readonly keyLetter = h('span', 'qte-letter');
  private readonly ring: SVGCircleElement;
  private readonly sequence = h('div', 'qte-sequence');
  private readonly sides = [h('div', 'clash-side left'), h('div', 'clash-side right')];
  private readonly hint = h('div', 'clash-hint');
  private readonly verdict = h('div', 'clash-verdict');
  private shownIndex = -1;
  private shownMine: boolean | null = null;

  constructor() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.classList.add('qte-ring');
    const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    this.ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const circle of [track, this.ring]) {
      circle.setAttribute('cx', '60');
      circle.setAttribute('cy', '60');
      circle.setAttribute('r', '54');
    }
    track.classList.add('qte-track');
    this.ring.classList.add('qte-time');
    this.ring.setAttribute('stroke-dasharray', String(RING));
    svg.append(track, this.ring);
    this.key.append(svg, this.keyLetter);
    this.element.append(
      this.vignette,
      h('div', 'clash-top', this.title, this.subtitle),
      h('div', 'clash-row', this.sides[0]!, this.key, this.sides[1]!),
      this.sequence,
      this.hint,
      this.verdict,
    );
  }

  update(view: ClashView | null): void {
    this.element.classList.toggle('hidden', view === null);
    if (!view) {
      this.shownIndex = -1;
      return;
    }
    this.element.dataset.phase = view.phase;
    this.element.classList.toggle('involved', view.involved);
    this.subtitle.textContent = `${view.attacker.name} lance ${view.ulti} · ${view.defender.name} contre !`;

    for (const [i, side] of [view.attacker, view.defender].entries()) {
      const node = this.sides[i]!;
      node.style.setProperty('--team', side.color);
      node.replaceChildren(
        h('div', 'clash-name', side.name),
        h(
          'div',
          'clash-marks',
          ...Array.from({ length: CLASH.letters }, (_, k) =>
            h('span', `clash-mark ${side.answers[k] === undefined ? '' : side.answers[k] ? 'hit' : 'miss'}`),
          ),
        ),
      );
      node.classList.toggle('won', view.winner === (i === 0 ? 'attacker' : 'defender'));
      node.classList.toggle(
        'lost',
        view.winner !== null && view.winner !== (i === 0 ? 'attacker' : 'defender'),
      );
    }

    const letters = view.phase === 'letters';
    this.key.classList.toggle('hidden', !letters);
    if (letters) {
      const letter = view.letters[view.index] ?? '';
      if (view.index !== this.shownIndex) {
        // A new key slams in.
        this.shownIndex = view.index;
        this.shownMine = null;
        this.keyLetter.textContent = letter;
        this.keyLetter.dataset.pad = view.padButton ?? '';
        this.restart(this.key, 'slam-key');
        this.key.classList.remove('right', 'wrong');
      }
      if (view.mine !== this.shownMine && view.mine !== null) {
        this.shownMine = view.mine;
        this.key.classList.add(view.mine ? 'right' : 'wrong');
        this.restart(this.key, view.mine ? 'pop-key' : 'shake-key');
      }
      this.ring.setAttribute('stroke-dashoffset', String(RING * view.timeUsed));
      this.element.style.setProperty('--danger', String(view.timeUsed));
    }
    this.sequence.replaceChildren(
      ...view.letters.map((l, k) =>
        h(
          'span',
          `qte-small ${k < view.index ? 'done' : k === view.index && letters ? 'now' : ''}`,
          k < view.index ? l : '?',
        ),
      ),
    );
    this.hint.textContent =
      view.phase === 'intro'
        ? view.involved
          ? 'Prépare-toi : tape les lettres le plus vite possible !'
          : 'Qui sera le plus rapide ?'
        : letters && view.involved
          ? view.padButton
            ? `APPUIE SUR ${view.padButton} !`
            : 'TAPE LA LETTRE !'
          : '';
    this.verdict.textContent =
      view.winner === 'attacker'
        ? `${view.attacker.name} passe !`
        : view.winner === 'defender'
          ? `${view.defender.name} contre !`
          : view.winner === 'none'
            ? 'Personne ne passe…'
            : '';
  }

  private restart(node: HTMLElement, animation: string): void {
    node.classList.remove('slam-key', 'pop-key', 'shake-key');
    void node.offsetWidth;
    node.classList.add(animation);
  }
}
