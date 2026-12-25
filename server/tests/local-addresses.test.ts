import { describe, expect, it } from 'vitest';
import type { NetworkInterfaceInfo } from 'node:os';
import { lanAddresses } from '../src/local-addresses.ts';

const info = (address: string, family: 'IPv4' | 'IPv6', internal: boolean) =>
  ({ address, family, internal, netmask: '', mac: '', cidr: null }) as NetworkInterfaceInfo;

describe('LAN addresses', () => {
  it('lists the IPv4 addresses other computers can reach, with the port', () => {
    const interfaces = {
      lo: [info('127.0.0.1', 'IPv4', true)],
      wlan0: [info('192.168.1.23', 'IPv4', false), info('fe80::1', 'IPv6', false)],
    };
    expect(lanAddresses(2567, interfaces)).toEqual(['http://192.168.1.23:2567']);
  });

  it('leaves out the virtual cards of Docker, VPNs and virtual machines', () => {
    const interfaces = {
      wlp2s0: [info('192.168.1.23', 'IPv4', false)],
      docker0: [info('172.17.0.1', 'IPv4', false)],
      'br-1a2b3c': [info('172.18.0.1', 'IPv4', false)],
      tun0: [info('10.8.0.16', 'IPv4', false)],
    };
    expect(lanAddresses(2567, interfaces)).toEqual(['http://192.168.1.23:2567']);
  });

  it('returns nothing without a network', () => {
    expect(lanAddresses(2567, { lo: [info('127.0.0.1', 'IPv4', true)] })).toEqual([]);
  });
});
