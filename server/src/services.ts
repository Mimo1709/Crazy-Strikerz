import { Accounts } from './accounts/accounts.ts';
import { MemoryAccountStore } from './accounts/memory-store.ts';
import { PgAccountStore } from './accounts/pg-store.ts';

/**
 * What every room of the server shares. Rooms are created by Colyseus, not by us: they find the accounts here
 * (set by `startServer`) rather than in their options, which a client could fill with anything.
 */
export const services = {
  accounts: new Accounts(new MemoryAccountStore()),
};

/**
 * The accounts of this server: in the PostgreSQL database when DATABASE_URL is set (online, on Render), in
 * memory otherwise (LAN, development: they end with the server).
 */
export const openAccounts = async (databaseUrl = process.env.DATABASE_URL): Promise<Accounts> => {
  if (!databaseUrl) {
    console.log('ℹ️  Pas de DATABASE_URL : comptes gardés en mémoire (perdus à l’arrêt du serveur).');
    return new Accounts(new MemoryAccountStore());
  }
  // The database may be waking up (Neon sleeps when nobody plays): a few tries before giving up.
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const store = await PgAccountStore.connect(databaseUrl);
      console.log('✅ Base de données connectée (comptes joueurs).');
      return new Accounts(store);
    } catch (error) {
      console.error(`❌ Base de données injoignable (essai ${attempt}/3) :`, (error as Error).message);
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
  // The game stays playable; only the accounts are missing until the next start.
  console.error('❌ Comptes gardés en mémoire en attendant : vérifie DATABASE_URL.');
  return new Accounts(new MemoryAccountStore());
};
