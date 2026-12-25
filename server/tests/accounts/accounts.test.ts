import { describe, expect, it } from 'vitest';
import { XP } from '@crazy-strikerz/shared';
import { AccountError, Accounts } from '../../src/accounts/accounts.ts';
import { MemoryAccountStore } from '../../src/accounts/memory-store.ts';
import { hashPassword, hashToken, verifyPassword } from '../../src/accounts/password.ts';
import { AttemptLimiter } from '../../src/accounts/routes.ts';

const fresh = (now = () => 0) => new Accounts(new MemoryAccountStore(), now);

/** The message of the error thrown by a promise. */
const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AccountError);
    return (error as AccountError).message;
  }
  throw new Error('aurait dû être refusé');
};

describe('passwords', () => {
  it('are stored hashed and salted, never as typed', async () => {
    const a = await hashPassword('ballon123');
    const b = await hashPassword('ballon123');
    expect(a).not.toContain('ballon123');
    expect(a).not.toBe(b);
    expect(await verifyPassword('ballon123', a)).toBe(true);
    expect(await verifyPassword('ballon124', a)).toBe(false);
    expect(await verifyPassword('ballon123', 'nimportequoi')).toBe(false);
  });

  it('give tokens that are stored hashed too', () => {
    expect(hashToken('abc')).toHaveLength(64);
    expect(hashToken('abc')).not.toBe(hashToken('abd'));
  });
});

describe('sign-up', () => {
  it('creates an account and signs it in at once', async () => {
    const accounts = fresh();
    const { token, profile } = await accounts.register('Léa', 'secret42');
    expect(token.length).toBeGreaterThan(20);
    expect(profile).toMatchObject({ name: 'Léa', xp: 0, matches: 0 });
    expect(profile).not.toHaveProperty('id');
    expect(await accounts.profileOf(token)).toMatchObject({ name: 'Léa' });
  });

  it('refuses a pseudo already taken, whatever its case', async () => {
    const accounts = fresh();
    await accounts.register('Léa', 'secret42');
    expect(await refusal(accounts.register('LÉA', 'autre123'))).toMatch(/déjà pris/);
  });

  it('refuses a pseudo too short, too long or with spaces, and a short password', async () => {
    const accounts = fresh();
    expect(await refusal(accounts.register('ab', 'secret42'))).toMatch(/entre 3 et 16/);
    expect(await refusal(accounts.register('a'.repeat(17), 'secret42'))).toMatch(/entre 3 et 16/);
    expect(await refusal(accounts.register('Léa Bg', 'secret42'))).toMatch(/sans espace/);
    expect(await refusal(accounts.register('Léa', '123'))).toMatch(/au moins 6/);
    expect(await refusal(accounts.register(42, {}))).toBeTruthy();
  });
});

describe('sign-in', () => {
  it('works with the right password, in any case of the pseudo', async () => {
    const accounts = fresh();
    await accounts.register('Max_10', 'motdepasse');
    const { profile } = await accounts.login('max_10', 'motdepasse');
    expect(profile.name).toBe('Max_10');
  });

  it('says the same thing for a wrong password and an unknown pseudo', async () => {
    const accounts = fresh();
    await accounts.register('Max_10', 'motdepasse');
    const wrong = await refusal(accounts.login('Max_10', 'mauvais'));
    const unknown = await refusal(accounts.login('Personne', 'motdepasse'));
    expect(wrong).toBe(unknown);
  });

  it('ends the session at sign-out', async () => {
    const accounts = fresh();
    const { token } = await accounts.register('Max_10', 'motdepasse');
    await accounts.logout(token);
    expect(await accounts.profileOf(token)).toBeNull();
    expect(await accounts.profileOf('pas-un-token')).toBeNull();
    expect(await accounts.profileOf(undefined)).toBeNull();
  });
});

describe('progression', () => {
  it('adds the XP and the statistics of a finished match', async () => {
    const accounts = fresh();
    const { token } = await accounts.register('Ana', 'secret42');
    const account = (await accounts.accountOf(token))!;
    const progress = await accounts.recordMatch(account.id, 'win', 2);
    expect(progress).toEqual({ xp: XP.played + XP.win + 2 * XP.perGoal, before: 0, after: progress!.xp });
    await accounts.recordMatch(account.id, 'loss', 0);
    expect(await accounts.profileOf(token)).toMatchObject({ matches: 2, wins: 1, losses: 1, goals: 2 });
  });

  it('rewards a match against bots, but not two impossible in a row', async () => {
    let now = 1000;
    const accounts = fresh(() => now);
    const { token } = await accounts.register('Ana', 'secret42');
    const report = { result: 'win' as const, goals: 3, difficulty: 'hard' as const, duration: 180 };
    const progress = await accounts.recordBotMatch(token, report);
    expect(progress.xp).toBeLessThan(XP.played + XP.win + 3 * XP.perGoal);
    now += 30;
    expect(await refusal(accounts.recordBotMatch(token, report))).toMatch(/trop court/);
    now += 180;
    await expect(accounts.recordBotMatch(token, report)).resolves.toBeTruthy();
  });

  it('refuses a match against bots without an account or with an unknown duration', async () => {
    const accounts = fresh();
    const report = { result: 'win' as const, goals: 1, difficulty: 'easy' as const, duration: 180 };
    expect(await refusal(accounts.recordBotMatch('x'.repeat(40), report))).toMatch(/Connecte-toi/);
    const { token } = await accounts.register('Ana', 'secret42');
    expect(await refusal(accounts.recordBotMatch(token, { ...report, duration: 5 }))).toMatch(/invalide/);
  });
});

describe('sign-in attempts', () => {
  it('are limited per address and per minute', () => {
    let now = 0;
    const limiter = new AttemptLimiter(3, () => now);
    expect([1, 2, 3].map(() => limiter.allow('1.2.3.4'))).toEqual([true, true, true]);
    expect(limiter.allow('1.2.3.4')).toBe(false);
    expect(limiter.allow('5.6.7.8')).toBe(true);
    now += 61_000;
    expect(limiter.allow('1.2.3.4')).toBe(true);
  });
});
