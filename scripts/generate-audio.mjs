/**
 * Generates the recorded sounds of the game (music and crowd) into client/public/audio, as WAV files.
 * Everything is composed and synthesised here, sample by sample: no audio file to download, no licence.
 * Run again after changing a sound: `node scripts/generate-audio.mjs`.
 *
 * Style: goofy arcade football, not realistic. Square-wave leads, bouncy bass, a cartoon crowd.
 */
/* global console -- a Node script run by hand: it prints what it wrote. */
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 32000;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'client', 'public', 'audio');

// ── Tools ────────────────────────────────────────────────────────────────────

/** A seeded random generator: the same sounds every time the script runs. */
let seed = 1;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const noise = () => random() * 2 - 1;

const midi = (note) => 440 * 2 ** ((note - 69) / 12);
const NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "C4", "F#3", "Bb4" → MIDI number. */
const note = (name) => {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  return 12 * (Number(m[3]) + 1) + NOTES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};

const square = (phase, duty = 0.5) => (phase % 1 < duty ? 1 : -1);
const triangle = (phase) => 1 - 4 * Math.abs((phase % 1) - 0.5);
const saw = (phase) => 2 * (phase % 1) - 1;

/** A track of `seconds`, plus a tail that is folded back onto the start so the loop is seamless. */
const track = (seconds, tail = 1.5) => ({
  length: Math.round(seconds * RATE),
  data: new Float32Array(Math.round((seconds + tail) * RATE)),
});

/** Adds a sound starting at `start` seconds: `fn(t)` gives the sample `t` seconds after its start. */
const add = (tr, start, duration, fn, gain = 1) => {
  const from = Math.round(start * RATE);
  const count = Math.round(duration * RATE);
  for (let i = 0; i < count && from + i < tr.data.length; i++) tr.data[from + i] += fn(i / RATE) * gain;
};

/** Folds the tail onto the beginning (a loop), or just cuts it (a one-shot). */
const finish = (tr, loop) => {
  const out = tr.data.slice(0, tr.length);
  if (loop) for (let i = tr.length; i < tr.data.length; i++) out[i - tr.length] += tr.data[i];
  return out;
};

/** A one-pole low-pass, in place. */
const lowpass = (data, cutoff) => {
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / RATE);
  let y = 0;
  for (let i = 0; i < data.length; i++) data[i] = y += a * (data[i] - y);
  return data;
};

/** A resonant band-pass (biquad), for the "vowels" of the crowd. */
const bandpass = (data, freq, q) => {
  const w = (2 * Math.PI * freq) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const b0 = alpha / (1 + alpha);
  const a1 = (-2 * Math.cos(w)) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2;
    out[i] = y;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
  }
  return out;
};

/** Attack then exponential decay. */
const env = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

const normalize = (data, peak = 0.85) => {
  let max = 0;
  for (const v of data) max = Math.max(max, Math.abs(v));
  for (let i = 0; i < data.length; i++) data[i] = (data[i] / (max || 1)) * peak;
  return data;
};

