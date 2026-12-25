import { describe, expect, it } from 'vitest';
import { emptyStats, RATING_START } from '@crazy-strikerz/shared';
import { Accounts } from '../../src/accounts/accounts.ts';
import { MemoryAccountStore } from '../../src/accounts/memory-store.ts';
import type { MatchOutcome } from '../../src/accounts/store.ts';

const history = (ratingChange: number | null, mvp = false): MatchOutcome['history'] => ({
  mode: '2v2',
  ranked: ratingChange !== null,
  result: 'win',
  score: [3, 1],
  stats: { ...emptyStats(), goals: 2 },
  mvp,
  ratingChange,
});

const signUp = async (accounts: Accounts, name: string) => {
  const { token } = await accounts.register(name, 'motdepasse1');
  const account = (await accounts.accountOf(token))!;
  return { token, id: account.id };
};

describe('match history', () => {
  it('keeps the latest matches of a player, newest first', async () => {
    const accounts = new Accounts(new MemoryAccountStore());
    const ana = await signUp(accounts, 'Ana');
    await accounts.recordMatch(ana.id, 'win', 2, null, history(null));
    await accounts.recordMatch(ana.id, 'loss', 0, null, { ...history(null)!, result: 'loss', score: [0, 2] });
    const list = await accounts.historyOf(ana.token);
    expect(list.map((m) => m.result)).toEqual(['loss', 'win']);
    expect(list[1]!.stats.goals).toBe(2);
  });

  it('counts the MVPs on the profile', async () => {
    const accounts = new Accounts(new MemoryAccountStore());
    const ana = await signUp(accounts, 'Ana');
    await accounts.recordMatch(ana.id, 'win', 2, null, history(null, true));
    expect((await accounts.profileOf(ana.token))!.mvps).toBe(1);
  });

  it('refuses a guest', async () => {
    const accounts = new Accounts(new MemoryAccountStore());
    await expect(accounts.historyOf('pas-un-jeton-valide-du-tout')).rejects.toThrow();
  });
});

describe('ranked rating', () => {
  it('starts every player at the same rating and changes it only in ranked', async () => {
    const accounts = new Accounts(new MemoryAccountStore());
    const ana = await signUp(accounts, 'Ana');
    expect(await accounts.ratingOf(ana.id)).toBe(RATING_START);
    await accounts.recordMatch(ana.id, 'win', 1, null, history(null));
    expect(await accounts.ratingOf(ana.id)).toBe(RATING_START);
    const progress = await accounts.recordMatch(ana.id, 'win', 1, null, history(16));
    expect(progress!.rating).toEqual({ before: RATING_START, after: RATING_START + 16 });
  });
});

describe('leaderboards', () => {
  it('rank ranked players by rating, and add the player further down', async () => {
    const accounts = new Accounts(new MemoryAccountStore());
    const players = await Promise.all(['Ana', 'Ben', 'Cléo'].map((n) => signUp(accounts, n)));
    const [ana, ben, cleo] = players as [(typeof players)[0], (typeof players)[0], (typeof players)[0]];
    await accounts.recordMatch(ana.id, 'win', 0, null, history(40));
    await accounts.recordMatch(ben.id, 'loss', 0, null, history(-20));
    const global = await accounts.leaderboard(ben.token, 'global');
    expect(global.map((e) => [e.position, e.name, e.me])).toEqual([
      [1, 'Ana', false],
      [2, 'Ben', true],
    ]);
    // Never played ranked: not in the global leaderboard.
    expect((await accounts.leaderboard(cleo.token, 'global')).some((e) => e.me)).toBe(false);
  });

  it('between friends, list the player and their friends only', async () => {
    const store = new MemoryAccountStore();
    const accounts = new Accounts(store);
    const ana = await signUp(accounts, 'Ana');
    const ben = await signUp(accounts, 'Ben');
    await signUp(accounts, 'Cléo');
    await store.addRequest(ana.id, ben.id);
    await store.acceptRequest(ana.id, ben.id);
    await accounts.recordMatch(ben.id, 'win', 0, null, history(30));
    const friends = await accounts.leaderboard(ana.token, 'friends');
    expect(friends.map((e) => e.name)).toEqual(['Ben', 'Ana']);
    await expect(accounts.leaderboard(null, 'friends')).rejects.toThrow();
  });
});
