import type { Response } from 'express';
import type { WebSocket } from 'ws';
import { getChaosConfig } from '../state/chaos-state.js';
import { store } from '../state/mock-store.js';
import type { ChaosConfig, MetricEvent, PingEvent, ServiceStatus } from '../types.js';

export interface WsClient {
  kind: 'ws';
  socket: WebSocket;
  chaos: ChaosConfig;
  closeTimer?: NodeJS.Timeout;
}

export interface SseClient {
  kind: 'sse';
  res: Response;
  chaos: ChaosConfig;
  closeTimer?: NodeJS.Timeout;
}

export type StreamClient = WsClient | SseClient;

export class StreamEngine {
  private readonly clients = new Set<StreamClient>();
  private metricTimer?: NodeJS.Timeout;
  private pingTimer?: NodeJS.Timeout;
  private nextServiceIdx = 0;

  start(): void {
    // Tick at 50ms (20 ticks/sec) so we can comfortably emit up to 5,000 events/sec.
    this.metricTimer = setInterval(() => this.emitTick(), 50);
    this.pingTimer = setInterval(() => this.emitPing(), 5000);
  }

  stop(): void {
    if (this.metricTimer) clearInterval(this.metricTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    for (const client of this.clients) {
      this.removeClient(client);
    }
  }

  addClient(client: StreamClient): void {
    this.clients.add(client);
    const killSec = client.chaos.killSec ?? getChaosConfig().killSec;
    if (killSec && killSec > 0) {
      client.closeTimer = setTimeout(() => this.closeClient(client), killSec * 1000);
    }
  }

  removeClient(client: StreamClient): void {
    if (client.closeTimer) clearTimeout(client.closeTimer);
    this.clients.delete(client);
  }

  enforceTransportAvailability(): void {
    const global = getChaosConfig();
    for (const client of [...this.clients]) {
      const wsMode = client.chaos.ws !== 'up' ? client.chaos.ws : global.ws;
      const sseMode = client.chaos.sse !== 'up' ? client.chaos.sse : global.sse;

      if (client.kind === 'ws' && wsMode === 'down') {
        this.closeClient(client);
      } else if (client.kind === 'sse' && sseMode === 'down') {
        this.closeClient(client);
      }
    }
  }

  private closeClient(client: StreamClient): void {
    this.removeClient(client);
    if (client.kind === 'ws') {
      if (client.socket.readyState === client.socket.OPEN) {
        client.socket.close(1012, 'Transport closed');
      }
    } else {
      client.res.end();
    }
  }

  private emitPing(): void {
    const ping: PingEvent = { type: 'ping', ts: Date.now() };
    const payload = JSON.stringify(ping);
    const global = getChaosConfig();

    for (const client of this.clients) {
      if (client.kind === 'ws') {
        const mode = client.chaos.ws !== 'up' ? client.chaos.ws : global.ws;
        if (mode === 'silent' || mode === 'down') continue;
        if (client.socket.readyState === client.socket.OPEN) {
          client.socket.send(payload);
        }
      } else {
        const mode = client.chaos.sse !== 'up' ? client.chaos.sse : global.sse;
        if (mode === 'down') continue;
        client.res.write(`event: ping\ndata: ${payload}\n\n`);
      }
    }
  }

  private emitTick(): void {
    const global = getChaosConfig();
    let effectiveRate = global.rate;
    for (const client of this.clients) {
      if (client.chaos.rate > effectiveRate) {
        effectiveRate = client.chaos.rate;
      }
    }
    const batchCount = Math.max(1, Math.round(effectiveRate / 20));
    const batch: MetricEvent[] = new Array(batchCount);

    for (let i = 0; i < batchCount; i++) {
      const service = store.services[this.nextServiceIdx];
      this.nextServiceIdx = (this.nextServiceIdx + 1) % store.services.length;

      const prev = store.latestMetrics.get(service.id);
      const nextP95 = Math.max(15, Math.round((prev?.p95 ?? 120) + (Math.random() - 0.48) * 35));
      const nextErr = Math.max(
        0,
        Math.min(100, Number(((prev?.errRate ?? 0.5) + (Math.random() - 0.49) * 0.8).toFixed(2)))
      );
      const nextRps = Math.max(5, Math.round((prev?.rps ?? 900) + (Math.random() - 0.5) * 140));

      let status: ServiceStatus = 'healthy';
      if (nextErr > 5 || nextP95 > 800) status = 'down';
      else if (nextErr > 2 || nextP95 > 450) status = 'degraded';

      batch[i] = store.recordMetric(service.id, nextP95, nextErr, nextRps, status);
    }

    if (this.clients.size === 0) return;

    for (const client of this.clients) {
      const wsMode = client.chaos.ws !== 'up' ? client.chaos.ws : global.ws;
      const sseMode = client.chaos.sse !== 'up' ? client.chaos.sse : global.sse;
      if (client.kind === 'ws' && (wsMode === 'silent' || wsMode === 'down')) {
        continue;
      }
      if (client.kind === 'sse' && sseMode === 'down') {
        continue;
      }
      this.deliverBatch(client, batch, global, effectiveRate);
    }
  }

  private deliverBatch(
    client: StreamClient,
    batch: MetricEvent[],
    global: ChaosConfig,
    effectiveRate: number
  ): void {
    const dropPct = Math.max(client.chaos.dropPct, global.dropPct);
    const garbagePct = Math.max(client.chaos.garbagePct, global.garbagePct);
    const shuffle = client.chaos.shuffle || global.shuffle;
    const dupe = client.chaos.dupe || global.dupe;
    const rateRatio = effectiveRate > 0 ? Math.min(1, client.chaos.rate / effectiveRate) : 1;

    for (const event of batch) {
      if (rateRatio < 1 && Math.random() > rateRatio) continue;
      if (dropPct > 0 && Math.random() * 100 < dropPct) continue;

      if (garbagePct > 0 && Math.random() * 100 < garbagePct) {
        const raw =
          Math.random() < 0.5
            ? '{invalid-json'
            : JSON.stringify({ type: 'metric', serviceId: event.serviceId });
        this.writeFrame(client, 'metric', raw, event.offset);
        continue;
      }

      const json = JSON.stringify(event);
      if (shuffle) {
        const delayMs = Math.floor(Math.random() * 800);
        setTimeout(() => this.writeFrame(client, 'metric', json, event.offset), delayMs);
      } else {
        this.writeFrame(client, 'metric', json, event.offset);
      }

      if (dupe && Math.random() < 0.1) {
        const dupeDelayMs = 50 + Math.floor(Math.random() * 750);
        setTimeout(() => this.writeFrame(client, 'metric', json, event.offset), dupeDelayMs);
      }
    }
  }

  private writeFrame(client: StreamClient, eventName: string, payload: string, id?: number): void {
    if (client.kind === 'ws') {
      if (client.socket.readyState === client.socket.OPEN) {
        client.socket.send(payload);
      }
      return;
    }

    if (!client.res.writableEnded) {
      const idLine = id !== undefined ? `id: ${id}\n` : '';
      client.res.write(`${idLine}event: ${eventName}\ndata: ${payload}\n\n`);
    }
  }
}

export const streamEngine = new StreamEngine();

