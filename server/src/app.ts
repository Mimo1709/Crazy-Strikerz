import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import type { Accounts } from './accounts/accounts.ts';
import { accountRoutes } from './accounts/routes.ts';
import { lanAddresses } from './local-addresses.ts';
import { GroupRoom } from './rooms/group-room.ts';
import { SocialRoom } from './rooms/social-room.ts';
import { PartyRoom } from './rooms/party-room.ts';
import { services } from './services.ts';
import { telemetry } from './telemetry.ts';
import { balanceOf, readSimulation } from './balance/simulate.ts';
import type { BalanceInfo } from '@crazy-strikerz/shared';

export interface ServerConfig {
  port: number;
  /** When set, the server also serves the built game: players only need a browser. */
  clientDir?: string;
  /** LAN mode: the game shares the local addresses. Online, its own web address (unless opened as localhost). */
  lan?: boolean;
  /** Player accounts (default: in memory). */
  accounts?: Accounts;
}

const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

/** What the game asks the server that served it: is it a LAN host, and at which addresses. */
export interface ServerInfo {
  lan: boolean;
  addresses: string[];
}

/**
 * In LAN mode, the addresses to share. Online, none (the game shares its own web address), except when the game
 * was opened as "localhost": it cannot guess the address friends must use, so the server gives it.
 */
export const serverInfo = (lan: boolean, hostname: string, addresses: () => string[]): ServerInfo => ({
  lan,
  addresses: lan || LOCAL_HOSTNAMES.includes(hostname) ? addresses() : [],
});

export const startServer = async ({
  port,
  clientDir,
  lan = false,
  accounts,
}: ServerConfig): Promise<Server> => {
  if (accounts) services.accounts = accounts;
  const server = new Server({
    transport: new WebSocketTransport(),
    greet: false,
    express: (app) => {
      // Online, Render's proxy stands in front: the player's address is in X-Forwarded-For.
      app.set('trust proxy', 1);
      app.use('/api', accountRoutes(services.accounts));
      app.get('/server-info', (req, res) => {
        res.set('Access-Control-Allow-Origin', '*');
        res.json(serverInfo(lan, req.hostname, () => lanAddresses(port)));
      });
      // Ulti statistics, to balance them from measured data.
      app.get('/telemetry', (_req, res) => {
        res.set('Access-Control-Allow-Origin', '*');
        res.json(telemetry.summary());
      });
      // The balance of the ultis: the simulated matches (npm run simulate) and the real ones so far.
      app.get('/balance', (_req, res) => {
        res.set('Access-Control-Allow-Origin', '*');
        void readSimulation().then((simulation) =>
          res.json({ simulation, live: balanceOf(telemetry.totals()) } satisfies BalanceInfo),
        );
      });
      if (clientDir) app.use(express.static(clientDir));
    },
  });
  server.define('party', PartyRoom);
  // Matchmaking: players asking for the same mode are put in the same room until it is full.
  server.define('quick', PartyRoom, { quick: true }).filterBy(['mode']);
  // The ranked queue: the same, between signed-in players only, and the result changes their rating.
  server.define('ranked', PartyRoom, { quick: true, ranked: true }).filterBy(['mode']);
  // Friends gathered with an invitation code, who then look for a match together.
  server.define('group', GroupRoom);
  // Friends: who is connected, friend requests and invitations (one room for everybody signed in).
  server.define('social', SocialRoom);
  await server.listen(port);
  return server;
};
