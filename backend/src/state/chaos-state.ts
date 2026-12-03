import type { ChaosConfig } from '../types.js';

export const DEFAULT_CHAOS: ChaosConfig = {
  rate: 500,
  ws: 'up',
  sse: 'up',
  dropPct: 0,
  shuffle: false,
  dupe: false,
  garbagePct: 0,
  tokenTtl: 60,
  http500Pct: 0,
  httpSlowMs: 0,
  http429: false,
  killSec: null,
};

let globalChaos: ChaosConfig = { ...DEFAULT_CHAOS };

export function getChaosConfig(): ChaosConfig {
  return { ...globalChaos };
}

export function resetChaosConfig(): ChaosConfig {
  globalChaos = { ...DEFAULT_CHAOS };
  return getChaosConfig();
}

export function mergeChaosConfig(patch: Record<string, unknown>): ChaosConfig {
  const next = { ...globalChaos };

  if (typeof patch.rate === 'number' && patch.rate >= 1 && patch.rate <= 5000) {
    next.rate = patch.rate;
  }
  if (patch.ws === 'up' || patch.ws === 'down' || patch.ws === 'silent') {
    next.ws = patch.ws;
  } else if (typeof patch.ws === 'string' && patch.ws.startsWith('drop:')) {
    next.dropPct = clampPct(Number(patch.ws.slice(5)));
  }
  if (patch.sse === 'up' || patch.sse === 'down') {
    next.sse = patch.sse;
  }
  if (typeof patch.dropPct === 'number') {
    next.dropPct = clampPct(patch.dropPct);
  }
  if (typeof patch.shuffle === 'boolean') {
    next.shuffle = patch.shuffle;
  }
  if (typeof patch.dupe === 'boolean') {
    next.dupe = patch.dupe;
  }
  if (typeof patch.garbagePct === 'number') {
    next.garbagePct = clampPct(patch.garbagePct);
  }
  if (typeof patch.http429 === 'boolean') {
    next.http429 = patch.http429;
  }
  if (typeof patch.http500Pct === 'number') {
    next.http500Pct = clampPct(patch.http500Pct);
  }
  if (typeof patch.httpSlowMs === 'number' && Number.isFinite(patch.httpSlowMs) && patch.httpSlowMs >= 0) {
    next.httpSlowMs = patch.httpSlowMs;
  }
  if (typeof patch.token_ttl === 'number' && patch.token_ttl > 0) {
    next.tokenTtl = patch.token_ttl;
  }
  if (typeof patch.tokenTtl === 'number' && patch.tokenTtl > 0) {
    next.tokenTtl = patch.tokenTtl;
  }
  if (typeof patch.kill === 'number' || patch.kill === null) {
    next.killSec = patch.kill;
  }
  if (typeof patch.http === 'string') {
    applyHttpString(next, patch.http);
  }
  if (typeof patch.chaos === 'string') {
    applyChaosTokens(next, patch.chaos);
  }

  globalChaos = next;
  return getChaosConfig();
}

export function resolveConnectionChaos(query: Record<string, unknown>): ChaosConfig {
  const base = getChaosConfig();

  if (typeof query.rate === 'string') {
    const rate = Number(query.rate);
    if (Number.isFinite(rate) && rate >= 1 && rate <= 5000) base.rate = rate;
  }
  if (typeof query.ws === 'string') {
    if (query.ws === 'down' || query.ws === 'silent' || query.ws === 'up') {
      base.ws = query.ws;
    } else if (query.ws.startsWith('drop:')) {
      base.dropPct = clampPct(Number(query.ws.slice(5)));
    }
  }
  if (query.sse === 'down' || query.sse === 'up') {
    base.sse = query.sse;
  }
  if (typeof query.chaos === 'string') {
    applyChaosTokens(base, query.chaos);
  }
  if (typeof query.kill === 'string') {
    const sec = Number(query.kill);
    if (Number.isFinite(sec) && sec > 0) base.killSec = sec;
  }

  return base;
}

function applyChaosTokens(target: ChaosConfig, raw: string): void {
  const trimmed = raw.trim();
  if (trimmed === 'none' || trimmed === 'reset') {
    target.shuffle = false;
    target.dupe = false;
    target.garbagePct = 0;
    return;
  }
  for (const token of trimmed.split(',').map((t) => t.trim()).filter(Boolean)) {
    if (token === 'shuffle') target.shuffle = true;
    else if (token === 'dupe') target.dupe = true;
    else if (token.startsWith('garbage:')) {
      target.garbagePct = clampPct(Number(token.slice(8)));
    }
  }
}

function applyHttpString(target: ChaosConfig, raw: string): void {
  if (raw === 'none' || raw === 'reset' || raw === 'ok') {
    target.http429 = false;
    target.http500Pct = 0;
    target.httpSlowMs = 0;
  } else if (raw === '429') {
    target.http429 = true;
  } else if (raw.startsWith('500:')) {
    target.http500Pct = clampPct(Number(raw.slice(4)));
  } else if (raw.startsWith('slow:')) {
    const ms = Number(raw.slice(5));
    if (Number.isFinite(ms) && ms >= 0) target.httpSlowMs = ms;
  }
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

