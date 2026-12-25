import { describe, expect, it } from 'vitest';
import { QueueStats } from '../src/queue-stats.ts';

describe('matchmaking waiting time', () => {
  it('has no estimate before a first match of that mode was found', () => {
    expect(new QueueStats().estimate('2v2')).toBeNull();
  });

  it('estimates with the average of the last matches, per mode', () => {
    const stats = new QueueStats();
    stats.record('2v2', 10);
    stats.record('2v2', 20);
    stats.record('3v3', 90);
    expect(stats.estimate('2v2')).toBe(15);
    expect(stats.estimate('3v3')).toBe(90);
  });

  it('forgets old matches, so the estimate follows the hours with more or fewer players', () => {
    const stats = new QueueStats();
    stats.record('1v1', 600);
    for (let i = 0; i < 10; i++) stats.record('1v1', 5);
    expect(stats.estimate('1v1')).toBe(5);
  });
});
