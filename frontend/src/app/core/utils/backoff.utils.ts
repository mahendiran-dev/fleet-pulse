export function computeBackoffMs(
  attempt: number,
  baseMs: number,
  capMs: number,
  jitterRatio = 0.25,
  randomFn: () => number = Math.random,
): number {
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt - 1));
  const spread = exp * jitterRatio;
  const jitter = (randomFn() * 2 - 1) * spread;
  return Math.max(0, Math.round(Math.min(capMs, exp + jitter)));
}
