/**
 * Which key or button does what. Every action can be moved to another key (keyboard and mouse) or another
 * button (controller), from the Commandes screen. Keyboard keys are physical positions (KeyboardEvent.code):
 * the same place on an AZERTY or a QWERTY keyboard; mouse buttons are "Mouse0" (left), "Mouse1", "Mouse2" (right).
 */

export type KeyAction =
  'forward' | 'backward' | 'left' | 'right' | 'sprint' | 'jump' | 'kick' | 'tackle' | 'ulti' | 'chat';

export type PadAction = 'jump' | 'kick' | 'tackle' | 'sprint' | 'ulti';

/** The four directions read on the sticks: moving (left stick) and turning the camera (right stick). */
export type StickAxis = 'moveX' | 'moveY' | 'lookX' | 'lookY';

export interface Bindings {
  /** Each action, its keys: the first is the main one, the others work too (the arrows…). */
  keyboard: Record<KeyAction, string[]>;
  /** Each action, its button on a standard controller (Xbox layout: 0 = A, 1 = B, 2 = X, 3 = Y…). */
  gamepad: Record<PadAction, number>;
  /** Each stick direction, its axis on the controller (0, 1: left stick and 2, 3: right stick on most of them). */
  axes: Record<StickAxis, number>;
}

export const KEY_ACTIONS: readonly KeyAction[] = [
  'forward',
  'backward',
  'left',
  'right',
  'sprint',
  'jump',
  'kick',
  'tackle',
  'ulti',
  'chat',
];

export const PAD_ACTIONS: readonly PadAction[] = ['kick', 'jump', 'tackle', 'sprint', 'ulti'];

export const STICK_AXES: readonly StickAxis[] = ['moveX', 'moveY', 'lookX', 'lookY'];

export const AXIS_LABELS: Record<StickAxis, string> = {
  moveX: 'Se déplacer (gauche / droite)',
  moveY: 'Se déplacer (avant / arrière)',
  lookX: 'Caméra (gauche / droite)',
  lookY: 'Caméra (haut / bas)',
};

export const ACTION_LABELS: Record<KeyAction, string> = {
  forward: 'Avancer',
  backward: 'Reculer',
  left: 'Aller à gauche',
  right: 'Aller à droite',
  sprint: 'Sprinter',
  jump: 'Sauter / tête',
  kick: 'Frapper (maintenir pour charger)',
  tackle: 'Tacle glissé',
  ulti: 'Ulti',
  chat: 'Écrire dans le chat',
};

export const DEFAULT_BINDINGS: Bindings = {
  keyboard: {
    forward: ['KeyW', 'ArrowUp'],
    backward: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    sprint: ['ShiftLeft', 'ShiftRight'],
    jump: ['Space'],
    kick: ['Mouse0'],
    tackle: ['Mouse2', 'KeyE'],
    ulti: ['KeyF'],
    chat: ['KeyT'],
  },
  gamepad: { kick: 7, jump: 0, tackle: 1, sprint: 6, ulti: 3 },
  axes: { moveX: 0, moveY: 1, lookX: 2, lookY: 3 },
};

/** Keys the game keeps for itself: Escape (pause, and the browser frees the mouse with it), 1 to 4 (quick chat). */
export const RESERVED_KEYS = ['Escape', 'Digit1', 'Digit2', 'Digit3', 'Digit4'];
/** Buttons kept: Start (pause), the D-pad (quick chat), the sticks' clicks are free. */
export const RESERVED_BUTTONS = [9, 12, 13, 14, 15];

const copy = (bindings: Bindings): Bindings => ({
  keyboard: Object.fromEntries(
    KEY_ACTIONS.map((a) => [a, [...bindings.keyboard[a]]]),
  ) as Bindings['keyboard'],
  gamepad: { ...bindings.gamepad },
  axes: { ...bindings.axes },
});

/**
 * Puts a key on an action. A key does one thing only: if another action used it, that action gets this action's
 * old main key instead (the two swap), so no action is ever left without a key.
 */
