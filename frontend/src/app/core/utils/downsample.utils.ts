export interface TimeSeriesPoint {
  ts: number;
  value: number;
}

/**
 * Largest-Triangle-Three-Buckets (LTTB) downsampling keeps visual peaks
 * and valleys intact while capping rendered chart points at `maxPoints`.
 */
export function downsampleSeries(
  points: readonly TimeSeriesPoint[],
  maxPoints: number,
): TimeSeriesPoint[] {
  if (maxPoints < 3 || points.length <= maxPoints) {
    return points.slice();
  }

  const sampled: TimeSeriesPoint[] = [points[0]];
  const bucketSize = (points.length - 2) / (maxPoints - 2);
  let anchorIndex = 0;

  for (let i = 0; i < maxPoints - 2; i++) {
    const bucketStart = Math.floor((i + 1) * bucketSize) + 1;
    const bucketEnd = Math.min(points.length - 1, Math.floor((i + 2) * bucketSize) + 1);

    const nextStart = Math.floor((i + 2) * bucketSize) + 1;
    const nextEnd = Math.min(points.length, Math.floor((i + 3) * bucketSize) + 1);

    let avgTs = 0;
    let avgVal = 0;
    const nextCount = Math.max(1, nextEnd - nextStart);
    for (let j = nextStart; j < nextEnd; j++) {
      avgTs += points[j].ts;
      avgVal += points[j].value;
    }
    avgTs /= nextCount;
    avgVal /= nextCount;

    const anchor = points[anchorIndex];
    let bestArea = -1;
    let bestIdx = bucketStart;

    for (let j = bucketStart; j < bucketEnd; j++) {
      const area = Math.abs(
        (anchor.ts - avgTs) * (points[j].value - anchor.value) -
          (anchor.ts - points[j].ts) * (avgVal - anchor.value),
      );
      if (area > bestArea) {
        bestArea = area;
        bestIdx = j;
      }
    }

    sampled.push(points[bestIdx]);
    anchorIndex = bestIdx;
  }

  sampled.push(points[points.length - 1]);
  return sampled;
}
