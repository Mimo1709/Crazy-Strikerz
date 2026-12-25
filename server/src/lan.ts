import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lanAddresses } from './local-addresses.ts';
import { startServer } from './app.ts';
import { loadLocalEnv } from './env.ts';
import { openAccounts } from './services.ts';

loadLocalEnv();

const port = Number(process.env.PORT) || 2567;
const clientDir = fileURLToPath(new URL('../../client/dist', import.meta.url));

if (!existsSync(`${clientDir}/index.html`)) {
  console.error('Le jeu n\'est pas construit. Lance plutôt "npm run lan" depuis la racine du projet.');
  process.exit(1);
}

await startServer({ port, clientDir, lan: true, accounts: await openAccounts() });

const addresses = lanAddresses(port);
console.log('\n  ⚽ Crazy Strikerz — partie LAN lancée\n');
if (addresses.length > 0) {
  console.log('  Envoie cette adresse à tes amis connectés au même wifi :\n');
  for (const address of addresses) console.log(`     ${address}`);
} else {
  console.log('  Aucun réseau local détecté : vérifie que ce PC est connecté au wifi.');
}
console.log(`\n  Toi, ouvre : http://localhost:${port}`);
console.log('  (Ctrl+C pour arrêter la partie)\n');
