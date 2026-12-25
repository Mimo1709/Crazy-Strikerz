import * as THREE from 'three';
import { GOAL, type FieldSize } from '@crazy-strikerz/shared';
import type { Theme } from './themes.ts';

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d')! };
};

const textureOf = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

const shade = (hex: string, amount: number): string => {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return `#${c.getHexString()}`;
};

/** A small tile repeated all over the ground, seen from close: blades of grass, grains of sand, snow, concrete. */
const detailTexture = (style: Theme['pitch']['style']): THREE.CanvasTexture => {
  const size = 512;
  const { canvas, ctx } = canvasOf(size, size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  const wrap = (x: number, y: number, draw: (x: number, y: number) => void) => {
    for (const dx of [0, -size, size]) for (const dy of [0, -size, size]) draw(x + dx, y + dy);
  };
  const random = Math.random;
  if (style === 'grass' || style === 'frost') {
    for (let i = 0; i < 5200; i++) {
      const light = random() > 0.5;
      ctx.strokeStyle = light
        ? `rgba(255,255,220,${0.1 + random() * 0.2})`
        : `rgba(0,20,0,${0.1 + random() * 0.22})`;
      ctx.lineWidth = 1.5 + random() * 2;
      const a = -Math.PI / 2 + (random() - 0.5) * 1.6;
      const l = 8 + random() * 16;
      const x = random() * size;
      const y = random() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(a) * l * 0.5,
        y + Math.sin(a) * l * 0.5,
        x + Math.cos(a) * l + (random() - 0.5) * 6,
        y + Math.sin(a) * l,
      );
      ctx.stroke();
    }
    if (style === 'frost')
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.2 + random() * 0.4})`;
        ctx.beginPath();
        ctx.arc(random() * size, random() * size, 1 + random() * 3, 0, 7);
        ctx.fill();
      }
  } else if (style === 'sand') {
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle =
        random() > 0.5 ? `rgba(255,250,230,${random() * 0.25})` : `rgba(90,50,0,${random() * 0.2})`;
      ctx.fillRect(random() * size, random() * size, 1 + random() * 2, 1 + random() * 2);
    }
    // Little hollows, lit on one side.
    for (let i = 0; i < 34; i++) {
      const r = 14 + random() * 26;
      wrap(random() * size, random() * size, (x, y) => {
        const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
        g.addColorStop(0, 'rgba(110,65,10,0.16)');
        g.addColorStop(0.5, 'rgba(128,128,128,0)');
        g.addColorStop(1, 'rgba(255,250,225,0.2)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.7, 0.4, 0, 7);
        ctx.fill();
      });
    }
  } else {
    for (let i = 0; i < 12000; i++) {
      ctx.fillStyle =
        random() > 0.5 ? `rgba(255,255,255,${random() * 0.12})` : `rgba(0,0,0,${random() * 0.16})`;
      ctx.fillRect(random() * size, random() * size, 1 + random() * 3, 1 + random() * 3);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
};

/** Multiplies a ground material by the detail tile, wherever it is in the world (it fades far away). */
const withDetail = (
  material: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
  detail: THREE.Texture,
  metres: number,
): void => {
  material.userData.detail = detail;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: detail };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nuniform sampler2D detailMap;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float near = texture2D(detailMap, vGround / ${metres.toFixed(1)}).r;
         float wide = texture2D(detailMap, vGround / ${(metres * 7.3).toFixed(1)}).r;
         diffuseColor.rgb *= 0.5 + near * 0.72 + (wide - 0.5) * 0.35 + 0.14;`,
      );
  };
  material.customProgramCacheKey = () => `detail${metres}`;
};

