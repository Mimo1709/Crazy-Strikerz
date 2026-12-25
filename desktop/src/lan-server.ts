import { createServer } from 'node:net';
import { startServer } from '../../server/src/app.ts';

const FIRST_PORT = 2567;
const PORTS_TRIED = 10;

const isFree = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, () => probe.close(() => resolve(true)));
  });

/**
 * The same server as `npm run lan`, inside the application: friends on the same wifi join from their own
 * application, or from a browser. Gives the port it listens on (the usual one may already be taken).
 */
export const startLan = async (clientDir: string): Promise<number> => {
  for (let port = FIRST_PORT; port < FIRST_PORT + PORTS_TRIED; port++) {
    if (!(await isFree(port))) continue;
    await startServer({ port, clientDir, lan: true });
    return port;
  }
  throw new Error('No free port for the LAN server');
};
