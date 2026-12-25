import type { Quality } from './settings.ts';

/** Slower than this (ms per image on average), the picture is drawn with fewer pixels. */
const TOO_SLOW = 19;
/** As fast as a 60 Hz screen allows: there may be room for more pixels. */
const FAST = 17.2;
/** Never lower than this: blurry for little gain. The high quality starts with more pixels, so it can lose more. */
const MIN_SCALE: Record<Quality, number> = { low: 0.85, medium: 0.75, high: 0.55 };
/** Images per measure: about half a second. */
const WINDOW = 32;
/** A longer image is a hitch (a tab in the background, a loading), not a slow computer. */
const HITCH = 300;

/**
 * Keeps the game smooth on any computer: when the images take too long, the resolution goes down a little, and it
 * comes back up when there is room. A step up that turned out too slow is not tried again for a while.
 */
export class ResolutionGovernor {
  scale = 1;
  private min = MIN_SCALE.medium;
  private total = 0;
  private count = 0;
  private fastFor = 0;
  /** Seconds of ease before trying more pixels; grows each time it fails. */
  private patience = 4;
  private justRaised = false;

  /** Call once per image with its duration (ms). True when the scale changed. */
  update(ms: number): boolean {
    if (ms > HITCH || ms <= 0) return false;
    this.total += ms;
    this.count += 1;
    if (this.count < WINDOW) return false;
    const average = this.total / this.count;
    const seconds = this.total / 1000;
    this.total = 0;
    this.count = 0;

    if (average > TOO_SLOW && this.scale > this.min) {
      if (this.justRaised) this.patience = Math.min(120, this.patience * 3);
      this.justRaised = false;
      this.fastFor = 0;
      // The cost follows the number of pixels, the square of the scale.
      const wanted = this.scale * Math.sqrt(16.5 / average);
      this.scale = Math.max(this.min, Math.min(this.scale - 0.05, Math.max(wanted, this.scale - 0.2)));
      return true;
    }
    this.fastFor = average < FAST ? this.fastFor + seconds : 0;
    if (this.fastFor > this.patience && this.scale < 1) {
      this.fastFor = 0;
      this.justRaised = true;
      this.scale = Math.min(1, this.scale + 0.08);
      return true;
    }
    return false;
  }

  reset(quality: Quality): void {
    this.min = MIN_SCALE[quality];
    this.scale = 1;
    this.total = this.count = this.fastFor = 0;
    this.patience = 4;
    this.justRaised = false;
  }
}
