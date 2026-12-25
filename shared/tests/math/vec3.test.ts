import { describe, expect, it } from 'vitest';
import {
  directionFromAngles,
  dot,
  forwardFromYaw,
  length,
  normalize,
  rightFromYaw,
  vec3,
} from '../../src/math/vec3.ts';

describe('vec3', () => {
  it('faces +x at yaw 0 and has +z on its right', () => {
    expect(forwardFromYaw(0)).toEqual({ x: 1, y: 0, z: 0 });
    const right = rightFromYaw(0);
    expect(right.x).toBeCloseTo(0);
    expect(right.z).toBeCloseTo(1);
  });

  it('keeps forward and right perpendicular for any yaw', () => {
    for (const yaw of [0, 0.7, 2, -1.3, Math.PI]) {
      expect(dot(forwardFromYaw(yaw), rightFromYaw(yaw))).toBeCloseTo(0);
    }
  });

  it('builds unit directions that point up when the pitch is positive', () => {
    const dir = directionFromAngles(1.2, 0.5);
    expect(length(dir)).toBeCloseTo(1);
    expect(dir.y).toBeGreaterThan(0);
  });

  it('normalizes the zero vector to zero instead of NaN', () => {
    expect(normalize(vec3())).toEqual(vec3());
  });
});
