export type ServiceStatus = 'healthy' | 'degraded' | 'down';

export interface FleetService {
  id: string;
  name: string;
  team: string;
  status: ServiceStatus;
}

export interface ServiceRow extends FleetService {
  p95: number;
  errRate: number;
  rps: number;
  lastUpdatedAt: number;
  statusChangedAt: number;
}
