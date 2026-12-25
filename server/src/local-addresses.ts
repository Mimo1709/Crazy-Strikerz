import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

/** Virtual network cards (Docker, VPN, virtual machines): a friend on the wifi cannot reach them. */
const VIRTUAL = /^(docker|br-|veth|virbr|vmnet|vboxnet|lxc|lxd|tun|tap|wg|tailscale|zt|utun|vEthernet)/i;

/**
 * Addresses at which the other computers of the same network can reach this one,
 * e.g. http://192.168.1.23:2567 (IPv4 only, loopback and virtual cards excluded).
 */
export const lanAddresses = (
  port: number,
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): string[] =>
  Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((info) => info.family === 'IPv4' && !info.internal)
    .map((info) => `http://${info.address}:${port}`);
