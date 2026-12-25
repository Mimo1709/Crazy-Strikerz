import * as THREE from 'three';
import type { GameEvent, GameState, PlayerId, StadiumId, Vec3 } from '@crazy-strikerz/shared';
import { Particles, type ParticleOptions } from './particles.ts';

/** What flies up from under the feet: blades of grass, sand, splashes on the wet roof, powder snow. */
const GROUND: Record<StadiumId, { bits: string; cloud: string; texture: ParticleOptions['texture'] }> = {
  classic: { bits: '#4f9d2f', cloud: '#a9c97c', texture: 'shard' },
  beach: { bits: '#e9c27a', cloud: '#f5dca6', texture: 'smoke' },
  rooftop: { bits: '#a9c8ff', cloud: '#8fb2ff', texture: 'glow' },
  snow: { bits: '#ffffff', cloud: '#eef6ff', texture: 'glow' },
};

/** From this speed (m/s), the ball leaves a trail. */
const TRAIL_SPEED = 13;
const TRAIL_POINTS = 18;

/**
 * The life of an ordinary match: bits of ground under the boots, puffs on the landings and the slides, and a ribbon
 * behind the shots.
 */
export class PitchFx {
  readonly group = new THREE.Group();
  private readonly particles = new Particles();
  private readonly steps = new Map<PlayerId, { run: number; ground: boolean }>();
  private readonly trail: THREE.Mesh;
  private readonly points: { at: THREE.Vector3; strength: number }[] = [];
  private readonly side = new THREE.Vector3();
  private readonly toCamera = new THREE.Vector3();

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 6), 3));
    geometry.setAttribute('fade', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 2), 1));
    const index: number[] = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++)
      index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setIndex(index);
    this.trail = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader:
          'attribute float fade; varying float vFade; void main() { vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'varying float vFade; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, vFade * 0.55); }',
      }),
    );
    this.trail.frustumCulled = false;
    this.group.add(this.particles.group, this.trail);
  }

  clear(): void {
    this.steps.clear();
    this.points.length = 0;
    this.trail.visible = false;
  }

  onEvent(event: GameEvent, state: GameState, drawnAt: ReadonlyMap<PlayerId, Vec3>, ball: Vec3): void {
    if (event.type === 'kick' && ball.y < 1.2)
      this.puff(state.stadium, ball, 5 + Math.round(event.power * 12), 1.6 + event.power * 3);
    else if (event.type === 'stun') {
      const at = drawnAt.get(event.playerId);
      if (at) this.puff(state.stadium, at, 12, 2.6);
    } else if (event.type === 'bounce' && event.speed > 9)
      this.particles.burst(ball, 7, 3, {
        texture: 'spark',
        color: '#ffffff',
        size: 0.26,
        endSize: 0.04,
        life: 0.3,
      });
    else if (event.type === 'post')
      this.particles.burst(ball, 20, 6, {
        texture: 'spark',
        color: '#fff3b0',
        endColor: '#ffb300',
        size: 0.36,
        endSize: 0.04,
        life: 0.45,
        gravity: 6,
      });
  }

  /** Ground thrown up around a point. */
  private puff(stadium: StadiumId, at: Vec3, count: number, speed: number): void {
    const { bits, cloud, texture } = GROUND[stadium];
    this.particles.burst({ x: at.x, y: 0.12, z: at.z }, count, speed, {
      texture,
      color: bits,
      size: 0.16,
      endSize: 0.06,
      life: 0.5,
      gravity: 9,
      drag: 1.5,
      solid: true,
    });
    this.particles.burst({ x: at.x, y: 0.15, z: at.z }, Math.ceil(count / 4), speed * 0.35, {
      texture: 'smoke',
      color: cloud,
      size: 0.4,
      endSize: 1,
      life: 0.55,
      drag: 2,
      opacity: 0.5,
      solid: true,
    });
  }

  update(
    state: GameState,
    drawnAt: ReadonlyMap<PlayerId, Vec3>,
    ball: Vec3,
    camera: THREE.Camera,
    dt: number,
  ): void {
    const { bits, cloud, texture } = GROUND[state.stadium];
    for (const player of state.players) {
      const at = drawnAt.get(player.id) ?? player.position;
      const step = this.steps.get(player.id) ?? { run: 0, ground: true };
      this.steps.set(player.id, step);
      const speed = Math.hypot(player.velocity.x, player.velocity.z);
      if (player.onGround && !step.ground) this.puff(state.stadium, at, 7, 1.8);
      step.ground = player.onGround;
      if (!player.onGround || speed < 5.5) continue;
      step.run += dt * speed;
      const sliding = player.tackleTime > 0;
      if (step.run < (sliding ? 0.45 : 1.35)) continue;
      step.run = 0;
      const back = { x: -player.velocity.x / speed, z: -player.velocity.z / speed };
      for (let i = 0; i < (sliding ? 4 : 2); i++)
        this.particles.emit(
          { x: at.x + (Math.random() - 0.5) * 0.4, y: 0.08, z: at.z + (Math.random() - 0.5) * 0.4 },
          {
            texture,
            color: bits,
            size: 0.13,
            endSize: 0.05,
            life: 0.4,
            gravity: 9,
            solid: true,
            velocity: {
              x: back.x * 2 + Math.random() - 0.5,
              y: 1.4 + Math.random() * 1.4,
              z: back.z * 2 + Math.random() - 0.5,
            },
          },
        );
      if (player.sprinting || sliding)
        this.particles.emit(
          { x: at.x, y: 0.12, z: at.z },
          {
            texture: 'smoke',
            color: cloud,
            size: 0.35,
            endSize: sliding ? 1.2 : 0.85,
            life: 0.5,
            opacity: 0.45,
            solid: true,
            velocity: { x: back.x, y: 0.4, z: back.z },
          },
        );
    }
    this.particles.update(dt);
    this.updateTrail(state, ball, camera, dt);
  }

  private updateTrail(state: GameState, ball: Vec3, camera: THREE.Camera, dt: number): void {
    const { velocity } = state.ball;
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    const strength = Math.max(0, Math.min(1, (speed - TRAIL_SPEED) / 12));
    const last = this.points[0];
    // Put back in the middle for a kick-off: no ribbon across the pitch.
    if (last && last.at.distanceTo(this.toCamera.set(ball.x, ball.y, ball.z)) > 4) this.points.length = 0;
    for (const point of this.points) point.strength = Math.max(0, point.strength - dt * 3.6);
    this.points.unshift({ at: new THREE.Vector3(ball.x, ball.y, ball.z), strength });
    this.points.length = Math.min(this.points.length, TRAIL_POINTS);
    this.trail.visible = this.points.some((p) => p.strength > 0.02);
    if (!this.trail.visible) return;

    const position = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const fade = this.trail.geometry.getAttribute('fade') as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const point = this.points[Math.min(i, this.points.length - 1)]!;
      const next = this.points[Math.min(i + 1, this.points.length - 1)]!;
      const previous = this.points[Math.max(0, Math.min(i, this.points.length - 1) - 1)]!;
      // A ribbon that always faces the camera.
      this.toCamera.subVectors(camera.position, point.at);
      this.side.subVectors(previous.at, next.at).cross(this.toCamera);
      if (this.side.lengthSq() > 1e-8) this.side.normalize();
      this.side.multiplyScalar(0.3 * (1 - i / TRAIL_POINTS));
      position.setXYZ(i * 2, point.at.x + this.side.x, point.at.y + this.side.y, point.at.z + this.side.z);
      position.setXYZ(
        i * 2 + 1,
        point.at.x - this.side.x,
        point.at.y - this.side.y,
        point.at.z - this.side.z,
      );
      const f = point.strength * (1 - i / (TRAIL_POINTS - 1));
      fade.setX(i * 2, f);
      fade.setX(i * 2 + 1, f);
    }
    position.needsUpdate = true;
    fade.needsUpdate = true;
  }
}
