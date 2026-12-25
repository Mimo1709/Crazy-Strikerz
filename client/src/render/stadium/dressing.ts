import * as THREE from 'three';
import { halfLength, halfWidth, type FieldSize } from '@crazy-strikerz/shared';
import { mergeByMaterial } from './arena.ts';
import { STAND_BACK, STAND_DEPTH } from './crowd.ts';
import { place, scatter } from './scatter.ts';
import type { Theme } from './themes.ts';

/** A flag with two colours and a football, waved by the wind in the graphics card. */
const clothMaterial = (time: THREE.IUniform<number>): THREE.MeshLambertMaterial => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 80);
  ctx.fillStyle = '#b9b9b9';
  ctx.fillRect(0, 28, 128, 24);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 40, 20, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#4a4a4a';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(
      64 + (i ? Math.cos(i * 1.257) * 13 : 0),
      40 + (i ? Math.sin(i * 1.257) * 13 : 0),
      i ? 3.6 : 5.5,
      0,
      7,
    );
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       float seed = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z;
       float loose = uv.x;
       transformed.z += sin(uv.x * 6.0 - wind * 6.5 + seed) * 0.16 * loose;
       transformed.y += sin(uv.x * 4.0 - wind * 5.0 + seed) * 0.07 * loose;`,
      );
  };
  material.customProgramCacheKey = () => 'cloth';
  return material;
};

export interface Dressing {
  group: THREE.Group;
  update: (time: number, hype: number) => void;
}

/**
 * What makes a stadium look lived in: flags at the corners, big ones waved in the stands (faster when a goal is
 * close), a roof over the supporters with its lights, the benches of the substitutes.
 */
export const buildDressing = (field: FieldSize, theme: Theme, roofed: boolean): Dressing => {
  const group = new THREE.Group();
  const L = halfLength(field);
  const W = halfWidth(field);
  const time = { value: 0 };
  const cloth = clothMaterial(time);
  const metal = new THREE.MeshLambertMaterial({ color: '#f4f7ff' });
  const color = new THREE.Color();
  const statics = new THREE.Group();

  // Corners.
  const corner = new THREE.PlaneGeometry(0.62, 0.42, 6, 1).translate(0.31, 0, 0);
  const small = new THREE.InstancedMesh(corner, cloth, 4);
  const pole = new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6);
  [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ].forEach(([sx, sz], i) => {
    const x = sx! * (L - 0.6);
    const z = sz! * (W - 0.6);
    small.setMatrixAt(i, place(x, 1.27, z, 0.5));
    small.setColorAt(i, color.set(theme.boardTop));
    const mast = new THREE.Mesh(pole, metal);
    mast.position.set(x, 0.75, z);
    statics.add(mast);
  });
  small.frustumCulled = false;
  group.add(small);

  // Waved in the stands: each one swings around the hands that hold it.
  const count = Math.round(field.length / 7) * 2;
  const big = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2.3, 1.45, 10, 2).translate(1.15, 1.9, 0),
    cloth,
    count,
  );
  const sticks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.04, 0.05, 2.7, 5).translate(0, 1.3, 0),
    metal,
    count,
  );
  const palette = [...theme.seats, theme.boardTop, '#ffffff'];
  const flags = Array.from({ length: count }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const row = (i * 7) % 4;
    big.setColorAt(i, color.set(palette[i % palette.length]!));
    return {
      x: -L + ((i + 0.5) / count) * field.length + (Math.random() - 0.5) * 3,
      y: 1.4 + row * 0.62,
      z: side * (W + 2.3 + row * 1.15),
      phase: Math.random() * 6,
      side,
    };
  });
  big.frustumCulled = sticks.frustumCulled = false;
  group.add(big, sticks);

  if (roofed) {
    const roof = new THREE.MeshLambertMaterial({ color: theme.roof, side: THREE.DoubleSide });
    const lamp = new THREE.MeshLambertMaterial({
      color: '#fff6da',
      emissive: '#fff0c4',
      emissiveIntensity: 1.3,
    });
    const length = field.length + 6;
    const beams = Math.round(length / 9);
    for (const side of [-1, 1]) {
      const back = side * (W + STAND_DEPTH + 0.4);
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(length, 0.16, STAND_DEPTH + 1.2), roof);
      sheet.position.set(0, STAND_BACK + 3.5, back - side * (STAND_DEPTH / 2));
      sheet.rotation.x = side * -0.13;
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(length, 0.42, 0.16),
        new THREE.MeshLambertMaterial({ color: theme.boardTop }),
      );
      edge.position.set(0, STAND_BACK + 3.95, back - side * (STAND_DEPTH + 0.55));
      statics.add(sheet, edge);
      for (let i = 0; i <= beams; i++) {
        const x = -length / 2 + 0.4 + ((length - 0.8) / beams) * i;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, STAND_BACK + 3.2, 0.24), metal);
        post.position.set(x, (STAND_BACK + 3.2) / 2, back);
        statics.add(post);
        if (i === beams) continue;
        const light = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.3), lamp);
        light.position.set(
          x + (length - 0.8) / beams / 2,
          STAND_BACK + 3.52,
          back - side * (STAND_DEPTH - 0.4),
        );
        statics.add(light);
      }
    }
  }
  group.add(mergeByMaterial(statics));
  group.add(scatter('Bench', [place(L + 3, 0, W * 0.62, Math.PI, 1), place(-L - 3, 0, W * 0.62, 0, 1)]));

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const tilt = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  let beat = 0;
  let last = 0;
  return {
    group,
    update: (now, hype) => {
      time.value = now;
      beat += Math.max(0, now - last) * (1.5 + hype * 3.4);
      last = now;
      flags.forEach((f, i) => {
        const swing = Math.sin(beat + f.phase);
        position.set(f.x, f.y + hype * 0.25 * Math.abs(swing), f.z);
        tilt.set(f.side * -0.18, Math.cos(beat + f.phase) * 0.45, swing * (0.38 + hype * 0.3));
        matrix.compose(position, turn.setFromEuler(tilt), one);
        big.setMatrixAt(i, matrix);
        sticks.setMatrixAt(i, matrix);
      });
      big.instanceMatrix.needsUpdate = true;
      sticks.instanceMatrix.needsUpdate = true;
    },
  };
};
