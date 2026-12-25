import * as THREE from 'three';
import { kit, PLAYER, type KitId, type PlayerState, type Vec3 } from '@crazy-strikerz/shared';
import { paintedGeometry } from './models.ts';
import { StunStars } from './stun-stars.ts';

/** The boots of each team (the trim of the kit, for collar, stripes, cuffs and number, comes with its colour). */
const BOOTS = ['#ffd23f', '#f4f5ff'] as const;

/** What makes each footballer different, drawn from their name. */
const SKINS = ['#f6bd8c', '#cf8c58', '#8f5835', '#fbd2a6', '#6d4126', '#e6a36c'] as const;
const HAIRS = ['#6a3a20', '#211b2b', '#e8a83a', '#b5482a', '#33253a', '#96592f'] as const;
const IRISES = ['#7a4a22', '#2f7fd0', '#3d9a55', '#5a3a1e', '#7a6ad0'] as const;
const EXTRAS = ['none', 'Glasses', 'none', 'Beard', 'Freckles', 'none'] as const;
const HAIRCUTS = 7;
/** The haircuts with a part that hangs and swings, and where it is tied (from the neck). */
const TAILS: Partial<Record<number, [number, number, number]>> = { 2: [0, 0.4, 0], 3: [-0.29, 0.56, 0] };

export interface Look {
  skin: string;
  hair: string;
  haircut: number;
  iris: string;
  extra: (typeof EXTRAS)[number];
}

/** The same name always gets the same face, on every screen. */
export const lookOf = (id: string): Look => {
  let hash = 2166136261;
  for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  // Mixed once more: short names that look alike get different faces.
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash ^= hash >>> 13;
  const pick = <T>(list: readonly T[], shift: number): T => list[((hash >>> shift) & 0x3f) % list.length]!;
  return {
    skin: pick(SKINS, 0),
    hair: pick(HAIRS, 6),
    haircut: ((hash >>> 12) & 0x3f) % HAIRCUTS,
    iris: pick(IRISES, 18),
    extra: pick(EXTRAS, 24),
  };
};

/** How a player feels about what just happened (a goal, the end of the match). */
export type Mood = 'happy' | 'sad' | null;

const MOUTHS = ['MouthSmile', 'MouthOpen', 'MouthEffort', 'MouthOh', 'MouthSad', 'MouthCalm'] as const;
type Mouth = (typeof MOUTHS)[number];

/** A soft light on the edges of the characters, so they stand out from the grass like in a cartoon. */
const rimLight = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
       outgoingLight += diffuseColor.rgb * rim * 0.6 + vec3(0.08, 0.10, 0.14) * rim;
       #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => 'rim';
  return material;
};

/** Two materials for everybody: the colours are on the vertices. */
const BODY = rimLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
const GLOSSY = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16 });

/** The shirt number, drawn on a canvas in the trim colour with a dark outline. */
const numberTexture = (number: number, color: string): THREE.Texture => {
  if (typeof document === 'undefined') return new THREE.Texture();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = "900 100px 'Epi Rounded', 'Arial Black', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#1d1a33';
  ctx.strokeText(String(number), 64, 70);
  ctx.fillStyle = color;
  ctx.fillText(String(number), 64, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const KICK_ANIMATION = 0.38;
const HEADER_ANIMATION = 0.3;
const CELEBRATION = 3;

/** Every rotation of the body the animation drives; the drawn pose eases toward a target one. */
interface Pose {
  legL: number;
  legR: number;
  armLx: number;
  armLz: number;
  armRx: number;
  armRz: number;
  /** Lean forward (negative) or back (positive). */
  lean: number;
  /** Lean to the side, into the turns. */
  roll: number;
  lift: number;
  spin: number;
  headTilt: number;
  /** Bends (0 is straight). */
  kneeL: number;
  kneeR: number;
  elbowL: number;
  elbowR: number;
  /** The chest turning over the hips, against the legs. */
  twist: number;
}

const restPose = (): Pose => ({
  legL: 0,
  legR: 0,
  armLx: 0.25,
  armLz: 0,
  armRx: -0.25,
  armRz: 0,
  lean: 0,
  roll: 0,
  lift: 0,
  spin: 0,
  headTilt: 0,
  kneeL: 0.05,
  kneeR: 0.05,
  elbowL: 0.35,
  elbowR: 0.35,
  twist: 0,
});

/** Frame-rate independent easing: covers the same share of the distance per second at any fps. */
const damp = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));

