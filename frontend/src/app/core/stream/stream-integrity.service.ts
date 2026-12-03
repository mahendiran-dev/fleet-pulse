import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, Subject, catchError, finalize, of, tap } from 'rxjs';
import { APP_CONFIG } from '../config/app.constants';
import type { StreamCounters } from '../models/connection.model';
import type {
  MetricEvent,
  PingEvent,
  ReplayResponse,
  SnapshotResponse,
  StreamEvent,
} from '../models/metric.model';

const VALID_STATUSES = new Set(['healthy', 'degraded', 'down']);

function isMetricEvent(value: unknown): value is MetricEvent {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    v['type'] === 'metric' &&
    typeof v['offset'] === 'number' &&
    typeof v['serviceId'] === 'string' &&
    typeof v['seq'] === 'number' &&
    typeof v['ts'] === 'number' &&
    typeof v['p95'] === 'number' &&
    typeof v['errRate'] === 'number' &&
    typeof v['rps'] === 'number' &&
    typeof v['status'] === 'string' &&
    VALID_STATUSES.has(v['status'])
  );
}

function isPingEvent(value: unknown): value is PingEvent {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return v['type'] === 'ping' && typeof v['ts'] === 'number';
}

@Injectable({ providedIn: 'root' })
export class StreamIntegrityService {
  private readonly http = inject(HttpClient);

  private lastOffset = 0;
  private readonly lastSeqByService = new Map<string, number>();
  private readonly seenOffsets = new Set<number>();
  private readonly reorderBuffer = new Map<number, MetricEvent>();
  private reorderTimer: ReturnType<typeof setTimeout> | null = null;
  private recoveryInFlight = false;

  private readonly orderedEventSubject = new Subject<MetricEvent>();
  private readonly snapshotReloadSubject = new Subject<SnapshotResponse>();

  readonly counters = signal<StreamCounters>({
    duplicatesDropped: 0,
    reorderedApplied: 0,
    gapsDetected: 0,
    replaysSucceeded: 0,
    snapshotReloads: 0,
    malformedEvents: 0,
  });

  readonly orderedEvents$ = this.orderedEventSubject.asObservable();
  readonly snapshotReloaded$ = this.snapshotReloadSubject.asObservable();

  get currentOffset(): number {
    return this.lastOffset;
  }

  seedFromSnapshot(snapshot: SnapshotResponse): void {
    this.clearReorderTimer();
    this.reorderBuffer.clear();
    this.seenOffsets.clear();
    this.lastOffset = snapshot.offset;
    for (const metric of snapshot.metrics) {
      const prev = this.lastSeqByService.get(metric.serviceId) ?? 0;
      if (metric.seq > prev) {
        this.lastSeqByService.set(metric.serviceId, metric.seq);
      }
      this.seenOffsets.add(metric.offset);
    }
    this.trimSeenOffsets();
  }

  applyPollingSnapshot(snapshot: SnapshotResponse): void {
    this.clearReorderTimer();
    this.reorderBuffer.clear();

    for (const metric of snapshot.metrics) {
      const prevSeq = this.lastSeqByService.get(metric.serviceId) ?? 0;
      if (metric.seq > prevSeq) {
        this.commitEvent(metric, false);
      }
    }

    if (snapshot.offset > this.lastOffset) {
      this.lastOffset = snapshot.offset;
    }
    this.trimSeenOffsets();
  }

  parseRawFrame(raw: string): StreamEvent | null {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.recordMalformed(raw);
      return null;
    }

    if (isPingEvent(parsed)) return parsed;
    if (isMetricEvent(parsed)) return parsed;

