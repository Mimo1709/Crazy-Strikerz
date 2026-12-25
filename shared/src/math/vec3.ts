export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export const clone = (v: Vec3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

export const scale = (v: Vec3, s: number): Vec3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });

export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

export const length = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);

/** Length on the ground plane, ignoring height. */
export const lengthXZ = (v: Vec3): number => Math.hypot(v.x, v.z);

export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b));

export const normalize = (v: Vec3): Vec3 => {
  const len = length(v);
  return len === 0 ? vec3() : scale(v, 1 / len);
};

export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

export const copyInto = (target: Vec3, source: Vec3): void => {
  target.x = source.x;
  target.y = source.y;
  target.z = source.z;
};

/** Horizontal unit vector a player faces for a given yaw (yaw 0 = +x, growing toward +z). */
export const forwardFromYaw = (yaw: number): Vec3 => vec3(Math.cos(yaw), 0, Math.sin(yaw));

/** Horizontal unit vector to the right of a given yaw. */
export const rightFromYaw = (yaw: number): Vec3 => vec3(-Math.sin(yaw), 0, Math.cos(yaw));

/** 3D unit vector for a yaw and a pitch (pitch > 0 = looking up). */
export const directionFromAngles = (yaw: number, pitch: number): Vec3 =>
  vec3(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
