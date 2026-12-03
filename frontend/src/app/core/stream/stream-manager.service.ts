import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Subscription, takeUntil } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import { APP_CONFIG } from '../config/app.constants';
import type { ConnectionHealth, TransportKind } from '../models/connection.model';
import type { SnapshotResponse } from '../models/metric.model';
import { computeBackoffMs } from '../utils/backoff.utils';
import { StreamIntegrityService } from './stream-integrity.service';
import { STREAM_TRANSPORTS, StreamTransportError, type StreamTransport } from './stream-transport';

@Injectable({ providedIn: 'root' })
export class StreamManagerService {
  private readonly transports = [...inject(STREAM_TRANSPORTS)].sort(
    (a, b) => a.priority - b.priority,
  );
  private readonly integrity = inject(StreamIntegrityService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  private activeIndex = 0;
  private consecutiveFailures = 0;
  private totalAttempts = 0;
  private running = false;

  private activeSub: Subscription | null = null;
  private probeSub: Subscription | null = null;
  private staleThresholdMs: number = APP_CONFIG.stream.staleThresholdMs;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private climbBackTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private staleCheckTimer: ReturnType<typeof setInterval> | null = null;
  private missedPings = 0;

  private readonly healthState = signal<ConnectionHealth>({
    transport: this.transports[0]?.kind ?? 'websocket',
    phase: 'reconnecting',
    reconnectInSec: null,
    lastEventAt: null,
    isStale: false,
  });

  readonly health = this.healthState.asReadonly();
  readonly events$ = this.integrity.orderedEvents$;
  readonly snapshotReloaded$ = this.integrity.snapshotReloaded$;
  readonly counters = this.integrity.counters;

  constructor() {
    this.auth.sessionEnded$.subscribe(() => this.stop());

    if (typeof window !== 'undefined') {
      const onOnline = () => {
        if (!this.running) return;
        this.clearReconnectTimers();
        this.consecutiveFailures = 0;
        this.connectCurrent();
      };
      const onOffline = () => {
        if (!this.running) return;
        this.teardownConnection();
        this.clearReconnectTimers();
        this.patchHealth({ phase: 'offline', reconnectInSec: null });
      };
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);

      this.destroyRef.onDestroy(() => {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        this.stop();
      });
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.activeIndex = 0;
    this.consecutiveFailures = 0;
    this.totalAttempts = 0;

    this.staleCheckTimer = setInterval(() => this.refreshStaleFlag(), 1_000);
    this.climbBackTimer = setInterval(
      () => this.tryClimbBack(),
      APP_CONFIG.stream.climbBackIntervalMs,
    );

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.patchHealth({ phase: 'offline', reconnectInSec: null });
      return;
    }

    this.connectCurrent();
  }

  stop(): void {
    this.running = false;
    this.teardownConnection();
    this.clearReconnectTimers();
    if (this.climbBackTimer) {
      clearInterval(this.climbBackTimer);
      this.climbBackTimer = null;
    }
    if (this.staleCheckTimer) {
      clearInterval(this.staleCheckTimer);
      this.staleCheckTimer = null;
    }
    this.integrity.reset();
  }

  setStaleThresholdSeconds(seconds: number): void {
    if (Number.isFinite(seconds) && seconds >= 5) {
      this.staleThresholdMs = seconds * 1000;
      this.refreshStaleFlag();
    }
  }

  private connectCurrent(): void {
    if (!this.running) return;
    const transport = this.transports[this.activeIndex];
    if (!transport) return;

    if (this.auth.isTokenExpired()) {
      this.teardownConnection();
      this.patchHealth({ transport: transport.kind, phase: 'reconnecting', reconnectInSec: null });
      this.activeSub = this.auth
        .refreshAccessToken()
        .pipe(takeUntil(this.auth.sessionEnded$))
        .subscribe({
          next: (session) => this.openTransport(transport, session.accessToken),
          error: () => this.onTransportFailure(),
        });
      return;
    }

    const token = this.auth.accessToken;
    if (!token) return;
    this.openTransport(transport, token);
  }

  private openTransport(transport: StreamTransport, token: string): void {
    if (!this.running) return;
    this.teardownConnection();
    this.patchHealth({ transport: transport.kind, phase: 'reconnecting', reconnectInSec: null });

    this.activeSub = transport
      .connect(token)
      .pipe(takeUntil(this.auth.sessionEnded$))
      .subscribe({
        next: (packet) => {
          if (packet.kind === 'open') {
            this.onTransportOpen(transport.kind);
          } else if (packet.kind === 'raw') {
            this.onRawPayload(packet.payload);
          } else if (packet.kind === 'snapshot') {
            this.onSnapshotPayload(packet.payload as SnapshotResponse);
          }
        },
        error: (err: unknown) => this.onTransportFailure(err),
      });
  }

  private onTransportOpen(kind: TransportKind): void {
    const prevOffset = this.integrity.currentOffset;
    this.consecutiveFailures = 0;
    this.totalAttempts = 0;
    this.missedPings = 0;
    this.patchHealth({ transport: kind, phase: 'connected', reconnectInSec: null });
    this.startHeartbeatMonitor(kind);

    if (prevOffset > 0 && kind !== 'polling') {
      this.integrity.recoverGap(prevOffset);
    }
  }

