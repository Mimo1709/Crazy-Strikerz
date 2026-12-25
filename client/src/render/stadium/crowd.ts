import * as THREE from 'three';
import { halfWidth, type FieldSize } from '@crazy-strikerz/shared';
import { modelPieces } from '../models.ts';
import { mergeByMaterial } from './arena.ts';
import { scatter } from './scatter.ts';
import type { Theme } from './themes.ts';

const ROWS = 5;
const RISE = 0.62;
const DEPTH = 1.15;
/** From the boards to the first row. */
const GAP = 1.7;
const SPACING = 1.02;

export const STAND_DEPTH = GAP + ROWS * DEPTH;
/** The top of the wall behind the last row. */
export const STAND_BACK = ROWS * RISE + 1.5;

const SHIRTS = ['#ff5d73', '#ffd23f', '#3bceac', '#5e7bff', '#ff9f1c', '#c77dff', '#ffffff', '#38bdf8'];
const SKINS = ['#f3bd90', '#c98a5b', '#8d5a3a', '#f7cfa8', '#6b4229', '#e0a273'];
const HAIRS = ['#3a2418', '#1f1b24', '#d9a441', '#a8452a', '#6b4a2f', '#e8e2d5'];

/** A supporter in one piece; `part` says what each vertex is: shirt, skin, hair or face. */
const supporter = (): THREE.BufferGeometry => {
  const position: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  ['FanShirt', 'FanSkin', 'FanHair', 'FanFace'].forEach((name, kind) => {
    for (const { geometry } of modelPieces(name)) {
      const start = part.length;
      position.push(...geometry.getAttribute('position').array);
      normal.push(...geometry.getAttribute('normal').array);
      for (let i = 0; i < geometry.getAttribute('position').count; i++) part.push(kind);
      const order = geometry.index;
      for (let i = 0; i < (order?.count ?? 0); i++) index.push(start + order!.getX(i));
    }
  });
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  body.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  body.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  body.setIndex(index);
  return body;
};

/**
 * The stands on both sides and their supporters. They move in the graphics card (nothing to compute per frame):
 * a little when it is quiet, jumping when a goal is close, and a Mexican wave now and then.
 */
export class Crowd {
  readonly group = new THREE.Group();
  private readonly uniforms = { crowdTime: { value: 0 }, crowdHype: { value: 0 } };

  constructor(field: FieldSize, theme: Theme, density: number) {
    this.buildSteps(field, theme);
    const spots: { matrix: THREE.Matrix4; seat: number }[] = [];
    const empty: THREE.Matrix4[] = [];
    const quaternion = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const perRow = Math.floor((field.length + 3) / SPACING);
    for (const side of [-1, 1])
      for (let row = 0; row < ROWS; row++)
        for (let i = 0; i < perRow; i++) {
          const x = (i - (perRow - 1) / 2) * SPACING;
          // Two aisles.
          if (Math.abs(Math.abs(x) - field.length / 6) < 0.9) continue;
          const z = side * (halfWidth(field) + GAP + (row + 0.45) * DEPTH);
          const y = (row + 1) * RISE;
          // The model faces +x: turned toward the pitch.
          quaternion.setFromAxisAngle(up, (side * Math.PI) / 2 + (Math.random() - 0.5) * 0.3);
          const occupied = Math.random() < density;
          const s = occupied ? 0.92 + Math.random() * 0.22 : 1;
          const matrix = new THREE.Matrix4().compose(
            new THREE.Vector3(x, y + (occupied ? 0.1 : 0), z),
            quaternion,
            new THREE.Vector3(s, s, s),
          );
          if (occupied) spots.push({ matrix, seat: x });
          else empty.push(matrix);
        }
    const seats = scatter('Seat', empty, false);
    const color = new THREE.Color();
    for (const mesh of seats.children as THREE.InstancedMesh[])
      empty.forEach((m, i) => {
        const x = m.elements[12]!;
        mesh.setColorAt(i, color.set(theme.seats[Math.floor((x + 500) / 9) % 2]!));
      });
    this.group.add(seats);

    this.buildPeople(spots, theme);
  }

