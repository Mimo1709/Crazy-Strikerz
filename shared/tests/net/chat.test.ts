import { describe, expect, it } from 'vitest';
import {
  CHAT_BURST,
  CHAT_MAX_LENGTH,
  CHAT_WINDOW,
  ChatLimiter,
  cleanChat,
  QUICK_CHAT,
  quickChat,
} from '../../src/net/chat.ts';

describe('quick messages', () => {
  it('are found by their number', () => {
    expect(quickChat(0)).toBe(QUICK_CHAT[0]);
    expect(quickChat(3)).toBe(QUICK_CHAT[3]);
  });

  it('ignore anything that is not one of them', () => {
    expect(quickChat(4)).toBeNull();
    expect(quickChat(-1)).toBeNull();
    expect(quickChat(1.5)).toBeNull();
    expect(quickChat('0')).toBeNull();
  });
});

describe('typed messages', () => {
  it('are trimmed and their spaces squeezed', () => {
    expect(cleanChat('  on   gagne  ! ')).toBe('on gagne !');
  });

  it('lose their control characters', () => {
    expect(cleanChat('salut\u0000\u0007 toi\n')).toBe('salut toi');
  });

  it('are cut to the maximum length', () => {
    expect(cleanChat('a'.repeat(500))).toHaveLength(CHAT_MAX_LENGTH);
  });

  it('keep emojis and accents whole', () => {
    expect(cleanChat('Bravo ⚽🔥 été')).toBe('Bravo ⚽🔥 été');
  });

  it('are refused when empty or not text', () => {
    expect(cleanChat('   ')).toBeNull();
    expect(cleanChat(42)).toBeNull();
    expect(cleanChat(undefined)).toBeNull();
  });
});

describe('chat flood protection', () => {
  it('lets a few messages through, then makes the player wait', () => {
    const limiter = new ChatLimiter();
    for (let i = 0; i < CHAT_BURST; i++) expect(limiter.allow('ana', i * 0.1)).toBe(true);
    expect(limiter.allow('ana', 1)).toBe(false);
    expect(limiter.allow('ana', CHAT_WINDOW + 0.5)).toBe(true);
  });

  it('counts each player apart', () => {
    const limiter = new ChatLimiter();
    for (let i = 0; i < CHAT_BURST; i++) limiter.allow('ana', 0);
    expect(limiter.allow('ana', 0)).toBe(false);
    expect(limiter.allow('ben', 0)).toBe(true);
  });
});