  private onRawPayload(payload: string): void {
    const frame = this.integrity.parseRawFrame(payload);
    if (!frame) return;

    this.missedPings = 0;
    this.markActivity();
    if (frame.type === 'metric') {
      this.integrity.ingestEvent(frame);
    }
  }

  private onSnapshotPayload(snapshot: SnapshotResponse): void {
    this.missedPings = 0;
    this.markActivity();
    this.integrity.applyPollingSnapshot(snapshot);
  }

  private onTransportFailure(err?: unknown): void {
    this.teardownConnection();
    if (!this.running) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.patchHealth({ phase: 'offline', reconnectInSec: null });
      return;
    }

    if (err instanceof StreamTransportError && err.authFailed) {
      this.auth
        .refreshAccessToken()
        .pipe(takeUntil(this.auth.sessionEnded$))
        .subscribe({
          next: () => this.connectCurrent(),
          error: () => {
            // AuthStore.refreshAccessToken handles logout on refresh failure.
          },
        });
      return;
    }

    this.consecutiveFailures += 1;
    this.totalAttempts += 1;

    if (
      this.consecutiveFailures >= APP_CONFIG.stream.maxFailuresBeforeFallback &&
      this.activeIndex < this.transports.length - 1
    ) {
      this.activeIndex += 1;
      this.consecutiveFailures = 0;
    }

    const delayMs = computeBackoffMs(
      this.totalAttempts,
      APP_CONFIG.stream.reconnectBaseMs,
      APP_CONFIG.stream.reconnectCapMs,
      APP_CONFIG.stream.reconnectJitterRatio,
    );
    this.scheduleReconnect(delayMs);
  }

  private scheduleReconnect(delayMs: number): void {
    this.clearReconnectTimers();
    let remainingSec = Math.max(1, Math.ceil(delayMs / 1000));
    this.patchHealth({
      transport: this.transports[this.activeIndex]?.kind ?? 'websocket',
      phase: 'reconnecting',
      reconnectInSec: remainingSec,
    });

    this.countdownTimer = setInterval(() => {
      remainingSec = Math.max(0, remainingSec - 1);
      this.patchHealth({ reconnectInSec: remainingSec });
    }, 1_000);

    this.reconnectTimer = setTimeout(() => {
      this.clearReconnectTimers();
      this.connectCurrent();
    }, delayMs);
  }

  private tryClimbBack(probeIndex = 0): void {
    if (!this.running || this.activeIndex === 0 || probeIndex >= this.activeIndex) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const higherTransport: StreamTransport | undefined = this.transports[probeIndex];
    if (!higherTransport) return;

    if (this.auth.isTokenExpired()) {
      this.probeSub?.unsubscribe();
      this.probeSub = this.auth
        .refreshAccessToken()
        .pipe(takeUntil(this.auth.sessionEnded$))
        .subscribe({
          next: (session) => this.probeTransport(higherTransport, probeIndex, session.accessToken),
          error: () => {
            // AuthStore handles logout if refresh fails.
          },
        });
      return;
    }

    const token = this.auth.accessToken;
    if (!token) return;
    this.probeTransport(higherTransport, probeIndex, token);
  }

  private probeTransport(transport: StreamTransport, probeIndex: number, token: string): void {
    this.probeSub?.unsubscribe();
    this.probeSub = transport
      .connect(token)
      .pipe(takeUntil(this.auth.sessionEnded$))
      .subscribe({
        next: (packet) => {
          if (packet.kind === 'open') {
            this.probeSub?.unsubscribe();
            this.probeSub = null;
            this.activeIndex = probeIndex;
            this.consecutiveFailures = 0;
            this.connectCurrent();
          }
        },
        error: () => {
          this.probeSub?.unsubscribe();
          this.probeSub = null;
          if (probeIndex + 1 < this.activeIndex) {
            this.tryClimbBack(probeIndex + 1);
          }
        },
      });
  }

  private startHeartbeatMonitor(kind: TransportKind): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (kind === 'polling') return;

    this.heartbeatTimer = setInterval(() => {
      this.missedPings += 1;
      if (this.missedPings >= APP_CONFIG.stream.missedPingsThreshold) {
        this.onTransportFailure();
      }
    }, APP_CONFIG.stream.pingIntervalMs);
  }

  private markActivity(): void {
    this.patchHealth({ lastEventAt: Date.now(), isStale: false });
  }

  private refreshStaleFlag(): void {
    const last = this.healthState().lastEventAt;
    if (last === null) return;
    const stale = Date.now() - last > this.staleThresholdMs;
    if (stale !== this.healthState().isStale) {
      this.patchHealth({ isStale: stale });
    }
  }

  private teardownConnection(): void {
    this.activeSub?.unsubscribe();
    this.activeSub = null;
    this.probeSub?.unsubscribe();
    this.probeSub = null;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearReconnectTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private patchHealth(patch: Partial<ConnectionHealth>): void {
    this.healthState.update((curr) => ({ ...curr, ...patch }));
  }
}
