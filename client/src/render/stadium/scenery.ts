import * as THREE from 'three';
import { halfLength, halfWidth, type FieldSize, type StadiumId } from '@crazy-strikerz/shared';
import { STAND_DEPTH } from './crowd.ts';
import { place, scatter } from './scatter.ts';
import type { Theme } from './themes.ts';

export interface Scenery {
  group: THREE.Group;
  update?: (time: number) => void;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);

/** Points in a ring around the stands, leaving the pitch, the stands and what `free` refuses clear. */
const ring = (
  field: FieldSize,
  count: number,
  near: number,
  far: number,
  free: (x: number, z: number) => boolean = () => true,
): [number, number][] => {
  const points: [number, number][] = [];
  for (let tries = 0; points.length < count && tries < count * 30; tries++) {
    const angle = Math.random() * Math.PI * 2;
    const out = random(near, far);
    const x = Math.cos(angle) * (halfLength(field) + out);
    const z = Math.sin(angle) * (halfWidth(field) + STAND_DEPTH + out);
    const spacing = Math.min(4.5, 2 + out * 0.05);
    if (!free(x, z) || points.some(([px, pz]) => Math.hypot(px - x, pz - z) < spacing)) continue;
    points.push([x, z]);
  }
  return points;
};

const turned = (points: [number, number][], min: number, max: number) =>
  points.map(([x, z]) => place(x, 0, z, Math.random() * Math.PI * 2, random(min, max)));

const floodlights = (field: FieldSize): THREE.Group => {
  const x = halfLength(field) + 5;
  const z = halfWidth(field) + STAND_DEPTH + 2.5;
  return scatter(
    'Floodlight',
    [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ].map(([sx, sz]) => place(sx! * x, 0, sz! * z, Math.atan2(sz! * z, -sx! * x))),
  );
};

/** Clouds drifting slowly across the sky. */
const clouds = (count: number): Scenery => {
  const group = new THREE.Group();
  const list: { node: THREE.Group; angle: number; radius: number; height: number }[] = [];
  for (let i = 0; i < count; i++) {
    const node = scatter(`Cloud${i % 2}`, [place(0, 0, 0, 0, random(4, 7))], false);
    list.push({
      node,
      angle: (i / count) * Math.PI * 2 + random(-0.2, 0.2),
      radius: random(130, 190),
      height: random(34, 74),
    });
    group.add(node);
  }
  return {
    group,
    update: (time) => {
      for (const c of list) {
        const a = c.angle + time * 0.004;
        c.node.position.set(Math.cos(a) * c.radius, c.height, Math.sin(a) * c.radius);
        c.node.rotation.y = -a + Math.PI / 2;
      }
    },
  };
};

/** Things crossing the sky, each on its own big circle. */
const flying = (
  list: { name: string; size: number; radius: number; height: number; speed: number; bob?: number }[],
): Scenery => {
  const group = new THREE.Group();
  const nodes = list.map((item, i) => {
    const node = scatter(item.name, [place(0, 0, 0, 0, item.size)]);
    group.add(node);
    return { ...item, node, start: (i / list.length) * Math.PI * 2 + 0.6 };
  });
  return {
    group,
    update: (time) => {
      for (const n of nodes) {
        const a = n.start + time * n.speed;
        n.node.position.set(
          Math.cos(a) * n.radius,
          n.height + Math.sin(time * 0.6 + n.start) * (n.bob ?? 1),
          Math.sin(a) * n.radius,
        );
        // Nose along the circle, whichever way it turns.
        n.node.rotation.y = -a - (Math.PI / 2) * Math.sign(n.speed);
        if (n.name === 'Gull') n.node.scale.y = 1 + Math.sin(time * 9 + n.start * 5) * 2.4;
      }
    },
  };
};

