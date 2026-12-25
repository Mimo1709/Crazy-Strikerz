import { clamp, neutralInput, type PlayerInput } from '@crazy-strikerz/shared';
import { DEFAULT_BINDINGS, type Bindings, type KeyAction } from './bindings.ts';

/** Radians per pixel of mouse movement, before the sensitivity setting. */
const MOUSE_SENSITIVITY = 0.0025;
export const MIN_PITCH = -0.55;
export const MAX_PITCH = 0.5;
/**
 * The camera naturally looks slightly down at the player; this offset turns that view into a flat shot.
 * Looking up from there lifts the shot, up to a lob.
 */
export const AIM_PITCH_OFFSET = 0.3;

/** A press is seen as held at least this long, so a quick click is never lost between two ticks (60 Hz). */
const CLICK_HOLD_MS = 35;

/** The keyboard's real layout, when the browser tells it (Chrome, Edge): to print "Z" for KeyW on AZERTY. */
interface KeyboardLayoutApi {
  getLayoutMap(): Promise<ReadonlyMap<string, string>>;
}

/** Text fields (the chat, a pseudo): typing in them never moves the player. */
const isTyping = (event: Event): boolean => {
  const target = event.target as HTMLElement | null;
  return target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
};

/**
 * Turns the keyboard and the mouse into player inputs. The mouse moves the camera and aims. Every action follows
 * the player's bindings (Commandes screen); mouse buttons count as keys named "Mouse0", "Mouse2"…
 */
export class KeyboardMouseInput {
  yaw = 0;
  /** Camera pitch: positive = looking up. */
  pitch = -0.2;
  /** Multiplier from the settings screen. */
  sensitivity = 1;
  bindings: Bindings = DEFAULT_BINDINGS;
  /** The keyboard's layout once known (for the names of the keys). */
  layout: ReadonlyMap<string, string> | undefined;
  /** Keys and mouse buttons held down. */
  private readonly keys = new Set<string>();
  /** When each key or button was last pressed (ms, the clock of `performance.now()`). */
  private readonly pressedAt = new Map<string, number>();
  /**
   * The last letter key pressed, as printed on the keyboard (A to Z, AZERTY or QWERTY alike), and when:
   * the letters of a clash.
   */
  letterPressed: { key: string; at: number } | null = null;
  /** Called on a key press during play, before anything else (quick chat, opening the chat…). */
  onKey: ((code: string, event: KeyboardEvent) => void) | null = null;
  /** The last moment the keyboard or the mouse was used (ms): the game shows the hints of the last device used. */
  lastUsed = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      this.lastUsed = performance.now();
      if (!this.keys.has(e.code)) this.pressedAt.set(e.code, e.timeStamp);
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
      if (!e.repeat && /^[a-z]$/i.test(e.key))
        this.letterPressed = { key: e.key.toUpperCase(), at: e.timeStamp };
      if (!e.repeat) this.onKey?.(e.code, e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.release());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      const code = `Mouse${e.button}`;
      this.lastUsed = performance.now();
      this.keys.add(code);
      this.pressedAt.set(code, e.timeStamp);
    });
    window.addEventListener('mouseup', (e) => this.keys.delete(`Mouse${e.button}`));
    // The right button tackles: no context menu over the game.
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.lastUsed = performance.now();
      const turn = MOUSE_SENSITIVITY * this.sensitivity;
      this.yaw += e.movementX * turn;
      this.pitch = clamp(this.pitch - e.movementY * turn, MIN_PITCH, MAX_PITCH);
    });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked) this.release();
    });
    const keyboard = (navigator as Navigator & { keyboard?: KeyboardLayoutApi }).keyboard;
    keyboard
      ?.getLayoutMap()
      .then((layout) => (this.layout = layout))
      .catch(() => undefined);
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /**
   * Captures the mouse. Browsers refuse it for about a second after the player pressed Escape,
   * so a refusal is simply ignored (the player clicks again).
   */
  requestLock(): void {
    Promise.resolve(this.canvas.requestPointerLock()).catch(() => undefined);
  }

  releaseLock(): void {
    if (this.locked) document.exitPointerLock();
  }

  /** Points the camera toward a given yaw (used at each kick-off). */
  faceYaw(yaw: number): void {
    this.yaw = yaw;
    this.pitch = -0.2;
  }

  /** One of the keys of this action is held (or was pressed a moment ago: a click shorter than a frame counts). */
  held(action: KeyAction, keepFor = 0): boolean {
    const now = performance.now();
    return this.bindings.keyboard[action].some(
      (code) => this.keys.has(code) || now - (this.pressedAt.get(code) ?? -Infinity) < keepFor,
    );
  }

  sample(): PlayerInput {
    const aim = { aimYaw: this.yaw, aimPitch: this.pitch + AIM_PITCH_OFFSET };
    // Without the mouse captured (menu open, window switched), the player stands still.
    if (!this.locked) return { ...neutralInput(), ...aim };

    const axis = (plus: KeyAction, minus: KeyAction) =>
      (this.held(plus) ? 1 : 0) - (this.held(minus) ? 1 : 0);
    return {
      ...aim,
      moveX: axis('right', 'left'),
      moveZ: axis('forward', 'backward'),
      sprint: this.held('sprint'),
      jump: this.held('jump'),
      // A click shorter than a frame still counts: the press is kept for a little more than one tick.
      kick: this.held('kick', CLICK_HOLD_MS),
      tackle: this.held('tackle', CLICK_HOLD_MS),
      ulti: this.held('ulti'),
      // Filled in by the game during a clash (the letter typed, and how long it had been on screen).
      clashKey: '',
      clashTime: -1,
    };
  }

  private release(): void {
    this.keys.clear();
  }
}
