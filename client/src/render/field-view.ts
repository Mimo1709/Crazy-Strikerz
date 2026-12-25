import * as THREE from 'three';
import { halfLength, type FieldSize, type StadiumId } from '@crazy-strikerz/shared';
import type { Quality } from '../core/settings.ts';
import { buildWalls, GoalView } from './stadium/arena.ts';
import { Crowd } from './stadium/crowd.ts';
import { buildDressing, type Dressing } from './stadium/dressing.ts';
import { buildGround } from './stadium/pitch.ts';
import { buildScenery, type Scenery } from './stadium/scenery.ts';
import { Scoreboard } from './stadium/scoreboard.ts';
import { createSky } from './stadium/sky.ts';
import { THEMES, type Theme } from './stadium/themes.ts';
import { Weather } from './stadium/weather.ts';

const DENSITY: Record<Quality, number> = { low: 0.4, medium: 0.75, high: 0.9 };
const WEATHER: Record<Quality, number> = { low: 0.35, medium: 0.8, high: 1 };

/** The arena, built for one stadium and one pitch size: pitch, boards, goals, crowd, scenery, sky and weather. */
export class FieldView {
  readonly group = new THREE.Group();
  readonly theme: Theme;
  private readonly crowd: Crowd;
  private readonly goals: Record<1 | -1, GoalView>;
  private readonly scenery: Scenery;
  private readonly dressing: Dressing;
  private readonly weather: Weather;
  private readonly sky: THREE.Mesh;
  readonly scoreboard: Scoreboard;
  private excitement = 0;
  private hype = 0;

  constructor(
    readonly field: FieldSize,
    readonly stadium: StadiumId = 'classic',
    readonly quality: Quality = 'high',
  ) {
    this.theme = THEMES[stadium];
    this.crowd = new Crowd(field, this.theme, DENSITY[quality]);
    this.goals = {
      1: new GoalView(1, field, this.theme.boardTop),
      [-1]: new GoalView(-1, field, this.theme.boardTop),
    };
    this.scenery = buildScenery(stadium, field, this.theme);
    this.weather = new Weather(this.theme, WEATHER[quality]);
    this.sky = createSky(this.theme);
    // Open to the sea and to the city; covered where it rains leaves or snow.
    this.dressing = buildDressing(field, this.theme, stadium === 'classic' || stadium === 'snow');
    this.scoreboard = new Scoreboard(halfLength(field) + 7.5);
    this.group.add(
      this.sky,
      buildGround(field, this.theme),
      buildWalls(field, this.theme),
      this.goals[1].group,
      this.goals[-1].group,
      this.crowd.group,
      this.scenery.group,
      this.dressing.group,
      this.scoreboard.group,
      this.weather.object,
    );
    // What never moves is placed once.
    this.group.updateMatrixWorld(true);
  }

  /** Frees the graphics memory of this stadium (the models are shared, they stay). */
  dispose(): void {
    this.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line))
        return;
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (object.userData.shared) return;
      object.geometry.dispose();
      for (const material of [object.material].flat() as THREE.MeshStandardMaterial[]) {
        material.map?.dispose();
        material.emissiveMap?.dispose();
        (material.userData.detail as THREE.Texture | undefined)?.dispose();
        material.dispose();
      }
    });
  }

  /** The crowd jumps for a few seconds after a goal. */
  celebrate(seconds: number): void {
    this.excitement = seconds;
  }

  /** The ball goes into this goal: the net bulges. */
  shakeNet(side: 1 | -1, y: number, z: number): void {
    this.goals[side].ripple(y, z);
  }

  /** `tension` 0..1: how close a goal is (the supporters get up). */
  update(time: number, dt: number, camera: THREE.Camera, tension = 0): void {
    this.excitement = Math.max(0, this.excitement - dt);
    const wanted = this.excitement > 0 ? 1 : tension * 0.65;
    this.hype += (wanted - this.hype) * Math.min(1, dt * 3.5);
    this.crowd.update(time, this.hype);
    this.goals[1].update(dt);
    this.goals[-1].update(dt);
    this.scenery.update?.(time);
    this.dressing.update(time, this.hype);
    this.sky.position.copy(camera.position);
    this.weather.update(time, camera, typeof window === 'undefined' ? 720 : window.innerHeight);
  }
}