  /** One draw per block of the stands: the blocks behind the camera are not drawn at all. */
  private buildPeople(spots: { matrix: THREE.Matrix4; seat: number }[], theme: Theme): void {
    const body = supporter();
    const material = new THREE.MeshLambertMaterial();
    this.animate(material);
    const blocks = new Map<string, typeof spots>();
    for (const spot of spots) {
      const key = `${Math.floor((spot.seat + 500) / 16)}|${Math.sign(spot.matrix.elements[14]!)}`;
      const block = blocks.get(key);
      if (block) block.push(spot);
      else blocks.set(key, [spot]);
    }
    const color = new THREE.Color();
    const random = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
    for (const block of blocks.values()) {
      const geometry = body.clone();
      const colors = {
        shirt: new Float32Array(block.length * 3),
        skin: new Float32Array(block.length * 3),
        hair: new Float32Array(block.length * 3),
      };
      const phase = new Float32Array(block.length);
      const seat = new Float32Array(block.length);
      const mesh = new THREE.InstancedMesh(geometry, material, block.length);
      block.forEach((spot, i) => {
        color.set(Math.random() < 0.45 ? random(theme.seats) : random(SHIRTS)).toArray(colors.shirt, i * 3);
        color.set(random(SKINS)).toArray(colors.skin, i * 3);
        color.set(random(HAIRS)).toArray(colors.hair, i * 3);
        phase[i] = Math.random() * 6.28;
        seat[i] = spot.seat;
        mesh.setMatrixAt(i, spot.matrix);
      });
      geometry.setAttribute('shirtColor', new THREE.InstancedBufferAttribute(colors.shirt, 3));
      geometry.setAttribute('skinColor', new THREE.InstancedBufferAttribute(colors.skin, 3));
      geometry.setAttribute('hairColor', new THREE.InstancedBufferAttribute(colors.hair, 3));
      geometry.setAttribute('crowdPhase', new THREE.InstancedBufferAttribute(phase, 1));
      geometry.setAttribute('crowdSeat', new THREE.InstancedBufferAttribute(seat, 1));
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  /** `hype` 0..1: how excited the supporters are. */
  update(time: number, hype: number): void {
    this.uniforms.crowdTime.value = time;
    this.uniforms.crowdHype.value = hype;
  }

  private animate(material: THREE.MeshLambertMaterial): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float crowdPhase; attribute float crowdSeat; attribute float part;
           attribute vec3 shirtColor; attribute vec3 skinColor; attribute vec3 hairColor;
           varying vec3 vPaint;
           uniform float crowdTime; uniform float crowdHype;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vPaint = part < 0.5 ? shirtColor : part < 1.5 ? skinColor : part < 2.5 ? hairColor : vec3(0.01);
           float beat = crowdTime * mix(2.6, 10.0, crowdHype) + crowdPhase;
           float hop = max(0.0, sin(beat)) * mix(0.035, 0.42, crowdHype);
           // The wave runs along the stand.
           float wave = exp(-pow(mod(crowdTime * 11.0 - crowdSeat, 150.0) - 40.0, 2.0) * 0.06) * (1.0 - crowdHype);
           // Arms (the outer, higher part of the body) go up with the wave and the jumps.
           float arm = smoothstep(0.24, 0.36, abs(position.z));
           transformed.y += hop + wave * 0.38 + arm * (wave * 0.35 + crowdHype * 0.22 * abs(sin(beat * 0.5)) - 0.2 * (1.0 - max(wave, crowdHype)));
           transformed.z += sin(crowdTime * 1.7 + crowdPhase) * 0.05 * position.y;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vPaint;');
    };
    material.customProgramCacheKey = () => 'crowd';
  }

  private buildSteps(field: FieldSize, theme: Theme): void {
    const concrete = new THREE.MeshLambertMaterial({ color: theme.stand });
    const edge = new THREE.MeshLambertMaterial({ color: theme.boardTop });
    const steps = new THREE.Group();
    const length = field.length + 4;
    for (const side of [-1, 1]) {
      for (let row = 0; row < ROWS; row++) {
        const h = (row + 1) * RISE;
        const z = side * (halfWidth(field) + GAP + (row + 0.5) * DEPTH);
        const step = new THREE.Mesh(new THREE.BoxGeometry(length, h, DEPTH), concrete);
        step.position.set(0, h / 2, z);
        step.receiveShadow = true;
        step.castShadow = row === ROWS - 1;
        const nose = new THREE.Mesh(new THREE.BoxGeometry(length, 0.07, 0.1), edge);
        nose.position.set(0, h, z - side * DEPTH * 0.5);
        steps.add(step, nose);
      }
      // The back wall of the stand and its rail.
      const wall = new THREE.Mesh(new THREE.BoxGeometry(length, STAND_BACK, 0.25), concrete);
      wall.position.set(0, STAND_BACK / 2, side * (halfWidth(field) + STAND_DEPTH + 0.12));
      wall.castShadow = true;
      const top = new THREE.Mesh(new THREE.BoxGeometry(length + 0.1, 0.14, 0.4), edge);
      top.position.set(0, STAND_BACK, wall.position.z);
      steps.add(wall, top);
    }
    this.group.add(mergeByMaterial(steps));
  }
}
