import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Reads the `.env` file at the root of the project when there is one (the database link on a developer's PC).
 * Online, Render gives the variables itself and there is no file. Variables already set win.
 */
export const loadLocalEnv = (): void => {
  const file = fileURLToPath(new URL('../../.env', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
};
