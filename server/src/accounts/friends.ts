import { normalizeTag } from '@crazy-strikerz/shared';
import { AccountError } from './accounts.ts';
import type { Account, AccountStore, Relations, UserId } from './store.ts';

/** A friends list never goes beyond this. */
export const MAX_FRIENDS = 100;

/** What a friend request did: sent, or accepted at once (the other player had already asked). */
export type RequestOutcome = { kind: 'sent' | 'accepted'; other: Account };

/**
 * Friends: requests by player ID, accepted (or declined) by the other player, and removal. A request to somebody
 * who already asked us is an acceptation.
 */
export class Friends {
  constructor(private readonly store: AccountStore) {}

  async request(userId: UserId, typed: unknown): Promise<RequestOutcome> {
    const tag = normalizeTag(typed);
    if (!tag) throw new AccountError('Un ID fait 6 caractères, comme #K7Q2PX.');
    const other = await this.store.findByTag(tag);
    if (!other) throw new AccountError(`Aucun joueur n’a l’ID #${tag}.`);
    if (other.id === userId) throw new AccountError('C’est ton propre ID !');
    const relation = await this.store.relation(userId, other.id);
    if (relation === 'friends') throw new AccountError(`${other.name} est déjà ton ami.`);
    if (relation === 'outgoing') throw new AccountError(`Demande déjà envoyée à ${other.name}.`);
    if (relation === 'incoming') {
      await this.store.acceptRequest(other.id, userId);
      return { kind: 'accepted', other };
    }
    if ((await this.store.relations(userId)).friends.length >= MAX_FRIENDS)
      throw new AccountError(`Tu as déjà ${MAX_FRIENDS} amis.`);
    await this.store.addRequest(userId, other.id);
    return { kind: 'sent', other };
  }

  /** Accepts or declines the request a player sent us. */
  async respond(userId: UserId, typed: unknown, accept: boolean): Promise<Account> {
    const other = await this.byTag(typed);
    if ((await this.store.relation(userId, other.id)) !== 'incoming')
      throw new AccountError('Cette demande n’existe plus.');
    if (accept) await this.store.acceptRequest(other.id, userId);
    else await this.store.removeRelation(userId, other.id);
    return other;
  }

  /** Removes a friend, or cancels a request sent. */
  async remove(userId: UserId, typed: unknown): Promise<Account> {
    const other = await this.byTag(typed);
    await this.store.removeRelation(userId, other.id);
    return other;
  }

  /** Two players are friends (to invite each other). */
  async areFriends(a: UserId, b: UserId): Promise<boolean> {
    return (await this.store.relation(a, b)) === 'friends';
  }

  list(userId: UserId): Promise<Relations> {
    return this.store.relations(userId);
  }

  async byTag(typed: unknown): Promise<Account> {
    const tag = normalizeTag(typed);
    const other = tag ? await this.store.findByTag(tag) : null;
    if (!other) throw new AccountError('Joueur introuvable.');
    return other;
  }
}
