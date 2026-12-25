import {
  clamp,
  CLASH,
  DIFFICULTIES,
  MODES,
  ULTI_KINDS,
  MATCH,
  MATCH_DURATIONS,
  neutralInput,
  type Difficulty,
  type Mode,
  type PlayerInput,
  type Section,
  type Team,
  type UltiKind,
} from '@crazy-strikerz/shared';

const number = (value: unknown, min: number, max: number, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;

const flag = (value: unknown): boolean => value === true;

/** Never trust a client: anything malformed becomes a neutral input instead of breaking the match. */
export const sanitizeInput = (raw: unknown): PlayerInput => {
  if (typeof raw !== 'object' || raw === null) return neutralInput();
  const input = raw as Record<string, unknown>;
  return {
    moveX: number(input.moveX, -1, 1),
    moveZ: number(input.moveZ, -1, 1),
    aimYaw: number(input.aimYaw, -1e6, 1e6),
    aimPitch: number(input.aimPitch, -Math.PI / 2, Math.PI / 2),
    sprint: flag(input.sprint),
    jump: flag(input.jump),
    kick: flag(input.kick),
    tackle: flag(input.tackle),
    ulti: flag(input.ulti),
    // A clash key is one capital letter, nothing else.
    clashKey: typeof input.clashKey === 'string' && /^[A-Z]$/.test(input.clashKey) ? input.clashKey : '',
    // -1 (unknown) unless it is a believable reaction time; the clash checks it against its own clock too.
    clashTime:
      typeof input.clashTime === 'number' && input.clashTime >= 0 && input.clashTime <= CLASH.letterTime
        ? input.clashTime
        : -1,
  };
};

/** The sequence number of an input: a whole number, anything else counts as 0. */
export const sanitizeSeq = (raw: unknown): number => {
  const seq = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>).seq : undefined;
  return typeof seq === 'number' && Number.isSafeInteger(seq) && seq >= 0 ? seq : 0;
};

/** Only the durations offered in the menu are accepted. */
export const sanitizeDuration = (raw: unknown): number =>
  MATCH_DURATIONS.find((d) => d === raw) ?? MATCH.defaultDuration;

/** A display name: trimmed, without control characters, 16 characters at most. */
export const sanitizeName = (raw: unknown): string => {
  const name =
    typeof raw === 'string'
      ? raw
          .replace(/[\p{C}]/gu, '')
          .trim()
          .slice(0, 16)
      : '';
  return name || 'Joueur';
};

export const sanitizeTeam = (raw: unknown): Team | null => (raw === 0 || raw === 1 ? raw : null);

export const sanitizeSection = (raw: unknown): Section | null =>
  raw === 'spectators' ? raw : sanitizeTeam(raw);

export const sanitizeUlti = (raw: unknown): UltiKind => ULTI_KINDS.find((k) => k === raw) ?? 'fire-shot';

export const sanitizeMode = (raw: unknown): Mode => MODES.find((m) => m === raw) ?? '1v1';

export const sanitizeDifficulty = (raw: unknown): Difficulty =>
  DIFFICULTIES.find((d) => d === raw) ?? 'normal';

/** Reads one field of a message that may be anything. */
export const field = (raw: unknown, key: string): unknown =>
  typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>)[key] : undefined;
