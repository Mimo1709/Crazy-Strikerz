import * as THREE from 'three';
import { ITEM_KINDS, type ItemKind } from '@crazy-strikerz/shared';
import { ITEM_MODELS } from './fiesta-fx.ts';
import { model } from './models.ts';

const SIZE = 160;
const icons = new Map<ItemKind, string>();

/** A picture of an item for the HUD and the menus ('' before they are drawn). */
export const itemIcon = (kind: ItemKind): string => icons.get(kind) ?? '';

/** Photographs the 3D items once at start: the icons are always the real models. */
export const drawItemIcons = (renderer: THREE.WebGLRenderer): void => {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a86b8', 2.4));
  const light = new THREE.DirectionalLight('#fff4dd', 2.6);
  light.position.set(3, 4, 2);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
  camera.position.set(2.7, 0.55, 0.95);
  camera.lookAt(0, 0, 0);
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const clear = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  renderer.setClearColor('#000000', 0);
  for (const kind of ITEM_KINDS) {
    const item = model(ITEM_MODELS[kind]);
    if (kind === 'banana') item.position.y = -0.2;
    scene.add(item);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
    scene.remove(item);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const from = ((SIZE - 1 - y) * SIZE + x) * 4;
        const to = (y * SIZE + x) * 4;
        // The target holds linear light: back to what a screen expects.
        for (let c = 0; c < 3; c++) image.data[to + c] = 255 * (pixels[from + c]! / 255) ** (1 / 2.2);
        image.data[to + 3] = pixels[from + 3]!;
      }
    ctx.putImageData(image, 0, 0);
    icons.set(kind, canvas.toDataURL());
  }
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, alpha);
  target.dispose();
};
