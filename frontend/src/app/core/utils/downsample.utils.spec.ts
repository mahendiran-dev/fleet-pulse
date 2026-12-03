import { describe, expect, it } from 'vitest';
import { downsampleSeries, type TimeSeriesPoint } from './downsample.utils';

describe('downsampleSeries', () => {
  it('returns a copy unchanged when points count is within maxPoints', () => {
    const input: TimeSeriesPoint[] = [
      { ts: 1000, value: 10 },
      { ts: 2000, value: 20 },
      { ts: 3000, value: 15 },
    ];

    const out = downsampleSeries(input, 300);

    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });

  it('caps series at 300 points while preserving first, last, and major spike', () => {
    const input: TimeSeriesPoint[] = Array.from({ length: 1200 }, (_, idx) => ({
      ts: 1_700_000_000_000 + idx * 1000,
      value: idx === 600 ? 950 : 100 + Math.sin(idx / 20) * 15,
    }));

    const out = downsampleSeries(input, 300);

    expect(out.length).toBe(300);
    expect(out[0]).toEqual(input[0]);
    expect(out[out.length - 1]).toEqual(input[input.length - 1]);
    expect(out.some((p) => p.value === 950)).toBe(true);
  });
});