const SKY_LIFE: Record<StadiumId, Parameters<typeof flying>[0]> = {
  classic: [
    { name: 'Balloon', size: 2.4, radius: 105, height: 34, speed: 0.006, bob: 2 },
    { name: 'Balloon', size: 1.8, radius: 130, height: 46, speed: 0.005, bob: 2 },
    { name: 'Airship', size: 2.3, radius: 92, height: 42, speed: 0.016 },
  ],
  beach: [
    { name: 'Gull', size: 1.6, radius: 38, height: 17, speed: 0.13 },
    { name: 'Gull', size: 1.4, radius: 46, height: 21, speed: -0.11 },
    { name: 'Gull', size: 1.5, radius: 55, height: 19, speed: 0.1 },
    { name: 'Gull', size: 1.3, radius: 60, height: 25, speed: 0.12 },
    { name: 'Airship', size: 2.1, radius: 100, height: 44, speed: 0.015 },
  ],
  rooftop: [{ name: 'Airship', size: 2.6, radius: 84, height: 40, speed: 0.018 }],
  snow: [
    { name: 'Balloon', size: 2.1, radius: 96, height: 40, speed: 0.006, bob: 2 },
    { name: 'Balloon', size: 1.7, radius: 112, height: 50, speed: 0.005, bob: 2 },
  ],
};

const classic = (field: FieldSize): Scenery => {
  const group = new THREE.Group();
  group.add(floodlights(field));
  const near = ring(field, 34, 7, 26);
  group.add(
    scatter('Tree', turned(near.slice(0, 24), 0.95, 1.5)),
    scatter('Pine', turned(near.slice(24), 1.1, 1.6)),
  );
  group.add(scatter('Tree', turned(ring(field, 60, 34, 80), 1.2, 2.2), false));
  // Rolling hills.
  const hill = new THREE.SphereGeometry(1, 26, 14);
  const greens = ['#7cbf58', '#69ad50', '#8bcb66'].map((color) => new THREE.MeshLambertMaterial({ color }));
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2;
    const r = 118 + (i % 3) * 16;
    const mesh = new THREE.Mesh(hill, greens[i % 3]);
    mesh.position.set(Math.cos(a) * r, -5, Math.sin(a) * r);
    mesh.scale.set(random(30, 42), random(14, 27), random(30, 42));
    group.add(mesh);
  }
  return { group };
};