    this.recordMalformed(raw);
    return null;
  }

  ingestEvent(event: MetricEvent): void {
    if (this.seenOffsets.has(event.offset)) {
      this.bumpCounter('duplicatesDropped');
      return;
    }

    const lastSeq = this.lastSeqByService.get(event.serviceId) ?? 0;
    if (event.seq <= lastSeq) {
      this.bumpCounter('duplicatesDropped');
      return;
    }

    if (this.lastOffset === 0 || event.offset === this.lastOffset + 1) {
      this.commitEvent(event, false);
      this.drainContiguousBuffer();
      return;
    }

    if (event.offset <= this.lastOffset) {
      this.bumpCounter('duplicatesDropped');
      return;
    }

    // Buffer out-of-order events for up to 1 s before requesting a replay.
    this.reorderBuffer.set(event.offset, event);
    if (!this.reorderTimer) {
      this.reorderTimer = setTimeout(() => {
        this.reorderTimer = null;
        this.handleReorderTimeout();
      }, APP_CONFIG.stream.reorderWindowMs);
    }
  }

  recoverGap(sinceOffset: number): void {
    if (this.recoveryInFlight) return;
    this.recoveryInFlight = true;

    this.fetchReplayOrSnapshot(sinceOffset)
      .pipe(
        finalize(() => {
          this.recoveryInFlight = false;
        }),
      )
      .subscribe();
  }

  reset(): void {
    this.clearReorderTimer();
    this.reorderBuffer.clear();
    this.seenOffsets.clear();
    this.lastSeqByService.clear();
    this.lastOffset = 0;
    this.recoveryInFlight = false;
  }

  private handleReorderTimeout(): void {
    this.drainContiguousBuffer();
    if (this.reorderBuffer.size === 0) return;

    this.bumpCounter('gapsDetected');
    this.recoverGap(this.lastOffset);
  }

  private drainContiguousBuffer(): void {
    let drained = false;
    for (const offset of this.reorderBuffer.keys()) {
      if (offset <= this.lastOffset) {
        this.reorderBuffer.delete(offset);
      }
    }
    while (this.reorderBuffer.has(this.lastOffset + 1)) {
      const next = this.reorderBuffer.get(this.lastOffset + 1)!;
      this.reorderBuffer.delete(this.lastOffset + 1);
      this.commitEvent(next, true);
      drained = true;
    }
    if ((drained || this.reorderBuffer.size === 0) && this.reorderBuffer.size === 0) {
      this.clearReorderTimer();
    }
  }

  private commitEvent(event: MetricEvent, fromReorder: boolean): void {
    const lastSeq = this.lastSeqByService.get(event.serviceId) ?? 0;
    if (event.seq <= lastSeq || this.seenOffsets.has(event.offset)) {
      this.bumpCounter('duplicatesDropped');
      return;
    }

    this.seenOffsets.add(event.offset);
    this.trimSeenOffsets();
    this.lastSeqByService.set(event.serviceId, event.seq);
    if (event.offset > this.lastOffset) {
      this.lastOffset = event.offset;
    }
    if (fromReorder) {
      this.bumpCounter('reorderedApplied');
    }
    this.orderedEventSubject.next(event);
  }

  private fetchReplayOrSnapshot(sinceOffset: number): Observable<unknown> {
    return this.http
      .get<ReplayResponse>(`${APP_CONFIG.apiBaseUrl}/metrics/replay`, {
        params: { since: String(sinceOffset) },
      })
      .pipe(
        tap((res) => {
          const ordered = [...res.events].sort((a, b) => a.offset - b.offset);
          for (const event of ordered) {
            this.commitEvent(event, false);
          }
          if (res.offset > this.lastOffset) {
            this.lastOffset = res.offset;
          }
          this.drainContiguousBuffer();
          this.bumpCounter('replaysSucceeded');
        }),
        catchError((err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 410) {
            return this.reloadFullSnapshot();
          }
          return of(null);
        }),
      );
  }

  private reloadFullSnapshot(): Observable<SnapshotResponse | null> {
    return this.http.get<SnapshotResponse>(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`).pipe(
      tap((snapshot) => {
        this.seedFromSnapshot(snapshot);
        this.bumpCounter('snapshotReloads');
        this.snapshotReloadSubject.next(snapshot);
      }),
      catchError(() => of(null)),
    );
  }

  private recordMalformed(raw: string): void {
    this.bumpCounter('malformedEvents');
    console.warn('[StreamIntegrity] Dropped malformed frame:', raw.slice(0, 120));
  }

  private bumpCounter(key: keyof StreamCounters): void {
    this.counters.update((curr) => ({ ...curr, [key]: curr[key] + 1 }));
  }

  private trimSeenOffsets(): void {
    if (this.seenOffsets.size <= 15_000) return;
    const minKeep = this.lastOffset - 10_000;
    for (const offset of this.seenOffsets) {
      if (offset < minKeep) {
        this.seenOffsets.delete(offset);
      }
    }
  }

  private clearReorderTimer(): void {
    if (this.reorderTimer) {
      clearTimeout(this.reorderTimer);
      this.reorderTimer = null;
    }
  }
}
