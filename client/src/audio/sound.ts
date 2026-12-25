import type { ItemKind } from '@crazy-strikerz/shared';
import { Ambience, type Scene } from './ambience.ts';

/**
 * The sound effects are synthesised with the Web Audio API: no audio file, no licence to track.
 * The crowd and the music are recorded files, played by `Ambience`.
 * Browsers only allow audio after a user gesture, so `unlock()` is called on the first click.
 */
export class SoundBoard {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private ambience: Ambience | null = null;
  private volume = 0.6;
  private musicVolume = 0.5;
  private scene: Scene = 'menu';

  /** 0..1, from the settings screen. */
  setVolume(volume: number): void {
    this.volume = volume;
    if (this.ctx) this.master.gain.value = volume;
  }

  /** 0..1, from the settings screen: the music has its own volume. */
  setMusicVolume(volume: number): void {
    this.musicVolume = volume;
    this.ambience?.setMusicVolume(volume);
  }

  /** Menus or match: the mix of crowd and music follows. */
  setScene(scene: Scene): void {
    this.scene = scene;
    this.ambience?.setScene(scene);
  }

  /** The crowd reacts to a big moment (an ulti, a shot on the post). */
  ooh(): void {
    this.ambience?.murmur();
  }

  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);

    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.ambience = new Ambience(this.ctx, this.master, this.musicVolume);
    this.ambience.setScene(this.scene);
  }

  kick(power: number): void {
    this.thump(150, 45, 0.35 + power * 0.5, 0.16);
    this.noiseBurst(1500, 0.05, 0.25 + power * 0.25);
  }

  /** A lighter "tok" than a kick. */
  header(power: number): void {
    this.thump(320, 140, 0.25 + power * 0.25, 0.09);
  }

  /** The swoosh of a sliding tackle on the grass. */
  tackle(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2500, ctx.currentTime + 0.3);
    source.connect(filter).connect(this.envelope(0.35, 0.02, 0.3));
    source.start();
    source.stop(ctx.currentTime + 0.4);
  }

  /** Cartoon "boiing" of a player knocked down. */
  stun(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.45);
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 18;
    const depth = ctx.createGain();
    depth.gain.value = 40;
    wobble.connect(depth).connect(osc.frequency);
    osc.connect(this.envelope(0.3, 0.01, 0.5));
    osc.start();
    wobble.start();
    osc.stop(now + 0.55);
    wobble.stop(now + 0.55);
  }

  bounce(speed: number): void {
    this.thump(110, 60, Math.min(0.35, speed * 0.03), 0.1);
  }

  /** The metallic "doiinng" of the post. */
  post(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const [frequency, volume] of [
      [520, 0.35],
      [1310, 0.18],
      [2240, 0.08],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.frequency.value = frequency;
      osc.connect(this.envelope(volume, 0.005, 0.9));
      osc.start();
      osc.stop(ctx.currentTime + 1);
    }
  }

  beep(high = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = high ? 990 : 660;
    osc.connect(this.envelope(0.25, 0.005, 0.15));
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  }

  /** Referee whistle: one blow for the kick-off, a long one for a goal, three for the end. */
  whistle(kind: 'kickoff' | 'goal' | 'end'): void {
    const blows = { kickoff: [0.45], goal: [1], end: [0.3, 0.3, 1.1] }[kind];
    let start = 0;
    for (const duration of blows) {
      this.blow(start, duration);
      start += duration + 0.12;
    }
  }

  /** The 0.5 s warning of an ulti: a rising whoosh everybody hears. */
  ultiWindup(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(900, now + 0.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    osc.connect(filter).connect(this.envelope(0.18, 0.05, 0.5));
    osc.start();
    osc.stop(now + 0.6);
  }

  /** The effect of an ulti starts. */
  ulti(kind: 'fire-shot' | 'flash-dribble' | 'wall' | 'freeze'): void {
    if (kind === 'fire-shot') this.noiseBurst(900, 0.5, 0.35);
    if (kind === 'flash-dribble') this.thump(1400, 300, 0.2, 0.25);
    if (kind === 'wall') {
      this.thump(90, 40, 0.5, 0.4);
      this.noiseBurst(400, 0.3, 0.25);
    }
    if (kind === 'freeze') this.thump(2200, 1200, 0.15, 0.3);
  }

  /** The howling wind of a Gel's blizzard, for its whole duration. */
  blizzard(seconds: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3;
    // The wind rises and falls.
    filter.frequency.setValueAtTime(400, now);
    for (let t = 0.5; t < seconds; t += 0.7)
      filter.frequency.linearRampToValueAtTime(t % 1.4 < 0.7 ? 900 : 450, now + t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.35, now + 0.4);
    gain.gain.setValueAtTime(0.35, now + seconds - 0.6);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    source.stop(now + seconds);
  }

  /** 0..1: how exciting the match is; the crowd gets louder and the music faster. */
  setTension(amount: number): void {
    this.ambience?.setTension(amount);
  }

  /** A box opens: a run of bells going up. */
  itemPickup(): void {
    [784, 988, 1175, 1568].forEach((note, i) => setTimeout(() => this.thump(note, note, 0.14, 0.16), i * 55));
  }

  /** Each item has its own sound. */
  item(kind: ItemKind): void {
    switch (kind) {
      case 'turbo':
        this.noiseBurst(2600, 0.7, 0.35);
        this.thump(90, 420, 0.35, 0.6);
        break;
      case 'magnet':
        for (let i = 0; i < 4; i++)
          setTimeout(() => this.thump(220 + i * 40, 520 + i * 40, 0.16, 0.18), i * 130);
        break;
      case 'bolt':
        this.noiseBurst(7000, 0.12, 0.5);
        this.thump(1800, 60, 0.4, 0.3);
        setTimeout(() => this.noiseBurst(320, 0.9, 0.5), 90);
        break;
      case 'ice':
        [2637, 2093, 3136, 2349].forEach((note, i) =>
          setTimeout(() => this.thump(note, note * 0.98, 0.1, 0.22), i * 45),
        );
        this.noiseBurst(5200, 0.35, 0.14);
        break;
      case 'banana':
        this.thump(520, 260, 0.2, 0.14);
        break;
    }
  }

  /** Slipping on a banana peel: a slide whistle going down. */
  slip(): void {
    this.thump(1500, 260, 0.28, 0.5);
  }

  /** The menus: a soft tick on every button passed over, a bright pop on a choice, a lower one to go back. */
  ui(kind: 'move' | 'select' | 'back' | 'start'): void {
    if (kind === 'move') this.thump(1250, 1450, 0.05, 0.045);
    else if (kind === 'select') {
      this.thump(720, 1080, 0.13, 0.07);
      setTimeout(() => this.thump(1440, 1440, 0.09, 0.09), 55);
    } else if (kind === 'back') {
      this.thump(760, 620, 0.12, 0.07);
      setTimeout(() => this.thump(480, 440, 0.1, 0.09), 55);
    } else
      [784, 988, 1175, 1568].forEach((note, i) =>
        setTimeout(() => this.thump(note, note, 0.15, 0.14), i * 65),
      );
  }

  /** The replay starts: a whoosh. */
  replay(): void {
    this.noiseBurst(1700, 0.4, 0.22);
    this.thump(240, 700, 0.14, 0.3);
  }

  /** Two notes going up: your ulti is ready. */
  gaugeFull(): void {
    this.thump(660, 660, 0.18, 0.12);
    setTimeout(() => this.thump(990, 990, 0.18, 0.18), 120);
  }

  /** Two notes going down: the ulti was cancelled by a tackle. */
  ultiCancel(): void {
    this.thump(500, 500, 0.15, 0.12);
    setTimeout(() => this.thump(330, 300, 0.15, 0.2), 120);
  }

  /** The crowd roars for a few seconds. */
  cheer(): void {
    this.ambience?.roar();
  }

  private blow(delay: number, duration: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.frequency.value = 2900;
    const trill = ctx.createOscillator();
    trill.frequency.value = 32;
    const trillDepth = ctx.createGain();
    trillDepth.gain.value = 140;
    trill.connect(trillDepth).connect(osc.frequency);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.18, start + 0.02);
    gain.gain.setValueAtTime(0.18, start + duration - 0.05);
    gain.gain.linearRampToValueAtTime(0, start + duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    trill.start(start);
    osc.stop(start + duration);
    trill.stop(start + duration);
  }

  private thump(from: number, to: number, volume: number, duration: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(from, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + duration);
    osc.connect(this.envelope(volume, 0.003, duration));
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.05);
  }

  private noiseBurst(cutoff: number, duration: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    source.connect(filter).connect(this.envelope(volume, 0.002, duration));
    source.start();
    source.stop(ctx.currentTime + duration + 0.05);
  }

  /** A gain node that fades in quickly then fades out, connected to the output. */
  private envelope(volume: number, attack: number, release: number): GainNode {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + attack + release);
    gain.connect(this.master);
    return gain;
  }
}
