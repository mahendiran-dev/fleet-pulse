import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../auth/auth.store';
import { APP_CONFIG } from '../config/app.constants';
import type { TransportKind } from '../models/connection.model';
import { StreamManagerService } from './stream-manager.service';
import { STREAM_TRANSPORTS, type StreamTransport, type TransportPacket } from './stream-transport';

class FakeTransport implements StreamTransport {
  connectCalls = 0;
  private readonly streamQueue: Array<Subject<TransportPacket>> = [];

  constructor(
    readonly kind: TransportKind,
    readonly priority: number,
  ) {}

  connect(): Observable<TransportPacket> {
    this.connectCalls += 1;
    const subj = new Subject<TransportPacket>();
    this.streamQueue.push(subj);
    return subj.asObservable();
  }

  latest(): Subject<TransportPacket> {
    return this.streamQueue[this.streamQueue.length - 1];
  }
}

describe('StreamManagerService', () => {
  let ws: FakeTransport;
  let sse: FakeTransport;
  let polling: FakeTransport;
  let manager: StreamManagerService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    ws = new FakeTransport('websocket', 0);
    sse = new FakeTransport('sse', 1);
    polling = new FakeTransport('polling', 2);

    const authStub = {
      accessToken: 'atk-test',
      isTokenExpired: () => false,
      refreshAccessToken: () => new Subject(),
      sessionEnded$: new Subject<void>(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: authStub },
        { provide: STREAM_TRANSPORTS, useValue: ws, multi: true },
        { provide: STREAM_TRANSPORTS, useValue: sse, multi: true },
        { provide: STREAM_TRANSPORTS, useValue: polling, multi: true },
      ],
    });

    manager = TestBed.inject(StreamManagerService);
  });

  afterEach(() => {
    manager.stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('falls back WS -> SSE -> Polling after 3 consecutive failures each, then climbs back up', async () => {
    manager.start();
    expect(manager.health().transport).toBe('websocket');

    // 3 WS failures -> switches to SSE
    for (let i = 0; i < APP_CONFIG.stream.maxFailuresBeforeFallback; i++) {
      ws.latest().error(new Error('ws down'));
      const waitMs = APP_CONFIG.stream.reconnectBaseMs * 2 ** i;
      await vi.advanceTimersByTimeAsync(waitMs);
    }
    expect(manager.health().transport).toBe('sse');

    // 3 SSE failures -> switches to Polling
    for (let i = 0; i < APP_CONFIG.stream.maxFailuresBeforeFallback; i++) {
      sse.latest().error(new Error('sse down'));
      const waitMs = APP_CONFIG.stream.reconnectBaseMs * 2 ** (i + 3);
      await vi.advanceTimersByTimeAsync(waitMs);
    }
    expect(manager.health().transport).toBe('polling');
    polling.latest().next({ kind: 'open' });
    expect(manager.health().phase).toBe('connected');

    // Climb-back timer fires every 30 s: WS recovers -> probe succeeds -> reconnects on websocket
    await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.climbBackIntervalMs);
    ws.latest().next({ kind: 'open' }); // probe opens
    ws.latest().next({ kind: 'open' }); // promoted WS connection opens
    expect(manager.health().transport).toBe('websocket');
    expect(manager.health().phase).toBe('connected');
  });

  it('climbs back from Polling to SSE when WebSocket remains down', async () => {
    manager.start();
    for (let i = 0; i < APP_CONFIG.stream.maxFailuresBeforeFallback; i++) {
      ws.latest().error(new Error('ws down'));
      await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.reconnectBaseMs * 2 ** i);
    }
    for (let i = 0; i < APP_CONFIG.stream.maxFailuresBeforeFallback; i++) {
      sse.latest().error(new Error('sse down'));
      await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.reconnectBaseMs * 2 ** (i + 3));
    }
    polling.latest().next({ kind: 'open' });
    expect(manager.health().transport).toBe('polling');

    await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.climbBackIntervalMs);
    ws.latest().error(new Error('ws still down')); // probe WS fails -> falls back to probing SSE
    sse.latest().next({ kind: 'open' }); // SSE probe succeeds
    sse.latest().next({ kind: 'open' }); // promoted SSE connection opens

    expect(manager.health().transport).toBe('sse');
    expect(manager.health().phase).toBe('connected');
  });

  it('stops reconnecting while browser is offline and reconnects immediately when online', () => {
    manager.start();
    ws.latest().next({ kind: 'open' });
    const callsBeforeOffline = ws.connectCalls;

    window.dispatchEvent(new Event('offline'));
    expect(manager.health().phase).toBe('offline');

    vi.advanceTimersByTime(60_000);
    expect(ws.connectCalls).toBe(callsBeforeOffline);

    window.dispatchEvent(new Event('online'));
    expect(ws.connectCalls).toBe(callsBeforeOffline + 1);
  });

  it('detects 2 missed heartbeats (~10 s) and triggers reconnect', async () => {
    manager.start();
    ws.latest().next({ kind: 'open' });
    expect(manager.health().phase).toBe('connected');

    await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.pingIntervalMs * 2);
    expect(manager.health().phase).toBe('reconnecting');
  });

  it('marks data stale after 10 s without valid events', async () => {
    manager.start();
    ws.latest().next({ kind: 'open' });
    ws.latest().next({ kind: 'raw', payload: JSON.stringify({ type: 'ping', ts: Date.now() }) });
    expect(manager.health().isStale).toBe(false);

    await vi.advanceTimersByTimeAsync(APP_CONFIG.stream.staleThresholdMs + 1_100);
    expect(manager.health().isStale).toBe(true);
  });
});
