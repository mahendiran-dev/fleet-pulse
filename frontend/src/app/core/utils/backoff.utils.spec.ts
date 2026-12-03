import { describe, expect, it } from 'vitest';
import { computeBackoffMs } from './backoff.utils';

describe('computeBackoffMs', () => {
  it('grows exponentially and caps at capMs', () => {
    const noJitter = () => 0.5; // jitter = 0

    expect(computeBackoffMs(1, 1000, 30_000, 0.25, noJitter)).toBe(1000);
    expect(computeBackoffMs(2, 1000, 30_000, 0.25, noJitter)).toBe(2000);
    expect(computeBackoffMs(3, 1000, 30_000, 0.25, noJitter)).toBe(4000);
    expect(computeBackoffMs(6, 1000, 30_000, 0.25, noJitter)).toBe(30_000);
    expect(computeBackoffMs(10, 1000, 30_000, 0.25, noJitter)).toBe(30_000);
  });

  it('applies bounded random jitter and never exceeds capMs', () => {
    const minJitter = () => 0;
    const maxJitter = () => 1;

    expect(computeBackoffMs(1, 1000, 30_000, 0.25, minJitter)).toBe(750);
    expect(computeBackoffMs(1, 1000, 30_000, 0.25, maxJitter)).toBe(1250);
    expect(computeBackoffMs(10, 1000, 30_000, 0.25, maxJitter)).toBe(30_000);
  });
});
