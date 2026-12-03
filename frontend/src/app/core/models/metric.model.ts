import type { ServiceStatus } from './service.model';

export interface MetricEvent {
  type: 'metric';
  offset: number;
  serviceId: string;
  seq: number;
  ts: number;
  p95: number;
  errRate: number;
  rps: number;
  status: ServiceStatus;
}

export interface PingEvent {
  type: 'ping';
  ts: number;
}

export type StreamEvent = MetricEvent | PingEvent;

export interface SnapshotResponse {
  offset: number;
  ts: number;
  metrics: MetricEvent[];
}

export interface HistoryPoint {
  ts: number;
  p95: number;
  errRate: number;
  rps: number;
}

export interface HistoryResponse {
  serviceId: string;
  points: HistoryPoint[];
}

export interface ReplayResponse {
  events: MetricEvent[];
  offset: number;
}
