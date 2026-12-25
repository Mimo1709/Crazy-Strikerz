/** No I, O, 0 or 1: a code read aloud or copied from a screen is never ambiguous. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;

/** A party code like "KXRPT", easy to share by voice or chat. */
export const partyCode = (random: () => number = Math.random): string =>
  Array.from({ length: CODE_LENGTH }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('');

/** What a player typed ("kx rpt") turned into a code ("KXRPT"). */
export const normalizeCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z]/g, '');
