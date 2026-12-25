import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Accounts } from '../../src/accounts/accounts.ts';
import { MemoryAccountStore } from '../../src/accounts/memory-store.ts';
import { accountRoutes } from '../../src/accounts/routes.ts';

describe('accounts from the application (another address than the server)', () => {
  const app = express().use('/api', accountRoutes(new Accounts(new MemoryAccountStore())));
  const server = app.listen(0);
  let url = '';
  beforeAll(() => {
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/me`;
  });
  afterAll(() => {
    server.close();
  });

  it('is allowed to send the session token', async () => {
    const answer = await fetch(url, { method: 'OPTIONS' });
    expect(answer.status).toBe(204);
    expect(answer.headers.get('access-control-allow-origin')).toBe('*');
    expect(answer.headers.get('access-control-allow-headers')).toContain('Authorization');
  });

  it('can read the refusals too', async () => {
    const answer = await fetch(url);
    expect(answer.status).toBe(401);
    expect(answer.headers.get('access-control-allow-origin')).toBe('*');
  });
});
