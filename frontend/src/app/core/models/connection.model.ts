export type TransportKind = 'websocket' | 'sse' | 'polling';

export type ConnectionPhase = 'connected' | 'reconnecting' | 'offline';

export interface ConnectionHealth {
  transport: TransportKind;
  phase: ConnectionPhase;
  reconnectInSec: number | null;
  lastEventAt: number | null;
  isStale: boolean;
}

export interface StreamCounters {
  duplicatesDropped: number;
  reorderedApplied: number;
  gapsDetected: number;
  replaysSucceeded: number;
  snapshotReloads: number;
  malformedEvents: number;
}