export const bindKey = (bindings: Bindings, action: KeyAction, code: string): Bindings => {
  if (RESERVED_KEYS.includes(code)) return bindings;
  const next = copy(bindings);
  const previous = next.keyboard[action][0];
  for (const other of KEY_ACTIONS) {
    if (other === action || !next.keyboard[other].includes(code)) continue;
    const rest = next.keyboard[other].filter((c) => c !== code);
    next.keyboard[other] = rest.length || previous === undefined ? rest : [previous];
  }
  next.keyboard[action] = [code];
  return next;
};

/** Puts a button on an action; the action that had it takes this action's old button (they swap). */
export const bindButton = (bindings: Bindings, action: PadAction, button: number): Bindings => {
  if (RESERVED_BUTTONS.includes(button)) return bindings;
  const next = copy(bindings);
  const holder = PAD_ACTIONS.find((a) => a !== action && next.gamepad[a] === button);
  if (holder) next.gamepad[holder] = next.gamepad[action];
  next.gamepad[action] = button;
  return next;
};

/** Puts an axis on a stick direction; the direction that had it takes this one's old axis (they swap). */
export const bindAxis = (bindings: Bindings, direction: StickAxis, axis: number): Bindings => {
  const next = copy(bindings);
  const holder = STICK_AXES.find((d) => d !== direction && next.axes[d] === axis);
  if (holder) next.axes[holder] = next.axes[direction];
  next.axes[direction] = axis;
  return next;
};

/** Saved bindings, completed with the defaults for anything missing or broken (an older save, a new action). */
export const completeBindings = (saved: unknown): Bindings => {
  const raw = (typeof saved === 'object' && saved !== null ? saved : {}) as Partial<Bindings>;
  const keyboard = { ...DEFAULT_BINDINGS.keyboard };
  for (const action of KEY_ACTIONS) {
    const keys = raw.keyboard?.[action];
    if (Array.isArray(keys) && keys.length && keys.every((k) => typeof k === 'string'))
      keyboard[action] = keys;
  }
  const gamepad = { ...DEFAULT_BINDINGS.gamepad };
  for (const action of PAD_ACTIONS) {
    const button = raw.gamepad?.[action];
    if (Number.isInteger(button) && button! >= 0 && button! < 20) gamepad[action] = button!;
  }
  const axes = { ...DEFAULT_BINDINGS.axes };
  for (const direction of STICK_AXES) {
    const axis = raw.axes?.[direction];
    if (Number.isInteger(axis) && axis! >= 0 && axis! < 10) axes[direction] = axis!;
  }
  return { keyboard, gamepad, axes };
};

const NAMED_KEYS: Record<string, string> = {
  Mouse0: 'Clic gauche',
  Mouse1: 'Clic molette',
  Mouse2: 'Clic droit',
  Mouse3: 'Souris 4',
  Mouse4: 'Souris 5',
  Space: 'Espace',
  ShiftLeft: 'Maj',
  ShiftRight: 'Maj droite',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl droite',
  AltLeft: 'Alt',
  AltRight: 'Alt Gr',
  Tab: 'Tab',
  CapsLock: 'Verr. Maj',
  Enter: 'Entrée',
  Backspace: 'Retour arrière',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

/**
 * What to print for a key. `layout` is the keyboard's real layout when the browser gives it (on AZERTY, "KeyW"
 * is printed "Z"); without it, the QWERTY letter.
 */
export const keyLabel = (code: string, layout?: ReadonlyMap<string, string>): string => {
  const named = NAMED_KEYS[code];
  if (named) return named;
  const typed = layout?.get(code);
  if (typed) return typed.toUpperCase();
  const match = /^(?:Key|Digit|Numpad)(.+)$/.exec(code);
  return match ? match[1]! : code;
};

const BUTTON_NAMES = [
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  'LT',
  'RT',
  'Back',
  'Start',
  'L3',
  'R3',
  '↑',
  '↓',
  '←',
  '→',
];

/** A controller button, with the Xbox names (A, B, X, Y, LB, RT…). */
export const buttonLabel = (button: number): string => BUTTON_NAMES[button] ?? `Bouton ${button}`;

/** A controller axis: its stick when it is a usual one, its number otherwise. */
export const axisLabel = (axis: number): string =>
  ['Stick gauche ↔', 'Stick gauche ↕', 'Stick droit ↔', 'Stick droit ↕'][axis] ?? `Axe ${axis}`;