/** Shortest signed difference between two angles. */
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** A limb in two pieces: it swings from the hip or the shoulder, and bends at the knee or the elbow. */
interface Limb {
  pivot: THREE.Group;
  joint: THREE.Group;
}

const HIP_HEIGHT = 0.53;
const KNEE = 0.235;
const SHOULDER_HEIGHT = 1.02;
const ELBOW = 0.215;
/** Where the eyes are in the head (from the neck). */
const EYE = { x: 0.262, y: 0.385, z: 0.128 };
const HEAD_CENTRE = new THREE.Vector3(0, 0.3, 0);
/** The middle of the mouth, from the neck. */
const MOUTH_HEIGHT = 0.15;

type Celebration = 'spin' | 'airplane' | 'worm';
const CELEBRATIONS: Celebration[] = ['spin', 'airplane', 'worm'];

/**
 * A goofy low-poly footballer: big head, googly eyes, wobbly limbs.
 * Built facing +x; all the animation is procedural (no animation files): each frame computes the pose the
 * player should have, and the drawn pose eases toward it, so moves blend instead of snapping. On top of it,
 * a spring squashes and stretches the body (jumps, landings, kicks) like a cartoon.
 */
export class PlayerView {
  readonly root = new THREE.Group();
  /** Squash and stretch around the feet. */
  private readonly jelly = new THREE.Group();
  private readonly rig = new THREE.Group();
  /** Chest, arms and head: they turn over the hips. */
  private readonly upper = new THREE.Group();
  private readonly legs: Limb[] = [];
  private readonly arms: Limb[] = [];
  private readonly eyes: THREE.Group[] = [];
  private readonly pupils: THREE.Mesh[] = [];
  private readonly lids: THREE.Mesh[] = [];
  private readonly brows: THREE.Mesh[] = [];
  private readonly mouths = new Map<Mouth, THREE.Mesh>();
  private mouth: Mouth = 'MouthSmile';
  private mouthAge = 1;
  private readonly headGroup = new THREE.Group();
  private readonly hair: THREE.Mesh;
  /** The part of the hair that swings, with its two springs (forward and sideways). */
  private readonly tail: THREE.Group | null = null;
  private readonly tailSpring = { z: 0, vz: 0, x: 0, vx: 0 };
  /** Where the head and the eyes are turned, eased toward what the player looks at. */
  private gaze = { yaw: 0, pitch: 0 };
  /** Small quick moves of the eyes, like everybody makes. */
  private dart = { y: 0, z: 0, next: 0 };
  private idle = { kind: 0, time: 0, next: 2 + Math.random() * 4 };
  mood: Mood = null;
  private readonly stars = new StunStars();
  private readonly headPosition = new THREE.Vector3();
  private readonly pose = restPose();
  private walkPhase = 0;
  private kickTimer = 0;
  private headerTimer = 0;
  private celebrationTimer = 0;
  private celebration: Celebration = 'spin';
  private time = Math.random() * 10;
  private blinkIn = 1 + Math.random() * 3;
  private wasOnGround = true;
  private lastYaw: number | null = null;
  private turnRate = 0;
  /** Spring of the squash and stretch: negative squashes, positive stretches. */
  private squash = 0;
  private squashSpeed = 0;
  private readonly blinkSeed = Math.random() * 6;

