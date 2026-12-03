export const APP_CONFIG = {
  apiBaseUrl: 'http://localhost:4000',
  secondaryApiBaseUrl: 'http://localhost:4001',
  wsBaseUrl: 'ws://localhost:4000',

  http: {
    timeoutMs: 10_000,
    maxRetries: 3,
    baseRetryDelayMs: 300,
    retryableStatuses: [0, 429, 502, 503, 504] as readonly number[],
  },

  circuitBreaker: {
    failureThreshold: 5,
    failureWindowMs: 30_000,
    openDurationMs: 20_000,
  },

  telemetry: {
    maxReportsPerMinute: 5,
    dedupeWindowMs: 10_000,
  },

  stream: {
    connectTimeoutMs: 5_000,
    maxFailuresBeforeFallback: 3,
    climbBackIntervalMs: 30_000,
    pollingIntervalMs: 2_000,
    pingIntervalMs: 5_000,
    missedPingsThreshold: 2,
    reconnectBaseMs: 1_000,
    reconnectCapMs: 30_000,
    reconnectJitterRatio: 0.25,
    reorderWindowMs: 1_000,
    staleThresholdMs: 10_000,
    uiFlushIntervalMs: 100,
  },

  charts: {
    defaultHistoryMinutes: 15,
    maxPointsPerSeries: 300,
  },
} as const;
