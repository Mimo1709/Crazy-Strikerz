import { describe, expect, it } from 'vitest';
import {
  bindAxis,
  bindButton,
  bindKey,
  buttonLabel,
  completeBindings,
  DEFAULT_BINDINGS,
  KEY_ACTIONS,
  keyLabel,
  PAD_ACTIONS,
} from '../../src/input/bindings.ts';

describe('keyboard bindings', () => {
  it('put a new key on an action', () => {
    const next = bindKey(DEFAULT_BINDINGS, 'ulti', 'KeyG');
    expect(next.keyboard.ulti).toEqual(['KeyG']);
    expect(DEFAULT_BINDINGS.keyboard.ulti).toEqual(['KeyF']);
  });

  it('swap with the action that had the key, so none is left without one', () => {
    const next = bindKey(DEFAULT_BINDINGS, 'ulti', 'Space');
    expect(next.keyboard.ulti).toEqual(['Space']);
    expect(next.keyboard.jump).toEqual(['KeyF']);
  });

  it('only take the key away when the other action keeps another one', () => {
    const next = bindKey(DEFAULT_BINDINGS, 'jump', 'ArrowUp');
    expect(next.keyboard.forward).toEqual(['KeyW']);
  });

  it('accept mouse buttons', () => {
    const next = bindKey(DEFAULT_BINDINGS, 'kick', 'Mouse2');
    expect(next.keyboard.kick).toEqual(['Mouse2']);
    expect(next.keyboard.tackle).toEqual(['KeyE']);
  });

  it('never take Escape or the quick chat keys', () => {
    expect(bindKey(DEFAULT_BINDINGS, 'jump', 'Escape')).toBe(DEFAULT_BINDINGS);
    expect(bindKey(DEFAULT_BINDINGS, 'jump', 'Digit2')).toBe(DEFAULT_BINDINGS);
  });

  it('every key does one thing only', () => {
    let b = DEFAULT_BINDINGS;
    for (const [action, code] of [
      ['kick', 'KeyE'],
      ['tackle', 'KeyQ'],
      ['sprint', 'KeyE'],
      ['left', 'Mouse0'],
    ] as const)
      b = bindKey(b, action, code);
    const all = KEY_ACTIONS.flatMap((a) => b.keyboard[a]);
    expect(new Set(all).size).toBe(all.length);
    for (const a of KEY_ACTIONS) expect(b.keyboard[a].length).toBeGreaterThan(0);
  });
});

describe('controller bindings', () => {
  it('swap two buttons', () => {
    const next = bindButton(DEFAULT_BINDINGS, 'jump', DEFAULT_BINDINGS.gamepad.kick);
    expect(next.gamepad.jump).toBe(DEFAULT_BINDINGS.gamepad.kick);
    expect(next.gamepad.kick).toBe(DEFAULT_BINDINGS.gamepad.jump);
  });

  it('never take Start or the D-pad', () => {
    expect(bindButton(DEFAULT_BINDINGS, 'jump', 9)).toBe(DEFAULT_BINDINGS);
    expect(bindButton(DEFAULT_BINDINGS, 'jump', 12)).toBe(DEFAULT_BINDINGS);
  });

  it('use different buttons for every action by default', () => {
    const buttons = PAD_ACTIONS.map((a) => DEFAULT_BINDINGS.gamepad[a]);
    expect(new Set(buttons).size).toBe(buttons.length);
  });
});

describe('saved bindings', () => {
  it('are completed with the defaults when something is missing or broken', () => {
    const b = completeBindings({ keyboard: { jump: ['KeyJ'], kick: 'oops' }, gamepad: { ulti: 99 } });
    expect(b.keyboard.jump).toEqual(['KeyJ']);
    expect(b.keyboard.kick).toEqual(DEFAULT_BINDINGS.keyboard.kick);
    expect(b.gamepad.ulti).toBe(DEFAULT_BINDINGS.gamepad.ulti);
    expect(completeBindings(null)).toEqual(DEFAULT_BINDINGS);
  });
});

describe('labels', () => {
  it('print the letter of the real layout when known', () => {
    expect(keyLabel('KeyW', new Map([['KeyW', 'z']]))).toBe('Z');
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Digit3')).toBe('3');
  });

  it('name the special keys and the mouse in French', () => {
    expect(keyLabel('Space')).toBe('Espace');
    expect(keyLabel('ShiftLeft')).toBe('Maj');
    expect(keyLabel('Mouse0')).toBe('Clic gauche');
  });

  it('name the controller buttons like on an Xbox controller', () => {
    expect(buttonLabel(0)).toBe('A');
    expect(buttonLabel(7)).toBe('RT');
    expect(buttonLabel(30)).toBe('Bouton 30');
  });
});

describe('stick axes', () => {
  it('swap two axes, so every direction keeps one', () => {
    const next = bindAxis(DEFAULT_BINDINGS, 'lookY', 5);
    expect(next.axes.lookY).toBe(5);
    const swapped = bindAxis(DEFAULT_BINDINGS, 'lookX', 3);
    expect(swapped.axes).toMatchObject({ lookX: 3, lookY: 2 });
  });

  it('are completed with the defaults in an older save', () => {
    expect(completeBindings({ axes: { lookY: 4, lookX: 'x' } }).axes).toEqual({
      ...DEFAULT_BINDINGS.axes,
      lookY: 4,
    });
  });
});
