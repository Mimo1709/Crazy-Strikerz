import { describe, expect, it } from 'vitest';
import {
  applyDeadzone,
  BUTTON,
  DEADZONE,
  FACE_BUTTONS,
  letterForButton,
  padButtonFor,
  restingPoints,
} from '../../src/input/gamepad.ts';
import { nextInDirection, type Box } from '../../src/input/menu-nav.ts';

describe('controller sticks', () => {
  it('ignore the small noise around the centre', () => {
    expect(applyDeadzone(0)).toBe(0);
    expect(applyDeadzone(DEADZONE / 2)).toBe(0);
    expect(applyDeadzone(-DEADZONE / 2)).toBe(0);
  });

  it('go smoothly from 0 just past the deadzone to 1 at the edge', () => {
    expect(applyDeadzone(DEADZONE + 0.0001)).toBeCloseTo(0, 3);
    expect(applyDeadzone(1)).toBe(1);
    expect(applyDeadzone(-1)).toBe(-1);
    expect(applyDeadzone(0.6)).toBeGreaterThan(0.4);
    expect(applyDeadzone(1.2)).toBe(1);
  });
});

describe('clash letters with a controller', () => {
  it('give every letter one of the four face buttons, always the same', () => {
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') expect(FACE_BUTTONS).toContain(padButtonFor(letter));
    expect(padButtonFor('K')).toBe(padButtonFor('k'));
    const used = new Set([...'ABCD'].map(padButtonFor));
    expect(used.size).toBe(4);
  });

  it('type the letter on screen with its button, a wrong one with another', () => {
    const button = padButtonFor('Q');
    expect(letterForButton(button, 'Q')).toBe('Q');
    const other = FACE_BUTTONS.find((b) => b !== button)!;
    expect(letterForButton(other, 'Q')).not.toBe('Q');
    expect(letterForButton(padButtonFor('B') === BUTTON.A ? BUTTON.B : BUTTON.A, 'A')).not.toBe('A');
  });
});

describe('moving in menus with a controller', () => {
  // Three buttons in a column, and one on the right of the middle one.
  const boxes: Box[] = [
    { x: 0, y: 0, width: 100, height: 40 },
    { x: 0, y: 60, width: 100, height: 40 },
    { x: 0, y: 120, width: 100, height: 40 },
    { x: 150, y: 60, width: 100, height: 40 },
  ];

  it('goes to the nearest button in the direction pushed', () => {
    expect(nextInDirection(boxes, 0, 'down')).toBe(1);
    expect(nextInDirection(boxes, 1, 'down')).toBe(2);
    expect(nextInDirection(boxes, 1, 'up')).toBe(0);
    expect(nextInDirection(boxes, 1, 'right')).toBe(3);
    expect(nextInDirection(boxes, 3, 'left')).toBe(1);
  });

  it('stays put when there is nothing that way', () => {
    expect(nextInDirection(boxes, 0, 'up')).toBeNull();
    expect(nextInDirection(boxes, 1, 'left')).toBeNull();
  });
});

describe('resting axes', () => {
  it('keep sticks centred on 0 and a trigger resting at -1 or 1 as its own rest', () => {
    expect(restingPoints([0.05, -0.1, 0, -1, 1])).toEqual([0, 0, 0, -1, 1]);
  });
});