  /**
   * `number`: the shirt number printed on the back and the chest; `kitId`: the team's colours; `look`: the face.
   */
  constructor(
    team: 0 | 1,
    number = 10,
    kitId: KitId = team === 0 ? 'blue' : 'red',
    look: Look = lookOf(`${team}-${number}`),
  ) {
    const { color: jersey, trim } = kit(kitId);
    const mix = (from: string, to: string, amount: number) =>
      `#${new THREE.Color(from).lerp(new THREE.Color(to), amount).getHexString()}`;
    const colors: Record<string, string> = {
      skin: look.skin,
      lid: mix(look.skin, '#7a2f22', 0.16),
      nose: mix(look.skin, '#f0503c', 0.34),
      blush: mix(look.skin, '#ff4a3c', 0.34),
      lip: mix(look.skin, '#8a1f2a', 0.5),
      freckle: mix(look.skin, '#7a2f12', 0.45),
      iris: look.iris,
      hair: look.hair,
      hairshort: mix(look.hair, look.skin, 0.3),
      jersey,
      sock: jersey,
      trim,
      boot: BOOTS[team],
    };
    const paint = (material: string, source: THREE.MeshStandardMaterial) =>
      colors[material] ?? `#${source.color.getHexString()}`;
    const style = Object.values(colors).join('');
    const build = (names: string[], material = BODY, shadow = true) => {
      const mesh = new THREE.Mesh(paintedGeometry(`${names.join('+')}|${style}`, names, paint), material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = shadow;
      return mesh;
    };

    this.root.add(this.jelly);
    this.jelly.add(this.rig);
    this.rig.add(build(['Hips']), this.upper);
    const torso = build(['Torso']);
    this.upper.add(torso);
    this.printNumber(torso, trim, number);

    for (const z of [-0.145, 0.145]) {
      const pivot = new THREE.Group();
      pivot.position.set(0, HIP_HEIGHT, z);
      const joint = new THREE.Group();
      joint.position.y = -KNEE;
      joint.add(build(['Shin']));
      pivot.add(build(['Thigh']), joint);
      this.legs.push({ pivot, joint });
      this.rig.add(pivot);
    }
    for (const z of [-0.335, 0.335]) {
      const pivot = new THREE.Group();
      pivot.position.set(0, SHOULDER_HEIGHT, z);
      const joint = new THREE.Group();
      joint.position.y = -ELBOW;
      joint.add(build(['Forearm']));
      pivot.add(build(['Arm']), joint);
      this.arms.push({ pivot, joint });
      this.upper.add(pivot);
    }

    // The head is on a neck pivot, so it can turn, lag behind and nod.
    this.headGroup.position.y = 1.15;
    this.headGroup.rotation.order = 'YZX';
    this.upper.add(this.headGroup);
    this.headGroup.add(build(look.extra === 'none' ? ['Head'] : ['Head', look.extra]));
    this.hair = build([`Hair${look.haircut}`]);
    this.headGroup.add(this.hair);
    const tied = TAILS[look.haircut];
    if (tied) {
      this.tail = new THREE.Group();
      this.tail.position.set(...tied);
      this.tail.add(build([`HairTail${look.haircut}`]));
      this.headGroup.add(this.tail);
    }
    for (const name of MOUTHS) {
      const mouth = build([name], BODY, false);
      mouth.visible = name === this.mouth;
      this.mouths.set(name, mouth);
      this.headGroup.add(mouth);
    }
    this.root.add(this.stars.group);

    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(EYE.x, EYE.y, side * EYE.z);
      eye.rotation.y = -side * 0.2;
      const pupil = build(['Pupil'], GLOSSY, false);
      const lid = build(['Lid'], BODY, false);
      eye.add(build(['Eye'], GLOSSY, false), pupil, lid);
      const brow = build(['Brow'], BODY, false);
      brow.position.set(EYE.x + 0.045, EYE.y + 0.145, side * EYE.z);
      this.eyes.push(eye);
      this.pupils.push(pupil);
      this.lids.push(lid);
      this.brows.push(brow);
      this.headGroup.add(eye, brow);
    }
  }

