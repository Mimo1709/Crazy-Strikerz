import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer } from './app.ts';
import { loadLocalEnv } from './env.ts';
import { openAccounts } from './services.ts';

loadLocalEnv();

// Online server (Render): the game server, plus the game page when it has been built.
const port = Number(process.env.PORT) || 2567;
const clientDir = fileURLToPath(new URL('../../client/dist', import.meta.url));
await startServer({
  port,
  clientDir: existsSync(`${clientDir}/index.html`) ? clientDir : undefined,
  accounts: await openAccounts(),
});
console.log(`Serveur Crazy Strikerz prêt sur le port ${port}`);
