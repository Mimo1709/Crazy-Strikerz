import { describe, expect, it } from 'vitest';
import { PLAYER, STAMINA } from '../../src/constants.ts';
import { applyMovement } from '../../src/player/movement.ts';
import { updateStamina } from '../../src/player/stamina.ts';
import { applyJump } from '../../src/player/jump.ts';
import { forSeconds, input, makePlayer } from '../helpers.ts';

const horizontalSpeed = (p: ReturnType<typeof makePlayer>) => Math.hypot(p.velocity.x, p.velocity.z);

describe('movement', () => {
  it('runs forward in the direction the player looks', () => {
    const player = makePlayer();
    forSeconds(1, (dt) => applyMovement(player, input({ moveZ: 1, aimYaw: Math.PI / 2 }), dt));
    expect(player.velocity.z).toBeCloseTo(PLAYER.walkSpeed);
    expect(player.velocity.x).toBeCloseTo(0);
    expect(player.yaw).toBe(Math.PI / 2);
  });

  it('strafes right toward +z when looking toward +x', () => {
    const player = makePlayer();
    forSeconds(1, (dt) => applyMovement(player, input({ moveX: 1 }), dt));
    expect(player.velocity.z).toBeCloseTo(PLAYER.walkSpeed);
  });

  it('is not faster when moving diagonally', () => {
    const player = makePlayer();
    forSeconds(1, (dt) => applyMovement(player, input({ moveX: 1, moveZ: 1 }), dt));
    expect(horizontalSpeed(player)).toBeCloseTo(PLAYER.walkSpeed);
  });

  it('accelerates progressively instead of teleporting to full speed', () => {
    const player = makePlayer();
    applyMovement(player, input({ moveZ: 1 }), 1 / 60);
    expect(horizontalSpeed(player)).toBeLessThan(PLAYER.walkSpeed);
  });

  it('sprints faster than it walks', () => {
    const player = makePlayer();
    forSeconds(1, (dt) => applyMovement(player, input({ moveZ: 1, sprint: true }), dt));
    expect(horizontalSpeed(player)).toBeCloseTo(PLAYER.sprintSpeed);
  });

  it('does not use stamina when holding sprint without moving', () => {
    const player = makePlayer();
    forSeconds(1, (dt) => applyMovement(player, input({ sprint: true }), dt));
    expect(player.stamina).toBe(STAMINA.max);
  });
});

describe('stamina', () => {
  it('drains while sprinting and refills while resting', () => {
    const player = makePlayer();
    forSeconds(1, (dt) => updateStamina(player, true, dt));
    expect(player.stamina).toBeCloseTo(STAMINA.max - STAMINA.drainPerSecond);
    forSeconds(1, (dt) => updateStamina(player, false, dt));
    expect(player.stamina).toBeCloseTo(STAMINA.max - STAMINA.drainPerSecond + STAMINA.regenPerSecond);
  });

  it('locks the sprint once empty until it recovers enough', () => {
    const player = makePlayer();
    forSeconds(STAMINA.max / STAMINA.drainPerSecond + 0.01, (dt) => updateStamina(player, true, dt));
    expect(player.stamina).toBe(0);
    expect(player.exhausted).toBe(true);

    updateStamina(player, true, 1 / 60);
    expect(player.sprinting).toBe(false);

    forSeconds(STAMINA.recoverThreshold / STAMINA.regenPerSecond + 0.1, (dt) =>
      updateStamina(player, false, dt),
    );
    expect(player.exhausted).toBe(false);
    updateStamina(player, true, 1 / 60);
    expect(player.sprinting).toBe(true);
  });
});

describe('jump', () => {
  it('jumps from the ground', () => {
    const player = makePlayer();
    applyJump(player, true);
    expect(player.velocity.y).toBe(PLAYER.jumpSpeed);
  });

  it('cannot jump again in the air or by holding the button', () => {
    const player = makePlayer();
    applyJump(player, true);
    player.velocity.y = 0;
    player.onGround = true;
    applyJump(player, true);
    expect(player.velocity.y).toBe(0);

    const flying = makePlayer({ onGround: false });
    applyJump(flying, true);
    expect(flying.velocity.y).toBe(0);
  });
});
