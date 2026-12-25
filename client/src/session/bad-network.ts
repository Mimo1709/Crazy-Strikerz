/**
 * Test tool: a bad connection on purpose. Adding `?lag=150&jitter=50&loss=10` to the game address delays
 * every input and snapshot by 150 ms (± 50 ms) each way and loses 10 % of them, to check that the game
 * stays playable. Like the real connection (TCP), it never delivers messages out of order.
 */
export interface BadNetworkSettings {
  /** Extra delay each way, in ms. */
  lag: number;
  /** Random extra delay on top of the lag, from 0 to this many ms. */
  jitter: number;
  /** Share of messages lost, 0..1. */
  loss: number;
}

/** Reads the settings from the page address, or returns null when the tool is off. */
export const parseBadNetwork = (search: string): BadNetworkSettings | null => {
  const params = new URLSearchParams(search);
  if (!['lag', 'jitter', 'loss'].some((key) => params.has(key))) return null;
  const number = (key: string, max: number) => Math.min(max, Math.max(0, Number(params.get(key)) || 0));
  return { lag: number('lag', 2000), jitter: number('jitter', 2000), loss: number('loss', 90) / 100 };
};

export const describeBadNetwork = ({ lag, jitter, loss }: BadNetworkSettings): string =>
  `Connexion simulée : +${lag} ms (± ${jitter}), ${Math.round(loss * 100)} % de pertes`;

/** One direction of the bad connection: messages go in, and come out late (or never). */
export class BadLink<T> {
  private readonly queue: { at: number; message: T }[] = [];
  private lastDelivery = 0;

  constructor(
    private readonly settings: BadNetworkSettings,
    private readonly deliver: (message: T) => void,
    private readonly random: () => number = Math.random,
  ) {}

  send(message: T, now: number): void {
    if (this.random() < this.settings.loss) return;
    const at = Math.max(this.lastDelivery, now + this.settings.lag + this.random() * this.settings.jitter);
    this.lastDelivery = at;
    this.queue.push({ at, message });
  }

  /** Delivers every message whose time has come. */
  flush(now: number): void {
    while (this.queue.length > 0 && this.queue[0]!.at <= now) this.deliver(this.queue.shift()!.message);
  }
}
