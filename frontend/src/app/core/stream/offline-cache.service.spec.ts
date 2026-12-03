import { beforeEach, describe, expect, it } from 'vitest';
import type { SnapshotResponse } from '../models/metric.model';
import type { AlertRule } from '../models/rule.model';
import type { FleetService } from '../models/service.model';
import { OfflineCacheService } from './offline-cache.service';

describe('OfflineCacheService', () => {
  let service: OfflineCacheService;

  beforeEach(() => {
    localStorage.clear();
    service = new OfflineCacheService();
  });

  it('persists and restores fleet snapshot and alert rules', () => {
    const services: FleetService[] = [
      { id: 'svc-0001', name: 'payments-api-1', team: 'payments', status: 'healthy' },
    ];
    const snapshot: SnapshotResponse = {
      offset: 42,
      ts: 1_700_000_000_000,
      metrics: [
        {
          type: 'metric',
          offset: 42,
          serviceId: 'svc-0001',
          seq: 1,
          ts: 1_700_000_000_000,
          p95: 120,
          errRate: 0.2,
          rps: 900,
          status: 'healthy',
        },
      ],
    };
    const rules: AlertRule[] = [
      {
        id: 'r-1',
        name: 'Latency',
        conditions: [{ metric: 'p95', operator: '>', threshold: 500, durationSec: 30 }],
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    service.saveSnapshot(services, snapshot);
    service.saveRules(rules);

    expect(service.loadSnapshot()?.services).toEqual(services);
    expect(service.loadSnapshot()?.snapshot).toEqual(snapshot);
    expect(service.loadRules()?.rules).toEqual(rules);
  });

  it('returns null on corrupted cache payloads', () => {
    localStorage.setItem('fleet_pulse_snapshot_cache_v1', '{broken-json');
    expect(service.loadSnapshot()).toBeNull();
  });
});
