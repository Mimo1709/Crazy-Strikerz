import { add, clamp, dot, length, scale, sub, vec3, type Vec3 } from '../math/vec3.ts';

export interface Segment {
  a: Vec3;
  b: Vec3;
}

export const closestPointOnSegment = (p: Vec3, { a, b }: Segment): Vec3 => {
  const ab = sub(b, a);
  const lengthSquared = dot(ab, ab);
  if (lengthSquared === 0) return { ...a };
  const t = clamp(dot(sub(p, a), ab) / lengthSquared, 0, 1);
  return add(a, scale(ab, t));
};

export interface Sphere {
  position: Vec3;
  velocity: Vec3;
}

/**
 * Pushes a moving sphere out of a thick segment (capsule) and bounces it.
 * `surfaceVelocity` is the velocity of the capsule itself (a running player).
 * Returns the impact speed, or 0 when there was no contact.
 */
export const collideSphereWithCapsule = (
  sphere: Sphere,
  sphereRadius: number,
  capsule: Segment,
  capsuleRadius: number,
  restitution: number,
  surfaceVelocity: Vec3 = vec3(),
): number => {
  const closest = closestPointOnSegment(sphere.position, capsule);
  const offset = sub(sphere.position, closest);
  const dist = length(offset);
  const minDist = sphereRadius + capsuleRadius;
  if (dist >= minDist) return 0;

  // A sphere exactly on the axis has no direction to escape: push it upward.
  const normal = dist === 0 ? vec3(0, 1, 0) : scale(offset, 1 / dist);
  sphere.position = add(closest, scale(normal, minDist));

  const relative = sub(sphere.velocity, surfaceVelocity);
  const approach = dot(relative, normal);
  if (approach >= 0) return 0;
  sphere.velocity = sub(sphere.velocity, scale(normal, (1 + restitution) * approach));
  return -approach;
};
