import { describe, expect, it } from 'vitest';
import {
  createGame,
  distance,
  MATCH,
  neutralInput,
  step,
  type GameState,
  type InputMessage,
  type PlayerInput,
  type SnapshotMessage,
} from '@crazy-strikerz/shared';
import { LocalPredictor } from '../../src/session/prediction.ts';

/** Ticks it takes an input to reach the server, and a snapshot to come back (100 ms each way). */
const LATENCY = 6;

/** A server applying one input per tick, as late as the network makes it, and snapshots coming back late. */
const network = () => {
  const state: GameState = createGame({
    players: [
      { id: 'me', team: 0 },
      { id: 'them', team: 1 },
    ],
  });
  const toServer: { arrives: number; message: InputMessage }[] = [];
  const toClient: { arrives: number; snapshot: SnapshotMessage }[] = [];
  let current: PlayerInput = neutralInput();
  let ack = 0;
  let tick = 0;
  return {
    state,
    send: (message: InputMessage) => toServer.push({ arrives: tick + LATENCY, message }),
    /** One server tick; returns the snapshots that reach the client now. */
    tick: (): SnapshotMessage[] => {
      tick += 1;
      const next =
        toServer[0]?.arrives !== undefined && toServer[0].arrives <= tick ? toServer.shift() : undefined;
      if (next) {
        current = next.message;
        ack = next.message.seq;
      }
      step(state, { me: current });
      toClient.push({ arrives: tick + LATENCY, snapshot: { ...structuredClone(state), acks: { me: ack } } });
      const arrived = toClient.filter((m) => m.arrives <= tick);
      toClient.splice(0, arrived.length);
      return arrived.map((m) => m.snapshot);
    },
  };
};

const run = (
  net: ReturnType<typeof network>,
  predictor: LocalPredictor,
  input: PlayerInput,
  ticks: number,
) => {
  for (let i = 0; i < ticks; i++) {
    net.send(predictor.tick(input));
    for (const snapshot of net.tick()) predictor.reconcile(snapshot);
  }
};

describe('local prediction', () => {
  it('moves the local player at once, without waiting for the server', () => {
    const net = network();
    const predictor = new LocalPredictor('me');
    run(net, predictor, neutralInput(0), (MATCH.countdown + 0.5) * 60);
    const start = predictor.player!.position.x;
    run(net, predictor, { ...neutralInput(0), moveZ: 1 }, 3);
    expect(predictor.player!.position.x).toBeGreaterThan(start);
    // Meanwhile, the server has not even received the first step.
    expect(net.state.players[0]!.position.x).toBe(start);
  });

  it('ends up exactly where the server puts the player', () => {
    const net = network();
    const predictor = new LocalPredictor('me');
    run(net, predictor, neutralInput(0), (MATCH.countdown + 0.5) * 60);
    run(net, predictor, { ...neutralInput(0.7), moveZ: 1, sprint: true }, 90);
    run(net, predictor, neutralInput(0.7), 60);
    expect(distance(predictor.player!.position, net.state.players[0]!.position)).toBeLessThan(1e-6);
    expect(distance(predictor.position(1)!, net.state.players[0]!.position)).toBeLessThan(0.01);
  });

  it('corrects a small disagreement with the server smoothly, without a visible jump', () => {
    const net = network();
    const predictor = new LocalPredictor('me');
    run(net, predictor, neutralInput(0), (MATCH.countdown + 0.5) * 60);
    const drawn = predictor.position(1)!;
    // The server says the player is 1 m further (bumped by an opponent).
    const corrected = { ...structuredClone(net.state), acks: { me: 1e9 } };
    corrected.players[0]!.position.z += 1;
    predictor.reconcile(corrected);
    expect(distance(predictor.position(1)!, drawn)).toBeLessThan(1e-9);
    // Then the drawn player slides to the right place in a fraction of a second.
    for (let i = 0; i < 30; i++) predictor.smooth(1 / 60);
    expect(distance(predictor.position(1)!, corrected.players[0]!.position)).toBeLessThan(0.01);
  });

  it('jumps straight to the server position after a kick-off reset', () => {
    const predictor = new LocalPredictor('me');
    const net = network();
    run(net, predictor, neutralInput(0), (MATCH.countdown + 0.5) * 60);
    run(net, predictor, { ...neutralInput(0), moveZ: 1, sprint: true }, 120);
    const kickoff = {
      ...structuredClone(createGame({ players: [{ id: 'me', team: 0 }] })),
      acks: { me: 1e9 },
    };
    predictor.reconcile(kickoff);
    expect(predictor.position(1)).toEqual(kickoff.players[0]!.position);
  });
});
