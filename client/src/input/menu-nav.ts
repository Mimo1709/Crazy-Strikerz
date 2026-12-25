/**
 * Menus with a controller: the D-pad or the left stick moves the focus from button to button (to the nearest one
 * in that direction, like on a console), A clicks, B goes back.
 */

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/**
 * The index of the box to go to from `from` in a direction, or null when there is none that way. Boxes straight
 * in that direction win over those far to the side.
 */
export const nextInDirection = (boxes: readonly Box[], from: number, direction: Direction): number | null => {
  const origin = center(boxes[from]!);
  let best: number | null = null;
  let bestScore = Infinity;
  boxes.forEach((box, i) => {
    if (i === from) return;
    const c = center(box);
    const dx = c.x - origin.x;
    const dy = c.y - origin.y;
    const along = direction === 'left' ? -dx : direction === 'right' ? dx : direction === 'up' ? -dy : dy;
    const across = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (along <= 1) return;
    const score = along + across * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
};

const FOCUSABLE = 'button:not([disabled]), input, select, [tabindex="0"]';

/** The things that can take the focus on a screen, visible ones only. */
export const focusables = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);

/** The focused element of the screen, or (none yet) its main button. */
const focusedIn = (root: HTMLElement, items: HTMLElement[]): HTMLElement | null =>
  items.find((el) => el === document.activeElement) ??
  root.querySelector<HTMLElement>('.btn.primary, .menu-tile.hero') ??
  items[0] ??
  null;

/** Moves the focus one step in a direction. The first press only shows where the focus is. */
export const moveFocus = (root: HTMLElement, direction: Direction): void => {
  const items = focusables(root);
  const current = focusedIn(root, items);
  if (!current) return;
  if (current !== document.activeElement) {
    current.focus();
    return;
  }
  const next = nextInDirection(
    items.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    }),
    items.indexOf(current),
    direction,
  );
  if (next !== null) {
    items[next]!.focus();
    items[next]!.scrollIntoView({ block: 'nearest' });
  }
};

/** A: clicks the focused button (or the main one when nothing has the focus yet). */
export const activate = (root: HTMLElement): void => {
  const items = focusables(root);
  const current = focusedIn(root, items);
  if (current instanceof HTMLInputElement && current.type === 'range') return;
  current?.click();
  if (current instanceof HTMLInputElement) current.focus();
};

/** B: the screen's way back (its "Retour", "Annuler" or "Quitter" button). */
export const goBack = (root: HTMLElement): boolean => {
  const back =
    root.querySelector<HTMLElement>('[data-back]') ??
    focusables(root).find((el) => /^(Retour|Annuler|Quitter|Reprendre)\b/.test(el.textContent?.trim() ?? ''));
  back?.click();
  return back !== undefined && back !== null;
};

/** Left and right on a slider change its value, like the arrow keys. */
export const nudgeSlider = (root: HTMLElement, direction: Direction): boolean => {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement) || el.type !== 'range' || !root.contains(el)) return false;
  if (direction !== 'left' && direction !== 'right') return false;
  if (direction === 'left') el.stepDown();
  else el.stepUp();
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};
