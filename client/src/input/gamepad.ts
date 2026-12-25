import { clamp, type PlayerInput } from '@crazy-strikerz/shared';
import { DEFAULT_BINDINGS, type Bindings, type PadAction } from './bindings.ts';

/** Stick positions closer to the centre than this are noise (worn sticks never rest exactly at 0). */
export const DEADZONE = 0.2;
/** Radians per second of camera turn with the right stick pushed fully, before the sensitivity setting. */
const TURN_SPEED = 2.8;
const PITCH_SPEED = 1.6;
/** An axis resting further than this from the centre is not a stick (a trigger resting at -1, say): its rest is taken as 0. */
const OFF_CENTRE_REST = 0.5;
/** Moving an axis this far from its rest binds it (in the Commandes screen). */
const AXIS_PICK = 0.6;
/** A trigger counts as pressed past this point. */
const TRIGGER_PRESS = 0.3;

export const BUTTON = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  BACK: 8,
  START: 9,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const;

/** The four face buttons, used to answer the letters of a clash with a controller. */
export const FACE_BUTTONS = [BUTTON.A, BUTTON.B, BUTTON.X, BUTTON.Y] as const;

/**
 * A stick value past the deadzone, rescaled so it still goes smoothly from 0 to 1 (no jump at the edge of the
 * deadzone).
 */
export const applyDeadzone = (value: number): number => {
  const size = Math.abs(value);
  if (size < DEADZONE) return 0;
  return Math.sign(value) * Math.min(1, (size - DEADZONE) / (1 - DEADZONE));
};

/**
 * Where each axis rests when nobody touches it. A stick rests near 0 (its small drift is the deadzone's job), but
 * some controllers report analog triggers as axes resting at -1 or 1: their rest is kept, so a released trigger
 * reads 0 instead of a stick pushed all the way.
 */
export const restingPoints = (axes: readonly number[]): number[] =>
  axes.map((value) => (Math.abs(value) > OFF_CENTRE_REST ? value : 0));

/**
 * With a controller, the letters of a clash are answered with the face buttons: each letter goes with one of A,
 * B, X, Y (shown under it). The same letter always asks for the same button, on every screen.
 */
export const padButtonFor = (letter: string): number =>
  FACE_BUTTONS[(letter.toUpperCase().charCodeAt(0) - 65 + 26) % FACE_BUTTONS.length]!;

/**
 * What a face button types during a clash: the letter on screen when it is its button, another letter otherwise
 * (a mistake, like a wrong key on the keyboard).
 */
export const letterForButton = (button: number, letter: string): string =>
  padButtonFor(letter) === button ? letter : letter === 'A' ? 'B' : 'A';

/**
 * A controller (standard layout: Xbox, PlayStation, Switch Pro… in a browser). The left stick moves, the right
 * stick turns the camera, and every action follows the player's bindings. Read once per frame with `poll`.
 */
export class GamepadInput {
  bindings: Bindings = DEFAULT_BINDINGS;
  /** Multiplier from the settings screen (the same as the mouse). */
  sensitivity = 1;
  /** The last moment the controller was used (ms): the game shows the hints of the last device used. */
  lastUsed = 0;
  private pad: Gamepad | null = null;
  private previous: boolean[] = [];
  private current: boolean[] = [];
  /** Where each axis rests, read when the controller is plugged in (0 for the sticks, ±1 for analog triggers). */
  private rest: number[] = [];
  private restOf: string | null = null;
  private previousAxes: number[] = [];

  /** Reads the controller's state for this frame. */
  poll(): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    this.pad = [...pads].find((p): p is Gamepad => p !== null && p.connected) ?? null;
    if (this.pad && this.restOf !== this.pad.id) {
      this.restOf = this.pad.id;
      this.rest = restingPoints(this.pad.axes);
    }
    this.previous = this.current;
    this.current = this.pad ? this.pad.buttons.map((b, i) => this.isDown(b, i)) : [];
    const axes = this.bindings.axes;
    if (
      this.current.some(Boolean) ||
      Math.hypot(
        this.stick(axes.moveX),
        this.stick(axes.moveY),
        this.stick(axes.lookX),
        this.stick(axes.lookY),
      ) > 0
    )
      this.lastUsed = performance.now();
  }

  get connected(): boolean {
    return this.pad !== null;
  }

  /** A controller is plugged and was used more recently than the keyboard and mouse. */
  activeOver(otherLastUsed: number): boolean {
    return this.connected && this.lastUsed > otherLastUsed;
  }

  down(button: number): boolean {
    return this.current[button] ?? false;
  }

  /** Pressed during this frame (it was up the frame before). */
  justPressed(button: number): boolean {
    return this.down(button) && !(this.previous[button] ?? false);
  }

  /** The first button pressed during this frame, or null (to bind a button to an action). */
  firstJustPressed(): number | null {
    const index = this.current.findIndex((down, i) => down && !(this.previous[i] ?? false));
    return index === -1 ? null : index;
  }

  /** -1..1 of an axis, measured from where it rests, deadzone applied. */
  stick(axis: number): number {
    const raw = this.pad?.axes[axis] ?? 0;
    return applyDeadzone(clamp(raw - (this.rest[axis] ?? 0), -1, 1));
  }

  /** The first axis pushed far from its rest during this frame, or null (to bind an axis to a stick direction). */
  firstMovedAxis(): number | null {
    const count = this.pad?.axes.length ?? 0;
    const now = Array.from({ length: count }, (_, i) => Math.abs(this.stick(i)) > AXIS_PICK);
    const index = now.findIndex((moved, i) => moved && !this.previousAxes[i]);
    this.previousAxes = now.map(Number);
    return index === -1 ? null : index;
  }

  /** Turns the camera with the right stick: changes the yaw and the pitch given. */
  turn(view: { yaw: number; pitch: number }, dt: number, minPitch: number, maxPitch: number): void {
    view.yaw += this.stick(this.bindings.axes.lookX) * TURN_SPEED * this.sensitivity * dt;
    view.pitch = clamp(
      view.pitch - this.stick(this.bindings.axes.lookY) * PITCH_SPEED * this.sensitivity * dt,
      minPitch,
      maxPitch,
    );
  }

  /** The player's input from the controller (the aim comes from the camera). */
  sample(aim: { aimYaw: number; aimPitch: number }): PlayerInput {
    const action = (a: PadAction) => this.down(this.bindings.gamepad[a]);
    return {
      ...aim,
      moveX: this.stick(this.bindings.axes.moveX),
      // Pushing the stick up is negative on every controller.
      moveZ: -this.stick(this.bindings.axes.moveY),
      sprint: action('sprint'),
      jump: action('jump'),
      kick: action('kick'),
      tackle: action('tackle'),
      ulti: action('ulti'),
      clashKey: '',
      clashTime: -1,
    };
  }

  /** Triggers are analog: a light pull counts as a press. */
  private isDown(button: GamepadButton, index: number): boolean {
    return button.pressed || ((index === 6 || index === 7) && button.value > TRIGGER_PRESS);
  }
}
