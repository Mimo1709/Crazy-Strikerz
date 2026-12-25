import { describe, expect, it } from 'vitest';
import { AccountError } from '../../src/accounts/accounts.ts';
import { Friends } from '../../src/accounts/friends.ts';
import { MemoryAccountStore } from '../../src/accounts/memory-store.ts';

const world = async () => {
  const store = new MemoryAccountStore();
  const ana = (await store.create('Ana', 'x'))!;
  const ben = (await store.create('Ben', 'x'))!;
  const cleo = (await store.create('Cleo', 'x'))!;
  return { store, friends: new Friends(store), ana, ben, cleo };
};

const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AccountError);
    return (error as Error).message;
  }
  throw new Error('aurait dû être refusé');
};

describe('friends', () => {
  it('gives every account its own player ID', async () => {
    const { ana, ben } = await world();
    expect(ana.tag).toMatch(/^[A-Z2-9]{6}$/);
    expect(ana.tag).not.toBe(ben.tag);
  });

  it('sends a request by ID, typed any way, that the other player accepts', async () => {
    const { friends, ana, ben } = await world();
    const sent = await friends.request(ana.id, `#${ben.tag.toLowerCase()}`);
    expect(sent.kind).toBe('sent');
    expect((await friends.list(ben.id)).incoming.map((a) => a.name)).toEqual(['Ana']);
    expect((await friends.list(ana.id)).outgoing.map((a) => a.name)).toEqual(['Ben']);
    await friends.respond(ben.id, ana.tag, true);
    expect((await friends.list(ana.id)).friends.map((a) => a.name)).toEqual(['Ben']);
    expect(await friends.areFriends(ben.id, ana.id)).toBe(true);
  });

  it('lets the other player decline', async () => {
    const { friends, ana, ben } = await world();
    await friends.request(ana.id, ben.tag);
    await friends.respond(ben.id, ana.tag, false);
    expect(await friends.list(ana.id)).toEqual({ friends: [], incoming: [], outgoing: [] });
  });

  it('makes friends at once when both asked each other', async () => {
    const { friends, ana, ben } = await world();
    await friends.request(ana.id, ben.tag);
    expect((await friends.request(ben.id, ana.tag)).kind).toBe('accepted');
    expect(await friends.areFriends(ana.id, ben.id)).toBe(true);
  });

  it('refuses an unknown ID, your own, a double request, and a request to a friend', async () => {
    const { friends, ana, ben } = await world();
    expect(await refusal(friends.request(ana.id, 'ZZZZZZ'))).toMatch(/Aucun joueur/);
    expect(await refusal(friends.request(ana.id, 'abc'))).toMatch(/6 caractères/);
    expect(await refusal(friends.request(ana.id, ana.tag))).toMatch(/propre ID/);
    await friends.request(ana.id, ben.tag);
    expect(await refusal(friends.request(ana.id, ben.tag))).toMatch(/déjà envoyée/);
    await friends.respond(ben.id, ana.tag, true);
    expect(await refusal(friends.request(ben.id, ana.tag))).toMatch(/déjà ton ami/);
  });

  it('accepts only a request that was really received', async () => {
    const { friends, ana, cleo } = await world();
    expect(await refusal(friends.respond(ana.id, cleo.tag, true))).toMatch(/n’existe plus/);
  });

  it('removes a friend for both', async () => {
    const { friends, ana, ben } = await world();
    await friends.request(ana.id, ben.tag);
    await friends.respond(ben.id, ana.tag, true);
    await friends.remove(ben.id, ana.tag);
    expect(await friends.areFriends(ana.id, ben.id)).toBe(false);
  });
});
