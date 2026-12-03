import crypto from 'node:crypto';
import type { AlertRule, AuthUser, FleetService, HistoryPoint, MetricEvent, ServiceStatus } from '../types.js';

const SERVICE_COUNT = 2000;
const REPLAY_WINDOW_MS = 6 * 60 * 1000;
const TEAMS = ['payments', 'checkout', 'identity', 'search', 'orders', 'billing', 'edge', 'analytics'];
const PREFIXES = ['api', 'worker', 'gateway', 'cache', 'sync', 'ingest', 'router', 'store'];

export const TEST_USERS: Record<string, { password: string; user: AuthUser }> = {
  'operator@pulse.dev': {
    password: 'pulse123',
    user: { id: 'u-1', email: 'operator@pulse.dev', role: 'operator' },
  },
  'viewer@pulse.dev': {
    password: 'pulse123',
    user: { id: 'u-2', email: 'viewer@pulse.dev', role: 'viewer' },
  },
};

export interface TokenSession {
  user: AuthUser;
  expiresAt: number;
}

export class MockStore {
  readonly services: FleetService[] = [];
  readonly latestMetrics = new Map<string, MetricEvent>();
  readonly perServiceSeq = new Map<string, number>();
  readonly rules = new Map<string, AlertRule>();
  readonly idempotencyCache = new Map<string, AlertRule>();
  readonly accessTokens = new Map<string, TokenSession>();
  readonly refreshTokens = new Map<string, AuthUser>();
  readonly usedRefreshTokens = new Set<string>();

  private replayLog: MetricEvent[] = [];
  private globalOffset = 0;

  constructor() {
    this.seedServices();
    this.seedRules();
  }

  get currentOffset(): number {
    return this.globalOffset;
  }

  issueTokens(user: AuthUser, ttlSeconds: number) {
    const accessToken = `atk_${crypto.randomBytes(16).toString('hex')}`;
    const refreshToken = `rtk_${crypto.randomBytes(16).toString('hex')}`;
    this.accessTokens.set(accessToken, {
      user,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    this.refreshTokens.set(refreshToken, user);
    return { accessToken, refreshToken, expiresIn: ttlSeconds, user };
  }

  recordMetric(serviceId: string, p95: number, errRate: number, rps: number, status: ServiceStatus): MetricEvent {
    this.globalOffset += 1;
    const nextSeq = (this.perServiceSeq.get(serviceId) ?? 0) + 1;
    this.perServiceSeq.set(serviceId, nextSeq);

    const event: MetricEvent = {
      type: 'metric',
      offset: this.globalOffset,
      serviceId,
      seq: nextSeq,
      ts: Date.now(),
      p95,
      errRate,
      rps,
      status,
    };

    this.latestMetrics.set(serviceId, event);
    const service = this.services[Number(serviceId.slice(4)) - 1];
    if (service) service.status = status;

    this.replayLog.push(event);
    this.trimReplayLog();
    return event;
  }

  getReplaySince(since: number): { tooOld: boolean; events: MetricEvent[]; offset: number } {
    const oldestKept = this.replayLog[0]?.offset ?? this.globalOffset;
    if (since < oldestKept - 1) {
      return { tooOld: true, events: [], offset: this.globalOffset };
    }
    const events = this.replayLog.filter((evt) => evt.offset > since);
    return { tooOld: false, events, offset: this.globalOffset };
  }

  buildHistory(serviceId: string, minutes: number): HistoryPoint[] {
    const clampedMinutes = Math.max(1, Math.min(60, minutes));
    const totalPoints = clampedMinutes * 60;
    const now = Date.now();
    const base = this.latestMetrics.get(serviceId);
    const baseP95 = base?.p95 ?? 120;
    const baseErr = base?.errRate ?? 0.5;
    const baseRps = base?.rps ?? 900;

    const points: HistoryPoint[] = new Array(totalPoints);
    for (let i = 0; i < totalPoints; i++) {
      const ts = now - (totalPoints - 1 - i) * 1000;
      const wave = Math.sin(i / 25);
      points[i] = {
        ts,
        p95: Math.max(10, Math.round(baseP95 + wave * 25 + (Math.random() - 0.5) * 18)),
        errRate: Math.max(0, Number((baseErr + Math.max(0, wave) * 0.4 + (Math.random() - 0.5) * 0.3).toFixed(2))),
        rps: Math.max(10, Math.round(baseRps + wave * 110 + (Math.random() - 0.5) * 80)),
      };
    }
    return points;
  }

  private trimReplayLog(): void {
    const cutoff = Date.now() - REPLAY_WINDOW_MS;
    if (this.replayLog.length > 5000 && this.replayLog[0] && this.replayLog[0].ts < cutoff) {
      let idx = 0;
      while (idx < this.replayLog.length && this.replayLog[idx].ts < cutoff) {
        idx++;
      }
      if (idx > 0) {
        this.replayLog = this.replayLog.slice(idx);
      }
    }
  }

  private seedServices(): void {
    for (let i = 1; i <= SERVICE_COUNT; i++) {
      const id = `svc-${String(i).padStart(4, '0')}`;
      const team = TEAMS[i % TEAMS.length];
      const prefix = PREFIXES[(i * 3) % PREFIXES.length];
      const service: FleetService = {
        id,
        name: `${team}-${prefix}-${i}`,
        team,
        status: 'healthy',
      };
      this.services.push(service);
      this.recordMetric(
        id,
        80 + (i % 150),
        Number(((i % 10) * 0.1).toFixed(2)),
        400 + (i % 1200),
        'healthy'
      );
    }
  }

  private seedRules(): void {
    const now = Date.now();
    const initial: AlertRule = {
      id: 'r-1',
      name: 'High API latency',
      conditions: [{ metric: 'p95', operator: '>', threshold: 500, durationSec: 30 }],
      createdAt: now,
      updatedAt: now,
    };
    this.rules.set(initial.id, initial);
  }
}

export const store = new MockStore();

