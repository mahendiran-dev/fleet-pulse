import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import { APP_CONFIG } from '../config/app.constants';
import type { MetricEvent, SnapshotResponse } from '../models/metric.model';
import type { FleetService, ServiceRow } from '../models/service.model';
import { OfflineCacheService } from './offline-cache.service';
import { StreamIntegrityService } from './stream-integrity.service';
import { StreamManagerService } from './stream-manager.service';

@Injectable({ providedIn: 'root' })
export class FleetStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStore);
  private readonly stream = inject(StreamManagerService);
  private readonly integrity = inject(StreamIntegrityService);
  private readonly offlineCache = inject(OfflineCacheService);

  private readonly rowMap = new Map<string, ServiceRow>();
  private readonly pendingEvents = new Map<string, MetricEvent>();
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  readonly rows = signal<ServiceRow[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly cachedSnapshotAt = signal<number | null>(null);

  constructor() {
    this.auth.sessionEnded$.subscribe(() => this.stop());

    this.stream.events$.subscribe((event) => {
      this.pendingEvents.set(event.serviceId, event);
    });

    this.stream.snapshotReloaded$.subscribe((snapshot) => {
      this.applySnapshot(snapshot);
    });
  }

  async initialize(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const [services, snapshot] = await Promise.all([
        firstValueFrom(this.http.get<FleetService[]>(`${APP_CONFIG.apiBaseUrl}/services`)),
        firstValueFrom(
          this.http.get<SnapshotResponse>(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`),
        ),
      ]);

      this.cachedSnapshotAt.set(null);
      this.offlineCache.saveSnapshot(services, snapshot);
      this.hydrateRows(services, snapshot);
      this.startUiBatchFlusher();
      this.stream.start();
    } catch {
      const cached = this.offlineCache.loadSnapshot();
      if (cached) {
        this.cachedSnapshotAt.set(cached.savedAt);
        this.hydrateRows(cached.services, cached.snapshot);
        this.startUiBatchFlusher();
        this.stream.start();
      } else {
        this.error.set('Failed to load initial fleet snapshot');
      }
    } finally {
      this.loading.set(false);
    }
  }

  private hydrateRows(services: FleetService[], snapshot: SnapshotResponse): void {
    this.rowMap.clear();
    for (const svc of services) {
      this.rowMap.set(svc.id, {
        ...svc,
        p95: 0,
        errRate: 0,
        rps: 0,
        lastUpdatedAt: snapshot.ts,
        statusChangedAt: 0,
      });
    }

    this.integrity.seedFromSnapshot(snapshot);
    this.applySnapshot(snapshot);
  }

  getById(serviceId: string): ServiceRow | undefined {
    return this.rowMap.get(serviceId);
  }

  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.pendingEvents.clear();
    this.rowMap.clear();
    this.rows.set([]);
    this.error.set(null);
    this.cachedSnapshotAt.set(null);
    this.stream.stop();
  }

  private applySnapshot(snapshot: SnapshotResponse): void {
    if (this.cachedSnapshotAt() !== null && snapshot.ts > 0) {
      this.cachedSnapshotAt.set(null);
    }
    for (const metric of snapshot.metrics) {
      this.mergeMetric(metric);
    }
    this.rows.set(Array.from(this.rowMap.values()));
  }

  private startUiBatchFlusher(): void {
    if (this.flushTimer) return;
    // Batch up to 2,000 events/sec into ~10 UI updates/sec to keep main-thread frame times smooth.
    this.flushTimer = setInterval(() => {
      if (this.pendingEvents.size === 0) return;
      for (const event of this.pendingEvents.values()) {
        this.mergeMetric(event);
      }
      this.pendingEvents.clear();
      this.rows.set(Array.from(this.rowMap.values()));
    }, APP_CONFIG.stream.uiFlushIntervalMs);
  }

  private mergeMetric(event: MetricEvent): void {
    const existing = this.rowMap.get(event.serviceId);
    if (!existing) return;

    const statusChanged = existing.status !== event.status;
    this.rowMap.set(event.serviceId, {
      ...existing,
      p95: event.p95,
      errRate: event.errRate,
      rps: event.rps,
      status: event.status,
      lastUpdatedAt: event.ts,
      statusChangedAt: statusChanged ? Date.now() : existing.statusChangedAt,
    });
  }
}
