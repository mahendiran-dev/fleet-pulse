import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../../shared/services/notification.service';
import { AuthStore } from '../auth/auth.store';
import type { MetricEvent } from '../models/metric.model';
import type { AlertRule } from '../models/rule.model';
import { IncidentStore } from './incident.store';
import { StreamManagerService } from './stream-manager.service';

function metric(serviceId: string, ts: number, p95: number): MetricEvent {
  return {
    type: 'metric',
    offset: ts,
    serviceId,
    seq: ts,
    ts,
    p95,
    errRate: 0.2,
    rps: 800,
    status: p95 > 500 ? 'degraded' : 'healthy',
  };
}

describe('IncidentStore', () => {
  let events$: Subject<MetricEvent>;
  let snackBarOpen: ReturnType<typeof vi.fn>;
  let store: IncidentStore;

  const rule: AlertRule = {
    id: 'r-1',
    name: 'High latency',
    conditions: [{ metric: 'p95', operator: '>', threshold: 500, durationSec: 10 }],
    createdAt: 1,
    updatedAt: 1,
  };

  beforeEach(() => {
    events$ = new Subject<MetricEvent>();
    snackBarOpen = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: { sessionEnded$: new Subject<void>() } },
        {
          provide: StreamManagerService,
          useValue: {
            events$: events$.asObservable(),
            snapshotReloaded$: new Subject().asObservable(),
          },
        },
        { provide: NotificationService, useValue: { warning: snackBarOpen } },
      ],
    });

    store = TestBed.inject(IncidentStore);
    store.setRules([rule]);
  });

  it('fires once after durationSec is exceeded and deduplicates ongoing breaches', () => {
    events$.next(metric('svc-0001', 1_000, 600)); // breach starts
    expect(store.incidents()).toHaveLength(0);

    events$.next(metric('svc-0001', 9_000, 620)); // 8 s < 10 s
    expect(store.incidents()).toHaveLength(0);

    events$.next(metric('svc-0001', 11_500, 650)); // 10.5 s >= 10 s -> fires
    expect(store.incidents()).toHaveLength(1);
    expect(snackBarOpen).toHaveBeenCalledTimes(1);

    events$.next(metric('svc-0001', 15_000, 700)); // ongoing -> deduplicated
    expect(store.incidents()).toHaveLength(1);
    expect(snackBarOpen).toHaveBeenCalledTimes(1);

    // Clears when healthy, then can fire again on a fresh breach
    events$.next(metric('svc-0001', 16_000, 120));
    events$.next(metric('svc-0001', 20_000, 610));
    events$.next(metric('svc-0001', 31_000, 640));
    expect(store.incidents()).toHaveLength(2);
  });
});
