/** What the application (desktop/src/preload.ts) gives the game. Undefined in a browser. */
export interface DesktopBridge {
  /** The address of the online server: the page itself comes from the application, not from a server. */
  onlineServer: string;
  /** Starts the LAN server on this computer and gives its address. */
  hostLan: () => Promise<string>;
}

export const desktop: DesktopBridge | null =
  (globalThis as typeof globalThis & { desktop?: DesktopBridge }).desktop ?? null;

/** The game server used unless the player types another address: online in the application, else the page's own. */
export const homeServer = (): string => desktop?.onlineServer ?? location.origin;
