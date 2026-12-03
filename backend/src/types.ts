export type UserRole = 'operator' | 'viewer';
export type ServiceStatus = 'healthy' | 'degraded' | 'down';
export type RuleMetric = 'p95' | 'errRate' | 'rps';
export type RuleOperator = '>' | '>=' | '<' | '<=';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
}

export interface FleetService {
  id: string;
  name: string;
  team: string;
  status: ServiceStatus;
}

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

export interface HistoryPoint {
  ts: number;
  p95: number;
  errRate: number;
  rps: number;
}

export interface RuleCondition {
  metric: RuleMetric;
  operator: RuleOperator;
  threshold: number;
  durationSec: number;
  warningThreshold?: number;
}

export interface AlertRule {
  id: string;
  name: string;
  conditions: RuleCondition[];
  createdAt: number;
  updatedAt: number;
}

export interface ChaosConfig {
  rate: number;
  ws: 'up' | 'down' | 'silent';
  sse: 'up' | 'down';
  dropPct: number;
  shuffle: boolean;
  dupe: boolean;
  garbagePct: number;
  tokenTtl: number;
  http500Pct: number;
  httpSlowMs: number;
  http429: boolean;
  killSec: number | null;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details: ApiErrorDetail[];
  };
}

