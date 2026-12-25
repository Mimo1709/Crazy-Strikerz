/**
 * The longer sounds of the game (files in client/public/audio, made by scripts/generate-audio.mjs): the crowd
 * in a loop, its roar on a goal, and the music of the menus and of the matches.
 * A missing file is simply silent, so the game works without them.
 */
export const AUDIO_FILES = {
  crowd: 'audio/stadium-crowd.wav',
  cheer: 'audio/goal-cheer.wav',
  menuMusic: 'audio/music-menu.wav',
  matchMusic: 'audio/music-match.wav',
} as const;

type Track = keyof typeof AUDIO_FILES;

/** Where the player is: the menus have the music up front, a match has the crowd up front. */
export type Scene = 'menu' | 'match';

/** Crowd and music volumes in each scene (before the volumes of the settings). */
const MIX: Record<Scene, { crowd: number; menuMusic: number; matchMusic: number }> = {
  menu: { crowd: 0.12, menuMusic: 0.9, matchMusic: 0 },
  match: { crowd: 0.55, menuMusic: 0, matchMusic: 0.22 },
};

const FADE = 1.2;

export class Ambience {
  private readonly buffers = new Map<Track, AudioBuffer>();
  private readonly loops = new Map<Track, GainNode>();
  private readonly music: GainNode;
  private readonly sources = new Map<Track, AudioBufferSourceNode>();
  private scene: Scene = 'menu';
  private tension = 0;
  /** Until then (audio time), a roar or a murmur has the crowd's volume in hand. */
  private busyUntil = 0;

  constructor(
    private readonly ctx: AudioContext,
    /** The sound effects bus: the crowd goes there, the music has its own volume. */
    private readonly effects: AudioNode,
    musicVolume: number,
  ) {
    this.music = ctx.createGain();
    this.music.gain.value = musicVolume;
    this.music.connect(ctx.destination);
    void this.load();
  }

  setMusicVolume(volume: number): void {
    this.music.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
  }

  /** Crossfades crowd and music to the mix of the scene. */
  setScene(scene: Scene): void {
    if (scene === this.scene) return;
    this.scene = scene;
    this.applyMix();
  }

  /**
   * 0..1: how exciting the match is. The crowd swells, the music comes forward and speeds up a little (the pitch goes
   * up with it, like the last lap of a race).
   */
  setTension(amount: number): void {
    const wanted = this.scene === 'match' ? Math.round(Math.max(0, Math.min(1, amount)) * 20) / 20 : 0;
    if (wanted === this.tension) return;
    this.tension = wanted;
    const now = this.ctx.currentTime;
    this.sources.get('matchMusic')?.playbackRate.setTargetAtTime(1 + wanted * 0.09, now, 0.8);
    if (this.scene !== 'match') return;
    this.loops.get('matchMusic')?.gain.setTargetAtTime(MIX.match.matchMusic * (1 + wanted * 0.9), now, 0.5);
    if (now > this.busyUntil) this.loops.get('crowd')?.gain.setTargetAtTime(this.crowdLevel, now, 0.35);
  }

  /** The volume the crowd goes back to after a big moment. */
  private get crowdLevel(): number {
    return Math.min(1, MIX[this.scene].crowd * (0.75 + this.tension * 0.85));
  }

  /** The crowd stands up: a roar on top of the loop, which swells for a few seconds. */
  roar(): void {
    const crowd = this.loops.get('crowd');
    const now = this.ctx.currentTime;
    if (crowd) {
      const base = this.crowdLevel;
      this.busyUntil = now + 5;
      crowd.gain.cancelScheduledValues(now);
      crowd.gain.setValueAtTime(crowd.gain.value, now);
      crowd.gain.linearRampToValueAtTime(Math.min(1, base * 1.8), now + 0.4);
      crowd.gain.linearRampToValueAtTime(base, now + 5);
    }
    this.play('cheer', 0.9);
  }

  /** A short "ooh" of the crowd (a shot on the post, an ulti going off): the loop swells a little. */
  murmur(amount = 1.3): void {
    const crowd = this.loops.get('crowd');
    if (!crowd) return;
    const now = this.ctx.currentTime;
    const base = this.crowdLevel;
    this.busyUntil = now + 2.5;
    crowd.gain.cancelScheduledValues(now);
    crowd.gain.setValueAtTime(crowd.gain.value, now);
    crowd.gain.linearRampToValueAtTime(Math.min(1, base * amount), now + 0.3);
    crowd.gain.linearRampToValueAtTime(base, now + 2.5);
  }

  private async load(): Promise<void> {
    await Promise.all(
      (Object.keys(AUDIO_FILES) as Track[]).map(async (track) => {
        try {
          const response = await fetch(`${import.meta.env.BASE_URL}${AUDIO_FILES[track]}`);
          if (!response.ok) return;
          this.buffers.set(track, await this.ctx.decodeAudioData(await response.arrayBuffer()));
        } catch {
          // No file (or one the browser cannot read): that sound stays silent.
        }
      }),
    );
    for (const track of ['crowd', 'menuMusic', 'matchMusic'] as const) this.startLoop(track);
    this.applyMix();
  }

  private startLoop(track: Track): void {
    const buffer = this.buffers.get(track);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(track === 'crowd' ? this.effects : this.music);
    source.start();
    this.sources.set(track, source);
    this.loops.set(track, gain);
  }

  private applyMix(): void {
    const now = this.ctx.currentTime;
    const mix = MIX[this.scene];
    for (const [track, gain] of this.loops) {
      const target = mix[track as keyof typeof mix] ?? 0;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(target, now + FADE);
    }
  }

  private play(track: Track, volume: number): void {
    const buffer = this.buffers.get(track);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.effects);
    source.start();
  }
}