  /** The number on the back and a small one on the chest. */
  private printNumber(torso: THREE.Mesh, trim: string, number: number): void {
    const material = new THREE.MeshStandardMaterial({
      map: numberTexture(number, trim),
      transparent: true,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    // Laid on the shirt point by point, so no part of it sinks into the cloth. The model faces +x.
    torso.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    const from = new THREE.Vector3();
    const toward = new THREE.Vector3();
    const print = (size: number, y: number, z: number, side: 1 | -1) => {
      const geometry = new THREE.PlaneGeometry(size, size, 8, 6);
      const at = geometry.getAttribute('position');
      let x = 0.25;
      for (let i = 0; i < at.count; i++) {
        const point = { y: y + at.getY(i), z: z - side * at.getX(i) };
        ray.set(from.set(side, point.y, point.z), toward.set(-side, 0, 0));
        x = Math.abs(ray.intersectObject(torso)[0]?.point.x ?? x);
        at.setXYZ(i, side * (x + 0.006), point.y, point.z);
      }
      geometry.computeVertexNormals();
      this.upper.add(new THREE.Mesh(geometry, material));
    };
    print(0.4, 0.86, 0, -1);
    print(0.16, 0.955, 0.12, 1);
  }

  playKick(): void {
    this.kickTimer = KICK_ANIMATION;
    this.kickSquash(0.22);
  }

  playHeader(): void {
    this.headerTimer = HEADER_ANIMATION;
    this.kickSquash(0.18);
  }

  /** A goal celebration, at random; or a given one (the lobby greets a friend with a spin). */
  celebrate(kind?: Celebration): void {
    this.celebrationTimer = CELEBRATION;
    this.celebration = kind ?? CELEBRATIONS[Math.floor(Math.random() * CELEBRATIONS.length)]!;
  }

  /** A sudden push on the squash spring (positive stretches). */
  private kickSquash(amount: number): void {
    this.squashSpeed += amount * 18;
  }

  /** `look`: what the player looks at (the ball, the camera of the lobby…). */
  update(player: PlayerState, position: Vec3, dt: number, look: Vec3 | null = null): void {
    this.time += dt;
    this.kickTimer = Math.max(0, this.kickTimer - dt);
    this.headerTimer = Math.max(0, this.headerTimer - dt);
    this.celebrationTimer = Math.max(0, this.celebrationTimer - dt);

    this.root.position.set(position.x, position.y, position.z);
    this.root.rotation.y = -player.yaw;

    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const pace = Math.min(speed / PLAYER.walkSpeed, 1.5);
    const moving = Math.min(pace, 1);
    this.walkPhase += dt * speed * 2.2;

    // How fast the player turns, to lean into the curve like a cartoon runner.
    if (this.lastYaw !== null && dt > 0)
      this.turnRate = damp(this.turnRate, angleDelta(player.yaw, this.lastYaw) / dt, 8, dt);
    this.lastYaw = player.yaw;

    const target = this.targetPose(player, moving);
    const snappy = this.kickTimer > 0 || this.headerTimer > 0 || player.tackleTime > 0;
    const rate = snappy ? 30 : 14;
    for (const key of Object.keys(target) as (keyof Pose)[])
      this.pose[key] = key === 'spin' ? target.spin : damp(this.pose[key], target[key], rate, dt);
    this.applyPose();

    this.updateJelly(player, dt);
    this.updateGaze(player, position, look, dt);
    this.updateFace(player, pace, dt);
    this.updateHair(player, dt);

    this.headGroup.updateMatrix();
    this.upper.updateMatrix();
    this.rig.updateMatrix();
    this.jelly.updateMatrix();
    this.headPosition
      .copy(HEAD_CENTRE)
      .applyMatrix4(this.headGroup.matrix)
      .applyMatrix4(this.upper.matrix)
      .applyMatrix4(this.rig.matrix)
      .applyMatrix4(this.jelly.matrix);
    this.stars.update(player.stunTime > 0, this.headPosition, this.time);
  }

  /** The pose the player should have right now; the drawn one eases toward it. */
  private targetPose(player: PlayerState, moving: number): Pose {
    const t = this.time;
    const pose = restPose();
    const swing = Math.sin(this.walkPhase) * 0.9 * moving;
    const stride = player.sprinting ? 1.25 : 1;

    // Running: legs and arms swing in opposition, the body bobs and leans into the run and the turns.
    pose.legL = swing * stride;
    pose.legR = -swing * stride;
    // The knee folds as the leg comes back and swings forward again; the elbows pump.
    const fold = (phase: number) => 0.12 + Math.max(0, Math.sin(phase + 2.2)) * 1.35 * stride;
    pose.kneeL = 0.05 + (fold(this.walkPhase) - 0.05) * moving;
    pose.kneeR = 0.05 + (fold(this.walkPhase + Math.PI) - 0.05) * moving;
    pose.elbowL = pose.elbowR = 0.35 + moving * 0.95;
    pose.armLz = -swing * 0.9 * stride;
    pose.armRz = swing * 0.9 * stride;
    pose.armLx = 0.25 + moving * 0.15;
    pose.armRx = -0.25 - moving * 0.15;
    pose.lift = Math.abs(Math.sin(this.walkPhase)) * 0.08 * moving;
    pose.lean = player.sprinting ? -0.32 : -0.12 * moving;
    pose.roll = Math.max(-0.35, Math.min(0.35, -this.turnRate * 0.06 * moving));
    pose.headTilt = -pose.lean * 0.5;

    pose.twist = Math.sin(this.walkPhase) * 0.24 * moving * stride;

    // Standing still: breathing, the weight going from one leg to the other, and little habits.
    if (moving < 0.1) {
      const sway = Math.sin(t * 1.1);
      pose.lift = Math.sin(t * 2.4) * 0.015;
      pose.roll = sway * 0.035;
      pose.twist = sway * 0.07;
      pose.legL = sway * 0.04;
      pose.legR = -sway * 0.04;
      pose.armLz = Math.sin(t * 1.7) * 0.08;
      pose.armRz = -Math.sin(t * 1.7) * 0.08;
      pose.headTilt = Math.sin(t * 0.9) * 0.05;
      if (this.mood === 'happy') this.happyPose(pose);
      else if (this.mood === 'sad') this.sadPose(pose);
      else this.idlePose(pose);
    }

    // In the air: arms flailing up, legs tucked.
    if (!player.onGround) {
      pose.armLx = 1.3 + Math.sin(t * 18) * 0.25;
      pose.armRx = -1.3 - Math.sin(t * 18) * 0.25;
      pose.legL = 0.5;
      pose.legR = -0.3;
      pose.kneeL = 0.9;
      pose.kneeR = 1.1;
    }

    // Charging a kick: leaning back, the leg pulled further back as the power grows, arms out for balance.
    if (player.kickCharge !== null) {
      const c = player.kickCharge;
      pose.legR = -0.4 - c * 1.1;
      pose.kneeR = 0.5 + c * 1.1;
      pose.lean = 0.12 + c * 0.15;
      pose.armLx = 0.6 + c * 0.6;
      pose.armRx = -0.6 - c * 0.6;
      pose.armRz = -0.4 * c;
      // A charged shot makes the player tremble.
      pose.roll += Math.sin(t * 60) * 0.03 * c;
    }

    // The kick: a whip forward overshooting past the ball, then the follow-through back to the run.
    if (this.kickTimer > 0) {
      const k = 1 - this.kickTimer / KICK_ANIMATION;
      const whip = k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7;
      pose.legR = -0.6 + whip * 2.2;
      pose.kneeR = 1.3 * (1 - whip);
      pose.legL = -0.25 * whip;
      pose.lean = -0.25 * whip;
      pose.armLz = 0.9 * whip;
      pose.armRz = -0.9 * whip;
      pose.lift = 0.08 * whip;
    }

    // Header: a nod forward with the whole body.
    if (this.headerTimer > 0) {
      const nod = Math.sin((1 - this.headerTimer / HEADER_ANIMATION) * Math.PI);
      pose.lean = -0.7 * nod;
      pose.headTilt = -0.5 * nod;
      pose.armLx = 1.1;
      pose.armRx = -1.1;
    }

    // Announcing an ulti: crouched, fists up, shaking with power.
    if (player.ultiPhase === 'windup') {
      const shake = Math.sin(t * 70) * 0.05;
      pose.lean = 0.1 + shake;
      pose.lift = -0.08;
      pose.armLx = 0.5;
      pose.armRx = -0.5;
      pose.armLz = 2.3;
      pose.armRz = 2.3;
      pose.legL = 0.4;
      pose.legR = -0.4;
      pose.kneeL = 0.6;
      pose.kneeR = 0.7;
      pose.elbowL = pose.elbowR = 1.2;
      pose.headTilt = 0.25;
    }

    if (this.celebrationTimer > 0) this.celebrationPose(pose);

    // Sliding tackle: leaning back, front leg stretched out.
    if (player.tackleTime > 0) {
      Object.assign(pose, {
        lean: 0.95,
        roll: 0,
        lift: 0.15,
        legR: 1.5,
        legL: 0.7,
        armLx: 1.3,
        armLz: 0.6,
        armRx: -1.3,
        armRz: 0.6,
        headTilt: -0.4,
        kneeR: 0.05,
        kneeL: 1.2,
      });
    }

    // Knocked down: flat on the back, limbs wobbling (purely visual "ragdoll").
    if (player.stunTime > 0) {
      Object.assign(pose, {
        lean: 1.45,
        roll: Math.sin(t * 3) * 0.08,
        lift: 0.32,
        armLx: 1.4 + Math.sin(t * 9) * 0.3,
        armLz: 0.3,
        armRx: -1.4 - Math.sin(t * 8) * 0.3,
        armRz: 0.3,
        legL: 0.3 + Math.sin(t * 7) * 0.2,
        legR: -0.2 + Math.cos(t * 6) * 0.2,
        headTilt: Math.sin(t * 5) * 0.3,
      });
    }
    return pose;
  }

  /** What a footballer does while waiting: hopping on the toes, stretching, shaking the arms, a hand in the hair. */
  private idlePose(pose: Pose): void {
    const { kind, time } = this.idle;
    // Eased in and out.
    const k = Math.min(1, time * 3, (2.2 - time) * 3);
    if (k <= 0) return;
    const t = this.time;
    if (kind === 1) {
      pose.lift = Math.abs(Math.sin(t * 9)) * 0.09 * k;
      pose.elbowL = pose.elbowR = 0.35 + 1.1 * k;
      pose.kneeL = pose.kneeR = 0.25 * k;
    } else if (kind === 2) {
      pose.armLx = 0.25 + 2.3 * k;
      pose.armRx = -0.25 - 2.3 * k;
      pose.elbowL = pose.elbowR = 0.35 + 0.5 * k;
      pose.lean = 0.1 * k;
      pose.roll = Math.sin(t * 2.2) * 0.2 * k;
    } else if (kind === 3) {
      pose.armRz = 2.35 * k;
      pose.armRx = -0.25 - 0.1 * k;
      pose.elbowR = 0.35 + (1.75 + Math.sin(t * 16) * 0.16) * k;
      pose.headTilt = -0.1 * k;
    } else if (kind === 4) {
      pose.armLx = 0.25 + (0.35 + Math.sin(t * 24) * 0.2) * k;
      pose.armRx = -0.25 - (0.35 + Math.sin(t * 24 + 1) * 0.2) * k;
      pose.roll = Math.sin(t * 5) * 0.07 * k;
    }
  }

  private happyPose(pose: Pose): void {
    const t = this.time;
    pose.lift = Math.abs(Math.sin(t * 7.5)) * 0.32;
    pose.armLx = 2.5 + Math.sin(t * 15) * 0.25;
    pose.armRx = -2.5 - Math.sin(t * 15) * 0.25;
    pose.kneeL = pose.kneeR = 0.35;
    pose.twist = Math.sin(t * 3.7) * 0.25;
    pose.headTilt = 0.15;
  }

  private sadPose(pose: Pose): void {
    pose.lean = -0.22;
    pose.headTilt = -0.42;
    pose.elbowL = pose.elbowR = 0.08;
    pose.armLz = pose.armRz = 0.16;
    pose.kneeL = pose.kneeR = 0.16;
    pose.lift = -0.02;
  }

  /** Three goofy celebrations, picked at random for each goal. */
  private celebrationPose(pose: Pose): void {
    const t = this.time;
    if (this.celebration === 'spin') {
      // Spinning on the spot, jumping, arms flapping.
      pose.spin = t * 9;
      pose.lift = Math.abs(Math.sin(t * 7)) * 0.7;
      pose.armLx = 1.4 + Math.sin(t * 22) * 0.7;
      pose.armRx = -1.4 - Math.sin(t * 22) * 0.7;
      pose.legL = Math.sin(t * 15) * 0.6;
      pose.legR = -Math.sin(t * 15) * 0.6;
    } else if (this.celebration === 'airplane') {
      // Arms out like a plane, banking left and right.
      pose.armLx = 1.55;
      pose.armRx = -1.55;
      pose.armLz = 0;
      pose.armRz = 0;
      pose.roll = Math.sin(t * 3) * 0.45;
      pose.lean = -0.2;
      pose.spin = Math.sin(t * 1.5) * 0.8;
      pose.lift = 0.05;
    } else {
      // The worm: lying flat on the belly and rippling.
      pose.lean = -1.4;
      pose.lift = 0.3 + Math.abs(Math.sin(t * 8)) * 0.15;
      pose.armLz = 2.6 + Math.sin(t * 8) * 0.4;
      pose.armRz = 2.6 + Math.sin(t * 8 + 1) * 0.4;
      pose.legL = -0.6 + Math.sin(t * 8 + 2) * 0.5;
      pose.legR = -0.6 + Math.sin(t * 8 + 2.5) * 0.5;
      pose.headTilt = Math.sin(t * 8) * 0.4 - 0.4;
    }
  }

  private applyPose(): void {
    const p = this.pose;
    const [leftLeg, rightLeg] = this.legs as [Limb, Limb];
    const [leftArm, rightArm] = this.arms as [Limb, Limb];
    leftLeg.pivot.rotation.z = p.legL;
    rightLeg.pivot.rotation.z = p.legR;
    leftArm.pivot.rotation.set(p.armLx, 0, p.armLz);
    rightArm.pivot.rotation.set(p.armRx, 0, p.armRz);
    leftLeg.joint.rotation.z = -p.kneeL;
    rightLeg.joint.rotation.z = -p.kneeR;
    leftArm.joint.rotation.z = p.elbowL;
    rightArm.joint.rotation.z = p.elbowR;
    this.rig.position.y = p.lift;
    this.rig.rotation.set(p.roll, p.spin, p.lean);
    this.upper.rotation.y = p.twist;
    // The head stays on what it looks at while the chest turns.
    this.headGroup.rotation.set(0, -this.gaze.yaw * 0.72 - p.twist * 0.8, p.headTilt + this.gaze.pitch * 0.7);
  }

  /**
   * Squash and stretch: stretched while going up, squashed on landing, and a spring that wobbles back.
   * The volume stays the same (thinner when taller).
   */
  private updateJelly(player: PlayerState, dt: number): void {
    if (player.onGround && !this.wasOnGround) this.squashSpeed -= 6;
    if (!player.onGround && this.wasOnGround) this.squashSpeed += 4;
    this.wasOnGround = player.onGround;

    const airStretch = player.onGround ? 0 : Math.max(-0.12, Math.min(0.15, player.velocity.y * 0.025));
    // A damped spring toward the stretch of the moment.
    const stiffness = 220;
    const friction = 14;
    this.squashSpeed += (-(this.squash - airStretch) * stiffness - this.squashSpeed * friction) * dt;
    this.squash = Math.max(-0.35, Math.min(0.35, this.squash + this.squashSpeed * dt));

    const s = this.squash;
    const wide = 1 / Math.sqrt(1 + s);
    this.jelly.scale.set(wide, 1 + s, wide);
  }

  /** The head and the eyes follow what the player looks at, as far as a neck can turn. */
  private updateGaze(player: PlayerState, position: Vec3, look: Vec3 | null, dt: number): void {
    let yaw = 0;
    let pitch = 0;
    const free = player.stunTime <= 0 && this.celebrationTimer <= 0 && this.mood !== 'sad';
    if (look && free) {
      const dx = look.x - position.x;
      const dz = look.z - position.z;
      const angle = angleDelta(Math.atan2(dz, dx), player.yaw);
      // Behind the back: the eyes go to the side it comes from, no further.
      yaw = Math.max(-1.05, Math.min(1.05, angle));
      pitch = Math.max(
        -0.5,
        Math.min(0.65, Math.atan2(look.y - position.y - 1.45, Math.max(1, Math.hypot(dx, dz)))),
      );
    }
    this.gaze.yaw = damp(this.gaze.yaw, yaw, 9, dt);
    this.gaze.pitch = damp(this.gaze.pitch, pitch, 9, dt);

    this.idle.next -= dt;
    this.idle.time += dt;
    if (this.idle.next <= 0) {
      this.idle = { kind: 1 + Math.floor(Math.random() * 4), time: 0, next: 5 + Math.random() * 6 };
    }
  }

  /** The mouth that says it best right now. */
  private expression(player: PlayerState): Mouth {
    if (player.stunTime > 0) return 'MouthOh';
    if (this.celebrationTimer > 0 || this.mood === 'happy') return 'MouthOpen';
    if (this.mood === 'sad') return 'MouthSad';
    if (player.tackleTime > 0 || player.kickCharge !== null || this.kickTimer > 0) return 'MouthEffort';
    if (player.ultiPhase === 'windup') return 'MouthEffort';
    if (!player.onGround) return 'MouthOh';
    if (player.exhausted) return 'MouthOpen';
    if (player.sprinting) return 'MouthEffort';
    // A calm face now and then, between two smiles.
    return Math.sin(this.time * 0.5 + this.blinkSeed) > 0.35 ? 'MouthCalm' : 'MouthSmile';
  }

  /** Eyes that look, dart and blink, brows and a mouth that show the effort, the joy, the shame. */
  private updateFace(player: PlayerState, pace: number, dt: number): void {
    const knocked = player.stunTime > 0;
    this.blinkIn -= dt;
    // Now and then, two blinks in a row.
    if (this.blinkIn < -0.13) this.blinkIn = Math.random() < 0.25 ? 0.12 : 1.4 + Math.random() * 3.2;
    const blinking = this.blinkIn < 0;
    const effort =
      player.kickCharge !== null ||
      player.sprinting ||
      player.ultiPhase === 'windup' ||
      player.tackleTime > 0;
    const joy = this.celebrationTimer > 0 || this.mood === 'happy';
    const sad = this.mood === 'sad' && !joy;

    // The lids do the blinking: they slide over the eye.
    const lidTarget = blinking
      ? -1.5
      : knocked
        ? -0.75
        : effort
          ? -0.42
          : sad
            ? -0.55
            : joy
              ? 0.5
              : 0.22 + this.gaze.pitch * 0.5;
    for (const lid of this.lids) lid.rotation.z = damp(lid.rotation.z, lidTarget, blinking ? 55 : 22, dt);
    const open = joy ? 1.05 : knocked ? 0.8 : 1;
    for (const eye of this.eyes) eye.scale.y = damp(eye.scale.y, open, 25, dt);

    this.brows.forEach((brow, i) => {
      const side = i === 0 ? -1 : 1;
      const raise = knocked
        ? 0.035
        : joy
          ? 0.045
          : effort
            ? -0.032
            : sad
              ? 0.015
              : player.onGround
                ? Math.max(0, this.gaze.pitch) * 0.05
                : 0.045;
      // One brow higher than the other, wondering, now and then.
      const wonder = i === 0 && Math.sin(this.time * 0.37 + this.blinkSeed * 2) > 0.8 && !effort ? 0.025 : 0;
      brow.position.y = damp(brow.position.y, EYE.y + 0.145 + raise + wonder, 14, dt);
      brow.rotation.x = damp(brow.rotation.x, side * (effort ? -0.42 : knocked || sad ? 0.42 : 0.06), 14, dt);
    });

    this.dart.next -= dt;
    if (this.dart.next <= 0) {
      const wide = Math.random() < 0.3 ? 1 : 0.35;
      this.dart = {
        y: (Math.random() - 0.5) * 0.034 * wide,
        z: (Math.random() - 0.5) * 0.06 * wide,
        next: 0.35 + Math.random() * 1.7,
      };
    }
    this.pupils.forEach((pupil, i) => {
      let y = this.gaze.pitch * 0.075 + this.dart.y;
      let z = this.gaze.yaw * 0.05 + this.dart.z;
      if (knocked) {
        // Each eye rolls its own way.
        const turn = this.time * (i === 0 ? 11 : -13);
        y = Math.sin(turn) * 0.045;
        z = Math.cos(turn) * 0.04;
      }
      y = Math.max(-0.05, Math.min(0.05, y));
      z = Math.max(-0.045, Math.min(0.045, z));
      pupil.position.y = damp(pupil.position.y, y, 30, dt);
      pupil.position.z = damp(pupil.position.z, z, 30, dt);
      // Sliding on the surface of the eye.
      const { y: py, z: pz } = pupil.position;
      pupil.position.x = 0.076 * Math.sqrt(Math.max(0.3, 1 - (py / 0.125) ** 2 - (pz / 0.108) ** 2));
      pupil.rotation.set(0, -pz * 5, py * 4.5);
    });

    const mouth = this.expression(player);
    this.mouthAge += dt;
    // Held for a moment, so it never flickers from one to the other.
    if (mouth !== this.mouth && this.mouthAge > 0.16) {
      this.mouths.get(this.mouth)!.visible = false;
      this.mouth = mouth;
      this.mouthAge = 0;
      this.mouths.get(mouth)!.visible = true;
    }
    const shape = this.mouths.get(this.mouth)!;
    const pop = Math.min(1, this.mouthAge * 9);
    // Shouting or panting, the jaw moves.
    const talk =
      this.mouth === 'MouthOpen' ? 1 + Math.sin(this.time * (joy ? 17 : 11)) * 0.13 : 1 + pace * 0.03;
    const s = (0.55 + 0.45 * pop) * talk;
    // Scaled around the middle of the mouth, not the neck.
    shape.scale.set(1, s, 1);
    shape.position.y = MOUTH_HEIGHT * (1 - s);
  }

  /** The hair bounces with the body, and what hangs swings behind the moves like on a spring. */
  private updateHair(player: PlayerState, dt: number): void {
    const s = this.squash;
    this.hair.scale.set(1 - s * 0.12, 1 + s * 0.28 + Math.sin(this.walkPhase * 2) * 0.012, 1 - s * 0.12);
    this.hair.position.y = -0.3 * (this.hair.scale.y - 1);
    if (!this.tail) return;
    const forward = player.velocity.x * Math.cos(player.yaw) + player.velocity.z * Math.sin(player.yaw);
    const spring = this.tailSpring;
    const step = Math.min(dt, 1 / 30);
    const wantedZ =
      -Math.min(1, Math.max(-0.5, forward * 0.055)) + (player.onGround ? 0 : -player.velocity.y * 0.07);
    const wantedX =
      Math.max(-0.8, Math.min(0.8, this.turnRate * 0.09)) +
      Math.sin(this.walkPhase) * 0.14 * Math.min(1, Math.abs(forward) / 5);
    spring.vz += ((wantedZ - spring.z) * 95 - spring.vz * 7) * step;
    spring.vx += ((wantedX - spring.x) * 95 - spring.vx * 7) * step;
    spring.z += spring.vz * step;
    spring.x += spring.vx * step;
    this.tail.rotation.set(spring.x, 0, spring.z);
  }
}
