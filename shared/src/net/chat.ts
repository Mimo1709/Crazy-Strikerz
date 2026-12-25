/**
 * The chat of a party, a quick match or a group: quick messages (one key, like in Rocket League) and messages
 * typed freely. The server checks every message: clean text, short, and not too many at once.
 */

/** The quick messages, sent with keys 1 to 4 during a match (or a click in a lobby). */
export const QUICK_CHAT = ['Passe !', 'Bien joué !', 'Je défends !', 'Oups…'] as const;

/** A typed message never goes beyond this. */
export const CHAT_MAX_LENGTH = 80;

/** At most this many messages… */
export const CHAT_BURST = 4;
/** …in this many seconds, per player. */
export const CHAT_WINDOW = 5;

/** A quick message by its number (0 to 3), or null. */
export const quickChat = (index: unknown): string | null =>
  typeof index === 'number' && Number.isInteger(index) ? (QUICK_CHAT[index] ?? null) : null;

/**
 * A typed message made safe to show to everyone: no control characters, spaces squeezed, cut to the maximum
 * length. Null when nothing is left.
 */
export const cleanChat = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const text = raw
    .replace(/[\p{C}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? [...text].slice(0, CHAT_MAX_LENGTH).join('') : null;
};

/** Stops a player from flooding the chat: a few messages in a row, then they wait. */
export class ChatLimiter {
  private readonly sent = new Map<string, number[]>();

  /** True when this player may send a message at this time (seconds); the message is then counted. */
  allow(playerId: string, now: number): boolean {
    const recent = (this.sent.get(playerId) ?? []).filter((at) => now - at < CHAT_WINDOW);
    if (recent.length >= CHAT_BURST) {
      this.sent.set(playerId, recent);
      return false;
    }
    recent.push(now);
    this.sent.set(playerId, recent);
    return true;
  }

  forget(playerId: string): void {
    this.sent.delete(playerId);
  }
}
