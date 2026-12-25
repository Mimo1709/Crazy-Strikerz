import {
  ACTION_LABELS,
  AXIS_LABELS,
  axisLabel,
  bindAxis,
  bindButton,
  bindKey,
  buttonLabel,
  DEFAULT_BINDINGS,
  KEY_ACTIONS,
  keyLabel,
  PAD_ACTIONS,
  STICK_AXES,
  type Bindings,
  type KeyAction,
  type PadAction,
  type StickAxis,
} from '../../input/bindings.ts';
import { button, h, panel, title } from '../components.ts';

export interface ControlsScreen {
  bindings: Bindings;
  /** The keyboard layout, to print "Z" for KeyW on AZERTY. */
  layout?: ReadonlyMap<string, string>;
  /** Waits for the next controller button (null: cancelled, or no controller). */
  waitButton: () => Promise<number | null>;
  /** Waits for the next controller axis pushed far (null: cancelled, or no controller). */
  waitAxis: () => Promise<number | null>;
  /** A controller is plugged in. */
  gamepad: boolean;
  onChange: (bindings: Bindings) => void;
  onBack: () => void;
}

/** What never moves: the mouse aims, Escape / Start pause, 1 to 4 / D-pad send quick messages. */
const FIXED: [string, string, string][] = [
  ['Regarder et viser', 'Souris', '—'],
  ['Pause', 'Échap', 'Start'],
  ['Messages rapides', '1 2 3 4', 'Croix ↑ → ↓ ←'],
];

/** The action of a controller button, in the same words as the keyboard's. */
const PAD_LABELS: Record<PadAction, string> = {
  kick: ACTION_LABELS.kick,
  jump: ACTION_LABELS.jump,
  tackle: ACTION_LABELS.tackle,
  sprint: ACTION_LABELS.sprint,
  ulti: ACTION_LABELS.ulti,
};

/**
 * The Commandes screen: every action, its key and its controller button. Clicking one waits for the new key
 * (or mouse button, or controller button); Escape cancels. Changes are saved at once.
 */
export const controlsScreen = (screen: ControlsScreen) => {
  let bindings = screen.bindings;
  const root = panel();
  root.classList.add('wide');
  let cancelCapture: (() => void) | null = null;

  const apply = (next: Bindings) => {
    bindings = next;
    screen.onChange(next);
    render();
  };

  /** Waits for a key or a mouse button for this action. */
  const captureKey = (action: KeyAction, node: HTMLElement) => {
    cancelCapture?.();
    node.textContent = 'Appuie sur une touche…';
    node.classList.add('waiting');
    const done = () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onMouse, true);
      cancelCapture = null;
    };
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      done();
      if (e.code === 'Escape') render();
      else apply(bindKey(bindings, action, e.code));
    };
    const onMouse = (e: MouseEvent) => {
      // The click that started the capture is not the new key.
      if (e.target === node) return;
      e.preventDefault();
      e.stopPropagation();
      done();
      apply(bindKey(bindings, action, `Mouse${e.button}`));
    };
    window.addEventListener('keydown', onKey, true);
    // After this click's own mousedown is over.
    setTimeout(() => window.addEventListener('mousedown', onMouse, true), 0);
    cancelCapture = () => {
      done();
      render();
    };
  };

  const captureButton = async (action: PadAction, node: HTMLElement) => {
    cancelCapture?.();
    node.textContent = 'Appuie sur un bouton…';
    node.classList.add('waiting');
    const button = await screen.waitButton();
    if (!root.isConnected) return;
    if (button === null) render();
    else apply(bindButton(bindings, action, button));
  };

  const captureAxis = async (direction: StickAxis, node: HTMLElement) => {
    cancelCapture?.();
    node.textContent = 'Pousse le stick…';
    node.classList.add('waiting');
    const axis = await screen.waitAxis();
    if (!root.isConnected) return;
    if (axis === null) render();
    else apply(bindAxis(bindings, direction, axis));
  };

  const axisCell = (direction: StickAxis) => {
    const node = h('button', 'bind', axisLabel(bindings.axes[direction]));
    node.title = AXIS_LABELS[direction];
    node.addEventListener('click', () => void captureAxis(direction, node));
    return node;
  };

  const keyCell = (action: KeyAction) => {
    const node = h(
      'button',
      'bind',
      bindings.keyboard[action].map((c) => keyLabel(c, screen.layout)).join(' / '),
    );
    node.addEventListener('click', () => captureKey(action, node));
    return node;
  };

  const padCell = (action: KeyAction) => {
    const pad = PAD_ACTIONS.find((a) => a === action);
    if (!pad) return h('span', 'bind-fixed', action === 'chat' ? '—' : 'Stick (voir plus bas)');
    const node = h('button', 'bind', buttonLabel(bindings.gamepad[pad]));
    node.title = PAD_LABELS[pad];
    node.addEventListener('click', () => void captureButton(pad, node));
    return node;
  };

  const render = () => {
    root.replaceChildren(
      title('Commandes'),
      h(
        'div',
        'bindings',
        h(
          'div',
          'bind-head',
          h('span', '', 'Action'),
          h('span', '', 'Clavier / souris'),
          h('span', '', 'Manette'),
        ),
        ...KEY_ACTIONS.map((action) =>
          h(
            'div',
            'bind-row',
            h('span', 'bind-action', ACTION_LABELS[action]),
            keyCell(action),
            padCell(action),
          ),
        ),
        ...STICK_AXES.map((direction) =>
          h(
            'div',
            'bind-row',
            h('span', 'bind-action', AXIS_LABELS[direction]),
            h('span', 'bind-fixed', direction.startsWith('look') ? 'Souris' : '—'),
            axisCell(direction),
          ),
        ),
        ...FIXED.map(([label, keys, pad]) =>
          h(
            'div',
            'bind-row fixed',
            h('span', 'bind-action', label),
            h('span', 'bind-fixed', keys),
            h('span', 'bind-fixed', pad),
          ),
        ),
      ),
      h(
        'p',
        'hint',
        screen.gamepad ? 'Manette détectée.' : 'Branche une manette et appuie sur un bouton pour la régler.',
      ),
      h(
        'div',
        'menu row',
        button('Par défaut', () => apply(DEFAULT_BINDINGS), 'secondary'),
        button(
          'Retour',
          () => {
            cancelCapture?.();
            screen.onBack();
          },
          'secondary',
        ),
      ),
    );
  };
  render();
  return root;
};
