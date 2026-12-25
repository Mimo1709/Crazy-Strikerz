/**
 * Every account has a player ID ("#K7Q2PX"): short, unique, easy to read aloud or copy, and to give to a friend
 * so they can send a friend request. No I, O, 0 or 1: nothing ambiguous.
 */
const CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TAG_LENGTH = 6;

export const playerTag = (random: () => number = Math.random): string =>
  Array.from({ length: TAG_LENGTH }, () => CHARACTERS[Math.floor(random() * CHARACTERS.length)]).join('');

/** What a player typed ("#k7q2-px", " k7q2px ") turned into an ID ("K7Q2PX"), or null when it cannot be one. */
export const normalizeTag = (typed: unknown): string | null => {
  if (typeof typed !== 'string') return null;
  const tag = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return tag.length === TAG_LENGTH && [...tag].every((c) => CHARACTERS.includes(c)) ? tag : null;
};