const writeWav = (name, data) => {
  const buffer = Buffer.alloc(44 + data.length * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + data.length * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(RATE, 24);
  buffer.writeUInt32LE(RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(data.length * 2, 40);
  data.forEach((v, i) => buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  writeFileSync(join(OUT, name), buffer);
  console.log(`${name}: ${(data.length / RATE).toFixed(1)} s, ${Math.round(buffer.length / 1024)} kB`);
};

// ── Instruments ──────────────────────────────────────────────────────────────

const kick = (t) =>
  Math.sin(2 * Math.PI * (45 * t + (105 / 18) * (1 - Math.exp(-18 * t)))) * env(t, 0.002, 0.16);
const snare = (t) => (noise() * 0.8 + Math.sin(2 * Math.PI * 190 * t) * 0.5) * env(t, 0.001, 0.09);
const clap = (t) => noise() * (env(t, 0.001, 0.012) * 0.6 + env(Math.max(0, t - 0.012), 0.001, 0.08));
let lastNoise = 0;
const hat = (t) => {
  // The difference of two noise samples: only the highs remain.
  const n = noise();
  const v = n - lastNoise;
  lastNoise = n;
  return v * env(t, 0.001, 0.025);
};
/** A cowbell "tonk": two detuned squares, very goofy. */
const cowbell = (t) => (square(587 * t) + square(845 * t)) * 0.5 * env(t, 0.001, 0.07);

/** A bouncy bass: a pulse wave with a little "plop" of pitch at the start. */
const bass = (freq) => (t) => {
  const bend = 1 + 0.25 * Math.exp(-t * 40);
  return (square(freq * bend * t, 0.35) * 0.6 + triangle(freq * t) * 0.6) * env(t, 0.004, 0.22);
};

/** The lead: a square wave with vibrato coming in, like an old console. */
const lead = (freq, length) => (t) => {
  const vibrato = 1 + 0.006 * Math.sin(2 * Math.PI * 6 * t) * Math.min(1, t * 4);
  const release = t > length ? Math.exp(-(t - length) / 0.05) : 1;
  return square(freq * vibrato * t, 0.25) * env(t, 0.005, 0.6) * release;
};

/** A soft chord pad: detuned triangles, slow attack. */
const pad = (freqs, length) => (t) => {
  const level = Math.min(1, t / 0.15) * (t > length ? Math.exp(-(t - length) / 0.2) : 1);
  return freqs.reduce((s, f) => s + triangle(f * t) + triangle(f * 1.004 * t) * 0.6, 0) * level * 0.25;
};

/** A party trumpet: a bright saw with a quick swell. */
const trumpet = (freq, length) => (t) => {
  const level = Math.min(1, t / 0.02) * (t > length ? Math.exp(-(t - length) / 0.06) : 1);
  const vib = 1 + 0.01 * Math.sin(2 * Math.PI * 5.5 * t);
  return (saw(freq * vib * t) * 0.6 + square(freq * vib * t, 0.4) * 0.3) * level;
};

/** The air horn of a supporter: two buzzy saws a tritone apart, with a stutter. */
const airHorn = (length) => (t) => {
  const level = Math.min(1, t / 0.01) * (t > length ? Math.exp(-(t - length) / 0.03) : 1);
  return (saw(233 * t) + saw(329.6 * t) * 0.8 + saw(466 * t) * 0.4) * level * 0.5;
};

// ── Songs ────────────────────────────────────────────────────────────────────

/**
 * Lays out a song: `bars` of 4 beats at `bpm` with a swing. `beat(bar, b)` is called for each beat to add sounds.
 * Returns the seconds of a beat and a function giving the start time of a beat (swung 8ths).
 */
const grid = (bpm, swing = 0.08) => {
  const beat = 60 / bpm;
  const at = (bar, b, eighth = 0) => (bar * 4 + b) * beat + eighth * beat * (0.5 + swing);
  return { beat, at };
};

/** Menu: a sunny, bouncy theme at 124 BPM — I vi IV V in C, a hooky square-wave melody, cowbell on top. */
const menuMusic = () => {
  const bpm = 124;
  const { beat, at } = grid(bpm);
  const bars = 8;
  const tr = track(bars * 4 * beat);
  const chords = [
    ['C3', ['C4', 'E4', 'G4']],
    ['A2', ['A3', 'C4', 'E4']],
    ['F2', ['F3', 'A3', 'C4']],
    ['G2', ['G3', 'B3', 'D4']],
  ];
  // The melody: [bar, beat, eighth, note, length in beats]. Two phrases, the second one answering the first.
  const melody = [
    [0, 0, 0, 'E5', 0.5],
    [0, 0, 1, 'G5', 0.5],
    [0, 1, 0, 'C6', 1],
    [0, 2, 1, 'B5', 0.5],
    [0, 3, 0, 'G5', 1],
    [1, 0, 0, 'A5', 0.5],
    [1, 0, 1, 'G5', 0.5],
    [1, 1, 0, 'E5', 1],
    [1, 2, 1, 'C5', 0.5],
    [1, 3, 0, 'E5', 1],
    [2, 0, 0, 'F5', 0.5],
    [2, 0, 1, 'A5', 0.5],
    [2, 1, 0, 'C6', 0.5],
    [2, 1, 1, 'A5', 0.5],
    [2, 2, 0, 'F5', 1],
    [3, 0, 0, 'G5', 0.5],
    [3, 0, 1, 'B5', 0.5],
    [3, 1, 0, 'D6', 1.5],
    [3, 3, 0, 'B5', 0.5],
    [3, 3, 1, 'G5', 0.5],
    [4, 0, 0, 'E5', 0.5],
    [4, 0, 1, 'G5', 0.5],
    [4, 1, 0, 'C6', 1],
    [4, 2, 1, 'D6', 0.5],
    [4, 3, 0, 'E6', 1],
    [5, 0, 0, 'C6', 0.5],
    [5, 0, 1, 'A5', 0.5],
    [5, 1, 0, 'E5', 1],
    [5, 2, 1, 'G5', 0.5],
    [5, 3, 0, 'A5', 1],
    [6, 0, 0, 'F5', 0.5],
    [6, 0, 1, 'G5', 0.5],
    [6, 1, 0, 'A5', 0.5],
    [6, 1, 1, 'C6', 0.5],
    [6, 2, 0, 'D6', 1],
    [7, 0, 0, 'B5', 0.5],
    [7, 0, 1, 'D6', 0.5],
    [7, 1, 0, 'G6', 0.5],
    [7, 1, 1, 'D6', 0.5],
    [7, 2, 0, 'C6', 2],
  ];
  for (let bar = 0; bar < bars; bar++) {
    const [root, chord] = chords[bar % 4];
    const rootFreq = midi(note(root));
    add(
      tr,
      at(bar, 0),
      4 * beat + 0.3,
      pad(
        chord.map((n) => midi(note(n))),
        4 * beat,
      ),
      0.35,
    );
    for (let b = 0; b < 4; b++) {
      // Drums: four on the floor, snare and clap on 2 and 4, swung hats, cowbell on the off-beats.
      add(tr, at(bar, b), 0.4, kick, 0.9);
      if (b % 2 === 1) {
        add(tr, at(bar, b), 0.3, snare, 0.45);
        add(tr, at(bar, b), 0.3, clap, 0.35);
      }
      add(tr, at(bar, b, 1), 0.08, hat, 0.35);
      add(tr, at(bar, b), 0.08, hat, 0.2);
      if (b === 3 || (bar % 2 === 1 && b === 1)) add(tr, at(bar, b, 1), 0.15, cowbell, 0.12);
      // Bass: root on the beat, octave up on the off-beat — it bounces.
      add(tr, at(bar, b), 0.3, bass(rootFreq), 0.55);
      add(tr, at(bar, b, 1), 0.25, bass(rootFreq * 2), 0.35);
    }
  }
  for (const [bar, b, eighth, n, length] of melody)
    add(tr, at(bar, b, eighth), length * beat + 0.2, lead(midi(note(n)), length * beat * 0.85), 0.22);
  const data = finish(tr, true);
  return normalize(lowpass(data, 9000), 0.8);
};

/**
 * Match: a laid-back groove at 104 BPM that stays under the crowd — no melody, just drums, a walking bass,
 * soft chords and a few blips. ii V I vi in F.
 */
const matchMusic = () => {
  const bpm = 104;
  const { beat, at } = grid(bpm, 0.12);
  const bars = 8;
  const tr = track(bars * 4 * beat);
  const chords = [
    [
      ['G2', 'A2', 'Bb2', 'B2'],
      ['G3', 'Bb3', 'D4', 'F4'],
    ],
    [
      ['C3', 'Bb2', 'A2', 'G2'],
      ['C4', 'E4', 'G4', 'Bb4'],
    ],
    [
      ['F2', 'A2', 'C3', 'E3'],
      ['F3', 'A3', 'C4', 'E4'],
    ],
    [
      ['D3', 'C3', 'A2', 'F2'],
      ['D4', 'F4', 'A4', 'C5'],
    ],
  ];
  for (let bar = 0; bar < bars; bar++) {
    const [walk, chord] = chords[bar % 4];
    add(
      tr,
      at(bar, 0),
      4 * beat + 0.3,
      pad(
        chord.map((n) => midi(note(n))),
        4 * beat,
      ),
      0.3,
    );
    for (let b = 0; b < 4; b++) {
      if (b === 0 || b === 2 || (b === 3 && bar % 2)) add(tr, at(bar, b, b === 3 ? 1 : 0), 0.4, kick, 0.8);
      if (b % 2 === 1) add(tr, at(bar, b), 0.3, clap, 0.3);
      add(tr, at(bar, b, 1), 0.08, hat, 0.25);
      add(tr, at(bar, b), 0.3, bass(midi(note(walk[b]))), 0.6);
    }
    // A few blips answering each other, every other bar.
    if (bar % 2 === 1)
      for (const [b, e, n] of [
        [2, 1, chord[2]],
        [3, 0, chord[3]],
        [3, 1, chord[1]],
      ])
        add(tr, at(bar, b, e), 0.3, lead(midi(note(n)) * 2, 0.08), 0.08);
  }
  const data = finish(tr, true);
  return normalize(lowpass(data, 6000), 0.7);
};

// ── Crowd ────────────────────────────────────────────────────────────────────

/**
 * The stadium crowd: no voice, just a big warm "hubbub" — noise shaped by a few vowel-like bands that swell and
 * sway slowly, like thousands of people talking at once far away. Looped seamlessly (40 s).
 */
const crowd = () => {
  const seconds = 40;
  const tail = 3;
  const n = Math.round((seconds + tail) * RATE);
  const source = new Float32Array(n).map(() => noise());
  const out = new Float32Array(n);
  // Formant-like bands (an "aah"/"ooh" murmur), each swaying at its own slow pace.
  const bands = [
    [320, 2.5, 1, 0.07],
    [650, 3, 0.8, 0.05],
    [1100, 4, 0.45, 0.09],
    [2400, 5, 0.18, 0.11],
  ];
  for (const [freq, q, gain, sway] of bands) {
    const band = bandpass(source, freq, q);
    const phase = random() * 6.28;
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      out[i] += band[i] * gain * (0.75 + 0.25 * Math.sin(2 * Math.PI * sway * t + phase));
    }
  }
  // Waves of excitement now and then: the whole crowd swells for a few seconds.
  for (const [at, length, height] of [
    [6, 4, 0.5],
    [17, 3, 0.35],
    [27, 5, 0.6],
    [36, 3, 0.3],
  ])
    for (let i = Math.round(at * RATE); i < Math.round((at + length) * RATE) && i < n; i++) {
      const t = (i / RATE - at) / length;
      out[i] *= 1 + height * Math.sin(Math.PI * t) ** 2;
    }
  // Seamless loop: the tail fades into the start.
  const length = seconds * RATE;
  const fade = tail * RATE;
  const loop = out.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    loop[i] = loop[i] * k + out[length + i] * (1 - k);
  }
  return normalize(lowpass(loop, 5000), 0.75);
};

/**
 * A goal: the crowd explodes into a roar, a party trumpet plays a little fanfare and a supporter's air horn honks
 * three times. Cartoonish on purpose. One shot, about 5 s.
 */
const goalCheer = () => {
  const seconds = 5;
  const tr = track(seconds, 0);
  const n = tr.data.length;
  const source = new Float32Array(n).map(() => noise());
  const roar = new Float32Array(n);
  for (const [freq, q, gain] of [
    [450, 2, 1],
    [900, 2.5, 0.8],
    [1800, 3, 0.5],
    [3200, 4, 0.25],
  ]) {
    const band = bandpass(source, freq, q);
    for (let i = 0; i < n; i++) roar[i] += band[i] * gain;
  }
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    // Bursts in 0.15 s, holds, then dies down.
    const level = Math.min(1, t / 0.15) * (t < 1.8 ? 1 : Math.exp(-(t - 1.8) / 1.1));
    // A cartoon "woo" wobble on top.
    tr.data[i] += roar[i] * level * (1 + 0.25 * Math.sin(2 * Math.PI * 3.2 * t)) * 1.4;
  }
  // Fanfare: G C E G… C!
  for (const [start, n, length] of [
    [0.25, 'G4', 0.1],
    [0.38, 'C5', 0.1],
    [0.51, 'E5', 0.1],
    [0.64, 'G5', 0.22],
    [0.9, 'E5', 0.1],
    [1.02, 'G5', 0.1],
    [1.14, 'C6', 0.55],
  ])
    add(tr, start, length + 0.3, trumpet(midi(note(n)), length), 0.25);
  // The air horn: honk, honk, hooonk.
  for (const [start, length] of [
    [1.9, 0.18],
    [2.2, 0.18],
    [2.5, 0.7],
  ])
    add(tr, start, length + 0.1, airHorn(length), 0.3);
  return normalize(lowpass(finish(tr, false), 8000), 0.85);
};

mkdirSync(OUT, { recursive: true });
writeWav('music-menu.wav', menuMusic());
writeWav('music-match.wav', matchMusic());
writeWav('stadium-crowd.wav', crowd());
writeWav('goal-cheer.wav', goalCheer());
