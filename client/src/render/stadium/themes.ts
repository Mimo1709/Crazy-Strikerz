import type { StadiumId } from '@crazy-strikerz/shared';

export type WeatherKind = 'petals' | 'sand' | 'rain' | 'snow';

/** Everything that gives a stadium its mood: sky, lights, ground colours, weather. */
export interface Theme {
  name: string;
  sky: { top: string; middle: string; horizon: string; sun: string; stars: number };
  /** The main light (the sun, or the floodlights at night). */
  sun: { color: string; intensity: number; position: [number, number, number] };
  hemisphere: { sky: string; ground: string; intensity: number };
  fog: { color: string; near: number; far: number };
  /** Strength of the light coming from the whole sky (reflections and soft shading). */
  ambient: number;
  exposure: number;
  pitch: { light: string; dark: string; line: string; style: 'grass' | 'sand' | 'court' | 'frost' };
  surround: string;
  board: string;
  boardTop: string;
  stand: string;
  roof: string;
  seats: [string, string];
  clouds: number;
  weather: { kind: WeatherKind; amount: number };
}

export const THEMES: Record<StadiumId, Theme> = {
  classic: {
    name: 'Stade classique',
    sky: { top: '#1470ec', middle: '#55b4ff', horizon: '#d5f1ff', sun: '#fff3c4', stars: 0 },
    sun: { color: '#fff0cf', intensity: 3.1, position: [22, 34, 16] },
    hemisphere: { sky: '#cfe9ff', ground: '#6a9a4c', intensity: 0.75 },
    fog: { color: '#c4e6ff', near: 110, far: 330 },
    ambient: 0.55,
    exposure: 1.0,
    pitch: { light: '#7ed63f', dark: '#5fc02f', line: '#ffffff', style: 'grass' },
    surround: '#74c043',
    board: '#2a2357',
    boardTop: '#ffcf3f',
    stand: '#dfe5f5',
    roof: '#3f6ff2',
    seats: ['#3d7bff', '#ff4d5e'],
    clouds: 9,
    weather: { kind: 'petals', amount: 90 },
  },
  beach: {
    name: 'Plage',
    sky: { top: '#0a7fe0', middle: '#3fc9f5', horizon: '#fff0cf', sun: '#fff0b0', stars: 0 },
    sun: { color: '#ffe2ad', intensity: 3.3, position: [-24, 30, 20] },
    hemisphere: { sky: '#c8f1ff', ground: '#e8c98a', intensity: 0.8 },
    fog: { color: '#d8f3f7', near: 110, far: 330 },
    ambient: 0.55,
    exposure: 1.02,
    pitch: { light: '#ffe6b0', dark: '#f8d796', line: '#2f7fd6', style: 'sand' },
    surround: '#ffe3ac',
    board: '#0f6f8f',
    boardTop: '#ff7f6b',
    stand: '#d9a066',
    roof: '#ff7f6b',
    seats: ['#2ec4b6', '#ffd166'],
    clouds: 6,
    weather: { kind: 'sand', amount: 260 },
  },
  rooftop: {
    name: 'Toit de nuit',
    sky: { top: '#0b0d2e', middle: '#2a1f63', horizon: '#b0508f', sun: '#e8ecff', stars: 1 },
    sun: { color: '#dfe6ff', intensity: 2.6, position: [14, 38, 18] },
    hemisphere: { sky: '#7f7be0', ground: '#5a3f74', intensity: 1.0 },
    fog: { color: '#4a2f72', near: 80, far: 300 },
    ambient: 0.5,
    exposure: 1.05,
    pitch: { light: '#2f5f9e', dark: '#2a558f', line: '#ffffff', style: 'court' },
    surround: '#4b4a63',
    board: '#17142f',
    boardTop: '#ff4fa3',
    stand: '#5b5f96',
    roof: '#3a2f7a',
    seats: ['#ff4fa3', '#38e1ff'],
    clouds: 0,
    weather: { kind: 'rain', amount: 420 },
  },
  snow: {
    name: 'Montagne enneigée',
    sky: { top: '#5b9be0', middle: '#a9d3f5', horizon: '#ffe9e0', sun: '#fff6e0', stars: 0 },
    sun: { color: '#ffe9d2', intensity: 2.7, position: [26, 26, -14] },
    hemisphere: { sky: '#d6e9ff', ground: '#c7d6ec', intensity: 0.85 },
    fog: { color: '#dfeaf6', near: 70, far: 270 },
    ambient: 0.5,
    exposure: 0.92,
    pitch: { light: '#e4f3ff', dark: '#c6e2fb', line: '#ff2f45', style: 'frost' },
    surround: '#eef5fd',
    board: '#7a2f3a',
    boardTop: '#ffffff',
    stand: '#b07c52',
    roof: '#c4474c',
    seats: ['#e2474b', '#2f9e8f'],
    clouds: 7,
    weather: { kind: 'snow', amount: 900 },
  },
};
