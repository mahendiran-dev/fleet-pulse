import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CONFIG } from '../config/app.constants';
import type { MetricEvent, SnapshotResponse } from '../models/metric.model';
import { StreamIntegrityService } from './stream-integrity.service';

function makeEvent(offset: number, serviceId = 'svc-0001', seq = offset): MetricEvent {
  return {
    type: 'metric',
    offset,
    serviceId,
    seq,
    ts: 1_700_000_000_000 + offset,
    p95: 120,
    errRate: 0.5,
    rps: 900,
    status: 'healthy',
  };
}

describe('StreamIntegrityService', () => {
  let service: StreamIntegrityService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(StreamIntegrityService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    service.reset();
    httpMock.verify();
    vi.useRealTimers();
  });

  it('drops duplicate offsets and duplicate per-service sequence numbers', () => {
    const emitted: MetricEvent[] = [];
    service.orderedEvents$.subscribe((e) => emitted.push(e));

    service.ingestEvent(makeEvent(1, 'svc-0001', 1));
    service.ingestEvent(makeEvent(1, 'svc-0001', 1)); // duplicate offset
    service.ingestEvent(makeEvent(2, 'svc-0001', 1)); // stale seq for svc-0001
    service.ingestEvent(makeEvent(2, 'svc-0001', 2)); // valid next

    expect(emitted.map((e) => e.offset)).toEqual([1, 2]);
    expect(service.counters().duplicatesDropped).toBe(2);
  });

  it('reorders out-of-order events arriving within 1 second', () => {
    const emitted: MetricEvent[] = [];
    service.orderedEvents$.subscribe((e) => emitted.push(e));

    service.ingestEvent(makeEvent(1, 'svc-0001', 1));
    service.ingestEvent(makeEvent(3, 'svc-0003', 1)); // out of order
    service.ingestEvent(makeEvent(2, 'svc-0002', 1)); // fills gap within window

    expect(emitted.map((e) => e.offset)).toEqual([1, 2, 3]);
    expect(service.counters().reorderedApplied).toBe(1);
    expect(service.counters().gapsDetected).toBe(0);
  });

  it('detects missing gap after 1 s and commits events from /metrics/replay', async () => {
    const emitted: MetricEvent[] = [];
    service.orderedEvents$.subscribe((e) => emitted.push(e));

    service.ingestEvent(makeEvent(10, 'svc-0010', 1));
    service.ingestEvent(makeEvent(12, 'svc-0012', 1));

    await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.reorderWindowMs);

    const replayReq = httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/metrics/replay?since=10`);
    replayReq.flush({
      offset: 12,
      events: [makeEvent(11, 'svc-0011', 1), makeEvent(12, 'svc-0012', 1)],
    });

    expect(service.counters().gapsDetected).toBe(1);
    expect(service.counters().replaysSucceeded).toBe(1);
    expect(emitted.map((e) => e.offset)).toEqual([10, 11, 12]);
  });

  it('reloads full snapshot when /metrics/replay returns 410', async () => {
    const snapshots: SnapshotResponse[] = [];
    service.snapshotReloaded$.subscribe((s) => snapshots.push(s));

    service.ingestEvent(makeEvent(10, 'svc-0010', 1));
    service.ingestEvent(makeEvent(15, 'svc-0015', 1));
    await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.reorderWindowMs);

    httpMock
      .expectOne(`${APP_CONFIG.apiBaseUrl}/metrics/replay?since=10`)
      .flush(
        { error: { code: 'replay_too_old', message: 'Too old', details: [] } },
        { status: 410, statusText: 'Gone' },
      );

    const snap: SnapshotResponse = {
      offset: 20,
      ts: 1_700_000_000_999,
      metrics: [makeEvent(20, 'svc-0001', 5)],
    };
    httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`).flush(snap);

    expect(service.counters().snapshotReloads).toBe(1);
    expect(snapshots).toEqual([snap]);
    expect(service.currentOffset).toBe(20);
  });

  it('applies polling snapshots cleanly without inflating duplicate counters', () => {
    const emitted: MetricEvent[] = [];
    service.orderedEvents$.subscribe((e) => emitted.push(e));

    const firstSnap: SnapshotResponse = {
      offset: 100,
      ts: 1_700_000_000_100,
      metrics: [makeEvent(99, 'svc-0001', 1), makeEvent(100, 'svc-0002', 1)],
    };
    service.seedFromSnapshot(firstSnap);

    const secondSnap: SnapshotResponse = {
      offset: 102,
      ts: 1_700_000_002_100,
      metrics: [
        makeEvent(99, 'svc-0001', 1), // unchanged
        makeEvent(102, 'svc-0002', 2), // updated
      ],
    };
    service.applyPollingSnapshot(secondSnap);

    expect(emitted.map((e) => e.serviceId)).toEqual(['svc-0002']);
    expect(service.counters().duplicatesDropped).toBe(0);
    expect(service.currentOffset).toBe(102);
  });

  it('counts malformed JSON and incomplete frames without crashing', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(service.parseRawFrame('{not-json')).toBeNull();
    expect(
      service.parseRawFrame(JSON.stringify({ type: 'metric', serviceId: 'svc-0001' })),
    ).toBeNull();
    expect(service.parseRawFrame(JSON.stringify({ type: 'ping', ts: 123 }))).toEqual({
      type: 'ping',
      ts: 123,
    });
    expect(service.counters().malformedEvents).toBe(2);
  });
});
