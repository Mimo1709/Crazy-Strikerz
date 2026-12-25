import { describe, expect, it } from 'vitest';
import { serverInfo } from '../src/app.ts';

const wifi = () => ['http://192.168.1.23:2567'];

describe('server info', () => {
  it('always gives the wifi addresses in LAN mode', () => {
    expect(serverInfo(true, '192.168.1.23', wifi)).toEqual({
      lan: true,
      addresses: ['http://192.168.1.23:2567'],
    });
  });

  it('online, gives no address: the game shares its own web address', () => {
    expect(serverInfo(false, 'epistrikers.onrender.com', wifi)).toEqual({ lan: false, addresses: [] });
  });

  it('gives the wifi addresses to a game opened as localhost, whose own address is useless to friends', () => {
    for (const host of ['localhost', '127.0.0.1'])
      expect(serverInfo(false, host, wifi).addresses).toEqual(['http://192.168.1.23:2567']);
  });
});