/** Cartoon sea: rolling bands of blue, sparkles, and foam coming and going on the sand. */
const sea = (shore: number): { mesh: THREE.Mesh; time: THREE.IUniform<number> } => {
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { time, shore: { value: shore }, fogColor: { value: new THREE.Color('#d8f3f7') } },
    transparent: true,
    vertexShader: `
      uniform float time; varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.y += sin(w.x * 0.12 + time * 0.9) * 0.16 + sin(w.z * 0.2 - time * 1.1) * 0.12;
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float time; uniform float shore; uniform vec3 fogColor; varying vec3 vWorld;
      float noise(vec2 p) { return sin(p.x) * sin(p.y) * 0.5 + sin(p.x * 1.7 + 1.3) * sin(p.y * 2.1 + 0.7) * 0.3 + sin(p.x * 3.1 + 4.0) * sin(p.y * 2.7) * 0.2; }
      void main() {
        // Metres out to sea from the line of the beach, which wanders a little.
        float out_ = vWorld.x - shore + sin(vWorld.z * 0.07) * 3.0 + sin(vWorld.z * 0.21 + 2.0) * 0.9;
        float swash = sin(time * 0.7 + vWorld.z * 0.05) * 1.2;
        if (out_ + swash < 0.0) discard;
        vec3 c = mix(vec3(0.30, 0.83, 0.80), vec3(0.03, 0.42, 0.68), smoothstep(0.0, 46.0, out_));
        vec2 q = vWorld.zx * vec2(0.32, 0.55);
        float n = noise(q + vec2(time * 0.35, time * 0.22)) + noise(q * 1.9 - vec2(time * 0.28, 0.0)) * 0.6;
        c += vec3(0.10, 0.16, 0.15) * smoothstep(0.28, 0.42, n);
        c += vec3(0.75) * smoothstep(0.62, 0.68, n) * smoothstep(6.0, 30.0, out_);
        float foam = 1.0 - smoothstep(0.0, 1.1, out_ + swash);
        float roller = smoothstep(0.86, 0.95, sin(out_ * 0.75 + time * 1.2 + noise(vWorld.xz * 0.35) * 1.1)) * (1.0 - smoothstep(4.0, 17.0, out_));
        c = mix(c, vec3(1.0), clamp(foam + roller * 0.8, 0.0, 1.0));
        float far_ = length(vWorld - cameraPosition);
        c = mix(c, fogColor * 0.92, smoothstep(140.0, 320.0, far_) * 0.75);
        gl_FragColor = vec4(c, mix(0.82, 1.0, smoothstep(0.0, 8.0, out_)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(300, 620, 60, 120), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(shore + 144, 0.05, 0);
  return { mesh, time };
};

const beach = (field: FieldSize): Scenery => {
  const group = new THREE.Group();
  // Behind the goal the player attacks first: the sea is in view.
  const shore = halfLength(field) + 15;
  const water = sea(shore);
  group.add(water.mesh);
  const dry = (x: number) => x < shore - 5;
  const palms = ring(field, 30, 5, 34, dry);
  // Palms lean toward the light, all a little differently.
  group.add(
    scatter(
      'Palm',
      palms.map(([x, z]) => place(x, -0.1, z, random(-0.9, 0.9) + (x > 0 ? Math.PI : 0), random(1.1, 1.7))),
    ),
  );
  const spots = ring(
    field,
    26,
    6,
    26,
    (x, z) => dry(x) && palms.every(([px, pz]) => Math.hypot(px - x, pz - z) > 3),
  );
  group.add(
    scatter(
      'Parasol',
      spots.map(([x, z]) => place(x, 0, z, random(0, 6), random(1, 1.25))),
    ),
  );
  group.add(
    scatter(
      'DeckChair',
      spots.map(([x, z], i) => place(x + 0.9, 0, z + 0.8, 1.2 + (i % 5) * 0.3)),
    ),
  );
  const L = halfLength(field);
  group.add(
    scatter('SandCastle', [
      place(L + 9, 0, 9, 0.4, 1.3),
      place(-L - 10, 0, -9, 1, 1.5),
      place(L + 8, 0, -12, 2, 1),
    ]),
  );
  group.add(scatter('Lifeguard', [place(L + 8, 0, -17, 0.2, 1.25), place(-L - 16, 0, 5, 0, 1.25)]));
  // Green islands on the horizon.
  const island = new THREE.SphereGeometry(1, 18, 10);
  const green = new THREE.MeshLambertMaterial({ color: '#4fae72', flatShading: true });
  const sandy = new THREE.MeshLambertMaterial({ color: '#f0d49c' });
  for (const [x, z, s] of [
    [165, -95, 24],
    [205, 60, 34],
    [140, 120, 18],
  ] as const) {
    const rock = new THREE.Mesh(island, green);
    rock.position.set(x, -1, z);
    rock.scale.set(s, s * 0.55, s * 0.7);
    const sand = new THREE.Mesh(island, sandy);
    sand.position.set(x, -0.6, z);
    sand.scale.set(s * 1.25, s * 0.07, s * 0.95);
    group.add(rock, sand);
  }
  const floats = [
    { node: scatter('Boat', [place(0, 0, 0, 0, 2.4)]), x: shore + 30, z: -30, drift: 0.9 },
    { node: scatter('Boat', [place(0, 0, 0, 0, 2)]), x: shore + 58, z: 26, drift: -0.7 },
    { node: scatter('Boat', [place(0, 0, 0, 0, 1.6)]), x: shore + 85, z: -5, drift: 0.5 },
    { node: scatter('Duck', [place(0, 0, 0, 0, 1.7)]), x: shore + 11, z: 9, drift: 0.15 },
  ];
  for (const f of floats) group.add(f.node);
  return {
    group,
    update: (time) => {
      water.time.value = time;
      floats.forEach((f, i) => {
        f.node.position.set(
          f.x,
          Math.sin(time * 1.1 + i * 2) * 0.16,
          f.z + Math.sin(time * 0.05 * f.drift + i) * 14,
        );
        f.node.rotation.set(
          Math.sin(time * 0.9 + i) * 0.06,
          i === 3 ? time * 0.2 : f.drift > 0 ? Math.PI / 2 : -Math.PI / 2,
          Math.sin(time * 1.2 + i) * 0.05,
        );
      });
    },
  };
};

/** Lit windows, one tile per building face. */
const windows = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 512);
  const lights = ['#ffd98a', '#ffc164', '#fff0c8', '#8fd8ff', '#ff9ed1'];
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 8; x++) {
      if (Math.random() > 0.46) continue;
      ctx.globalAlpha = 0.35 + Math.random() * 0.65;
      ctx.fillStyle = lights[Math.floor(Math.random() ** 2 * lights.length)]!;
      ctx.fillRect(x * 32 + 7, y * 32 + 8, 18, 17);
    }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const neon = (text: string, color: string): THREE.Mesh => {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.font = "900 150px 'Epi Rounded', 'Arial Black', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 38;
  ctx.strokeStyle = color;
  ctx.lineWidth = 12;
  ctx.strokeText(text, 512, 134, 960);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 512, 134, 960);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(16, 4),
    new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, fog: false }),
  );
};

const rooftop = (field: FieldSize, theme: Theme): Scenery => {
  const group = new THREE.Group();
  const X = halfLength(field) + 17;
  const Z = halfWidth(field) + 17;
  // The edge of the roof, and the building underneath.
  const parapet = new THREE.MeshLambertMaterial({ color: '#8a6a7a' });
  const cap = new THREE.MeshLambertMaterial({
    color: theme.boardTop,
    emissive: theme.boardTop,
    emissiveIntensity: 0.9,
  });
  for (const s of [-1, 1]) {
    for (const [w, d, x, z] of [
      [X * 2 + 1, 0.6, 0, s * Z],
      [0.6, Z * 2, s * X, 0],
    ] as const) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), parapet);
      wall.position.set(x, 0.6, z);
      const light = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.1, d + 0.05), cap);
      light.position.set(x, 1.24, z);
      group.add(wall, light);
    }
  }
  const lit = windows();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(X * 2, 90, Z * 2),
    new THREE.MeshLambertMaterial({
      color: '#3b3357',
      emissiveMap: lit,
      emissive: '#ffffff',
      emissiveIntensity: 0.8,
    }),
  );
  base.position.y = -45.1;
  group.add(base);

  // The city: towers of every height, further than the edge.
  const count = 150;
  const tower = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({
      emissiveMap: lit,
      emissive: '#ffffff',
      emissiveIntensity: 1.1,
    }),
    count,
  );
  const colors = ['#3f3a6b', '#4d3f7c', '#33406f', '#5b3b74', '#2f3563'];
  const color = new THREE.Color();
  const signs: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 * 7 + random(-0.1, 0.1);
    const out = 14 + (i / count) * 120;
    const x = Math.cos(a) * (X + out + 8);
    const z = Math.sin(a) * (Z + out + 8);
    const height = 62 + random(-24, 14) + out * 0.42;
    const w = random(11, 20);
    tower.setMatrixAt(
      i,
      place(x, -70 + height / 2, z, Math.round(random(0, 3)) * (Math.PI / 2) + random(-0.12, 0.12), [
        w,
        height,
        random(11, 20),
      ]),
    );
    tower.setColorAt(i, color.set(colors[i % colors.length]!));
    if (height > 84 && signs.length < 5 && signs.every(([sx, , sz]) => Math.hypot(sx - x, sz - z) > 50))
      signs.push([x, -70 + height + 2.6, z]);
  }
  tower.frustumCulled = false;
  group.add(tower);
  signs.forEach(([x, y, z], i) => {
    const sign = neon(
      ['GOOFY COLA', 'HÔTEL DU PENALTY', 'CRAZY', 'KEBAB 24/7', 'ALLEZ !'][i]!,
      ['#ff4fa3', '#38e1ff', '#ffd23f', '#7df0c5', '#ff8c32'][i]!,
    );
    sign.position.set(x, y, z);
    sign.lookAt(0, y, 0);
    group.add(sign);
  });

  const L = halfLength(field) + 9;
  group.add(
    scatter('AirCon', [
      place(L, 0, 11, 0.1, 1.3),
      place(L + 0.5, 0, 14.5, 0.1, 1.3),
      place(-L - 1, 0, -12, 3, 1.4),
      place(-L, 0, 13, 1.6, 1.2),
    ]),
    scatter('WaterTower', [place(L + 3, 0, -13, 0.3, 1.2), place(-L - 3.5, 0, 6, 1, 1.1)]),
    scatter('RoofHut', [place(-L - 2, 0, -5, 0, 1.1), place(L + 3, 0, 4, Math.PI, 1.1)]),
    floodlights(field),
  );
  // Strings of bulbs over the ends of the pitch, from one stand to the other.
  const bulbs: THREE.Matrix4[] = [];
  const wire = new THREE.LineBasicMaterial({ color: '#1a1730' });
  for (const x of [-1, -0.62, 0.62, 1].map((k) => k * (halfLength(field) + 1.5))) {
    const points: THREE.Vector3[] = [];
    const span = halfWidth(field) + STAND_DEPTH;
    for (let i = 0; i <= 44; i++) {
      const t = i / 22 - 1;
      const at = new THREE.Vector3(x, 8.4 + t * t * 3, t * span);
      points.push(at);
      if (i % 2 === 0) bulbs.push(place(at.x, at.y - 0.16, at.z, 0, 0.13));
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), wire));
  }
  const bulb = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshLambertMaterial({ color: '#fff0c0', emissive: '#ffce73', emissiveIntensity: 2.6 }),
    bulbs.length,
  );
  bulbs.forEach((m, i) => bulb.setMatrixAt(i, m));
  bulb.frustumCulled = false;
  group.add(bulb);
  return { group };
};

const snow = (field: FieldSize): Scenery => {
  const group = new THREE.Group();
  const pines = ring(field, 46, 6, 34);
  group.add(scatter('PineSnow', turned(pines, 1.0, 1.9)));
  group.add(scatter('PineSnow', turned(ring(field, 90, 40, 92), 1.4, 2.6), false));
  const L = halfLength(field);
  group.add(
    scatter('Chalet', [
      place(L + 19, 0, 12, Math.PI + 0.3, 1.5),
      place(L + 22, 0, -16, Math.PI - 0.4, 1.3),
      place(-L - 20, 0, -8, 0.2, 1.5),
      place(-L - 23, 0, 18, -0.3, 1.2),
    ]),
    scatter('Snowman', [
      place(L + 6, 0, 8, Math.PI + 0.3, 1.05),
      place(-L - 6.5, 0, 10, 0.4, 1.2),
      place(-L - 6, 0, -11, -0.2, 0.9),
      place(L + 7, 0, -10, Math.PI, 1.25),
    ]),
    floodlights(field),
  );
  // Snow drifts, then the mountains.
  const drift = new THREE.SphereGeometry(1, 20, 10);
  const white = new THREE.MeshLambertMaterial({ color: '#f4f9ff' });
  for (const [x, z] of ring(field, 46, 4, 60)) {
    const mesh = new THREE.Mesh(drift, white);
    mesh.position.set(x, -0.3, z);
    mesh.scale.set(random(2.5, 7), random(0.6, 1.7), random(2.5, 6));
    group.add(mesh);
  }
  const peaks: THREE.Matrix4[] = [];
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2 + random(-0.08, 0.08);
    const r = 150 + (i % 2) * 42;
    const s = random(48, 70);
    peaks.push(place(Math.cos(a) * r, -2, Math.sin(a) * r, random(0, 6), [s, s * random(0.85, 1.35), s]));
  }
  group.add(scatter('Mountain', peaks, false));
  return { group };
};

/** Everything around the stadium. */
export const buildScenery = (id: StadiumId, field: FieldSize, theme: Theme): Scenery => {
  const place_ = { classic, beach, rooftop, snow }[id](field, theme);
  const sky = clouds(theme.clouds);
  const life = flying(SKY_LIFE[id]);
  place_.group.add(sky.group, life.group);
  return {
    group: place_.group,
    update: (time) => {
      place_.update?.(time);
      sky.update?.(time);
      life.update?.(time);
    },
  };
};
