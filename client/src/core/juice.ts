/**
 * Game feel: every event fires one bundle of feedback sized by its tier, so the whole game stays proportional.
 * - Screen shake from a decaying "trauma" (shake = trauma²: light hits barely move, big ones punch), made of
 *   summed sines at unrelated rates (smooth, never a per-frame random buzz). It only moves the camera.
 * - Hit-stop: a few hundredths of a second where time almost stops on an impact. Only the newest stop restores
 *   time, and hits landing during a stop do not stack.
 * - A flash and an FOV kick for the big moments.
 * Everything decays in real time, so nothing stays stuck when time is slowed.
 */

export type Tier = 'small' | 'medium' | 'large';

/** Trauma lost per real second. */
export const TRAUMA_DECAY = 1.3;

const TIERS: Record<Tier, { trauma: number; stop: number; flash: number; fov: number }> = {
  small: { trauma: 0.15, stop: 0, flash: 0, fov: 0 },
  medium: { trauma: 0.4, stop: 0.05, flash: 0, fov: 2 },
  large: { trauma: 0.75, stop: 0.1, flash: 0.35, fov: 4 },
};

/** Time scale during a hit-stop: almost frozen, not quite, so it reads as a "crunch" and not as lag. */
const STOP_SCALE = 0.05;
/** Bright flashes stay under 3 per second (WCAG 2.3.1). */
const FLASH_COOLDOWN = 0.4;

const MAX_OFFSET = { x: 0.35, y: 0.25 };
const MAX_ROLL = 0.035;

export class Juice {
  trauma = 0;
  /** Accessibility settings: 0..1 shake, and fewer bright flashes. */
  shakeStrength = 1;
  reduceFlashes = false;
  /** Camera offset of this frame, in metres and radians (visual only). */
  offset = { x: 0, y: 0, roll: 0 };
  /** 0..1, the white flash over the screen. */
  flash = 0;
  /** Degrees added to the field of view (a zoom-out kick on big hits). */
  fovKick = 0;
  private stopLeft = 0;
  private flashCooldown = 0;
  private t = 0;

  /** Game time runs this much slower than real time (1 = normal). */
  get timeScale(): number {
    return this.stopLeft > 0 ? STOP_SCALE : 1;
  }

  feedback(tier: Tier): void {
    const { trauma, stop, flash, fov } = TIERS[tier];
    this.trauma = Math.min(1, this.trauma + trauma);
    // One stop per impact: a hit landing during a stop does not make it longer.
    if (stop > 0 && this.stopLeft === 0) this.stopLeft = stop;
    if (flash > 0 && this.flashCooldown === 0 && !this.reduceFlashes) {
      this.flash = flash;
      this.flashCooldown = FLASH_COOLDOWN;
    }
    this.fovKick = Math.max(this.fovKick, fov);
  }

  /** Just shake (an explosion far away, a goal post): no stop, no flash. */
  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** `realDt`: real seconds since last frame (not slowed by the hit-stop). */
  update(realDt: number): void {
    this.stopLeft = Math.max(0, this.stopLeft - realDt);
    this.flashCooldown = Math.max(0, this.flashCooldown - realDt);
    this.flash = Math.max(0, this.flash - realDt * 3);
    this.fovKick = Math.max(0, this.fovKick - realDt * 18);
    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY * realDt);
    if (this.trauma === 0) {
      this.offset = { x: 0, y: 0, roll: 0 };
      return;
    }
    this.t += realDt * 30;
    const shake = this.trauma * this.trauma * this.shakeStrength;
    this.offset = {
      x: MAX_OFFSET.x * shake * Math.sin(this.t * 1.7),
      y: MAX_OFFSET.y * shake * Math.sin(this.t * 2.3),
      roll: MAX_ROLL * shake * Math.sin(this.t * 1.1),
    };
  }
}
