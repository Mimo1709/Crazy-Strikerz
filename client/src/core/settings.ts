import {
  toKitId,
  toStadiumId,
  ULTI_KINDS,
  type KitId,
  type StadiumId,
  type UltiKind,
} from '@crazy-strikerz/shared';
import { completeBindings, DEFAULT_BINDINGS, type Bindings } from '../input/bindings.ts';

export type Quality = 'low' | 'medium' | 'high';

export interface Settings {
  /** 0..1, sound effects and crowd. */
  volume: number;
  /** 0..1 */
  music: number;
  /** Mouse sensitivity multiplier. */
  sensitivity: number;
  quality: Quality;
  /** 0..1, how much the screen shakes on impacts (accessibility). */
  shake: number;
  /** Fewer bright flashes (accessibility). */
  reduceFlashes: boolean;
  /** Pseudo shown to the other players (profile). */
  name: string;
  /** The last ulti picked in the vestiaire, selected first next time. */
  ulti: UltiKind;
  /** The player's colours against bots (the bots take a contrasting kit). */
  kit: KitId;
  /** The stadium of the matches against bots, also seen in the menu. */
  stadium: StadiumId;
  /** Matches against bots with items instead of ultis. */
  fiesta: boolean;
  /** Keys and controller buttons of every action. */
  bindings: Bindings;
  /** The tutorial was finished (or skipped): it is no longer offered at start. */
  tutorialDone: boolean;
  /** The tips of the first matches already shown, each one only once. */
  seenTips: string[];
  /** The last version whose notes were shown (null: never opened the game before). */
  seenVersion: string | null;
}

const KEY = 'crazy-strikerz.settings';

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.7,
  music: 0.5,
  sensitivity: 1,
  quality: 'medium',
  shake: 1,
  reduceFlashes: false,
  name: '',
  ulti: 'fire-shot',
  kit: 'blue',
  stadium: 'classic',
  fiesta: false,
  bindings: DEFAULT_BINDINGS,
  tutorialDone: false,
  seenTips: [],
  seenVersion: null,
};

/** Settings are kept in the browser; private mode or blocked storage just falls back to the defaults. */
export const loadSettings = (): Settings => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    const settings = { ...DEFAULT_SETTINGS, ...saved };
    // An ulti removed from the game since it was saved falls back to the default one.
    if (!ULTI_KINDS.includes(settings.ulti)) settings.ulti = DEFAULT_SETTINGS.ulti;
    settings.kit = toKitId(settings.kit) ?? DEFAULT_SETTINGS.kit;
    settings.stadium = toStadiumId(settings.stadium) ?? DEFAULT_SETTINGS.stadium;
    settings.fiesta = settings.fiesta === true;
    settings.bindings = completeBindings(saved.bindings);
    if (!Array.isArray(settings.seenTips)) settings.seenTips = [];
    if (typeof settings.seenVersion !== 'string') settings.seenVersion = null;
    return settings;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
};

export const saveSettings = (settings: Settings): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable: the settings still apply until the page is closed.
  }
};