/** The pitch: mown stripes (or raked sand, a painted court…) with its markings, drawn at 40 pixels per metre. */
const pitchTexture = (field: FieldSize, theme: Theme): THREE.CanvasTexture => {
  const scale = 40;
  const { canvas, ctx } = canvasOf(field.length * scale, field.width * scale);
  const { width, height } = canvas;
  const { light, dark, line, style } = theme.pitch;
  const m = (metres: number) => metres * scale;
  const boxDepth = m(4);
  const boxWidth = m(GOAL.width + 5);
  const boxTop = (height - boxWidth) / 2;
  const inset = m(0.6);

  if (style === 'court') {
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
    // A street court: painted areas and big diagonal bands.
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#38e1ff';
    for (let i = -4; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(m(i * 9), 0);
      ctx.lineTo(m(i * 9 + 4), 0);
      ctx.lineTo(m(i * 9 + 4) - height * 0.5, height);
      ctx.lineTo(m(i * 9) - height * 0.5, height);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#e0468f';
    ctx.fillRect(inset, boxTop, boxDepth, boxWidth);
    ctx.fillRect(width - inset - boxDepth, boxTop, boxDepth, boxWidth);
    ctx.fillStyle = '#5b3fb0';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, m(3.5), 0, 7);
    ctx.fill();
  } else {
    const stripes = style === 'sand' ? 7 : 14;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? light : dark;
      ctx.fillRect((width / stripes) * i, 0, width / stripes + 1, height);
    }
    if (style !== 'sand') {
      // Mown the other way too: a soft check.
      ctx.fillStyle = 'rgba(255,255,210,0.055)';
      const across = 8;
      for (let i = 0; i < across; i += 2) ctx.fillRect(0, (height / across) * i, width, height / across);
    }
  }
  // Patches of wear in front of the goals and in the middle, and big soft variations everywhere.
  const blot = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const tone = new THREE.Color(shade(dark, -0.12));
  const wear = `rgba(${Math.round(tone.r * 255)},${Math.round(tone.g * 255)},${Math.round(tone.b * 255)},0.1)`;
  for (let i = 0; i < 46; i++)
    blot(Math.random() * width, Math.random() * height, m(2 + Math.random() * 5), wear);
  if (style === 'grass')
    for (const x of [m(2.2), width - m(2.2)]) blot(x, height / 2, m(3.4), 'rgba(176,142,78,0.45)');
  if (style === 'frost')
    // Snow blown against the boards.
    for (let i = 0; i < 260; i++) {
      const edge = Math.random();
      const along = Math.random();
      const x = edge < 0.5 ? along * width : edge < 0.75 ? 0 : width;
      const y = edge < 0.25 ? 0 : edge < 0.5 ? height : along * height;
      blot(x, y, m(1.2 + Math.random() * 2.2), 'rgba(245,250,255,0.55)');
    }

  ctx.strokeStyle = ctx.fillStyle = line;
  ctx.globalAlpha = 0.93;
  ctx.lineWidth = m(0.14);
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  ctx.beginPath();
  ctx.moveTo(width / 2, inset);
  ctx.lineTo(width / 2, height - inset);
  ctx.stroke();
  for (const [x, y, r, from, to] of [
    [width / 2, height / 2, 3.5, 0, 7],
    [inset, inset, 1, 0, Math.PI / 2],
    [width - inset, inset, 1, Math.PI / 2, Math.PI],
    [width - inset, height - inset, 1, Math.PI, Math.PI * 1.5],
    [inset, height - inset, 1, Math.PI * 1.5, Math.PI * 2],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x, y, m(r), from, to);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, m(0.25), 0, 7);
  ctx.fill();
  ctx.strokeRect(inset, boxTop, boxDepth, boxWidth);
  ctx.strokeRect(width - inset - boxDepth, boxTop, boxDepth, boxWidth);
  ctx.globalAlpha = 1;
  return textureOf(canvas);
};

/** The pitch and the ground around it. */
export const buildGround = (field: FieldSize, theme: Theme, reach = 170): THREE.Group => {
  const group = new THREE.Group();
  const { style } = theme.pitch;
  const detail = detailTexture(style);
  const wet = style === 'court';
  const map = pitchTexture(field, theme);
  // The roof shines after the rain; grass, sand and snow do not need the costly light.
  const pitchMaterial = wet
    ? new THREE.MeshStandardMaterial({ map, roughness: 0.34 })
    : new THREE.MeshLambertMaterial({ map });
  withDetail(pitchMaterial, detail, style === 'sand' ? 3.2 : 2.4);
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(field.length, field.width), pitchMaterial);
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;

  const aroundMaterial = new THREE.MeshLambertMaterial({ color: theme.surround });
  withDetail(aroundMaterial, detail, 3.4);
  const around = new THREE.Mesh(
    style === 'court'
      ? new THREE.PlaneGeometry(field.length + 34, field.width + 34)
      : new THREE.CircleGeometry(reach, 48),
    aroundMaterial,
  );
  around.rotation.x = -Math.PI / 2;
  around.position.y = -0.03;
  around.receiveShadow = true;
  group.add(around, pitch);
  return group;
};
