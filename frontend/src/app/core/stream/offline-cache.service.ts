import { Injectable } from '@angular/core';
import type { SnapshotResponse } from '../models/metric.model';
import type { AlertRule } from '../models/rule.model';
import type { FleetService } from '../models/service.model';

const SNAPSHOT_CACHE_KEY = 'fleet_pulse_snapshot_cache_v1';
const RULES_CACHE_KEY = 'fleet_pulse_rules_cache_v1';

export interface CachedFleetSnapshot {
  savedAt: number;
  services: FleetService[];
  snapshot: SnapshotResponse;
}

export interface CachedRules {
  savedAt: number;
  rules: AlertRule[];
}

@Injectable({ providedIn: 'root' })
export class OfflineCacheService {
  saveSnapshot(services: FleetService[], snapshot: SnapshotResponse): void {
    try {
      const payload: CachedFleetSnapshot = {
        savedAt: Date.now(),
        services,
        snapshot,
      };
      localStorage.setItem(SNAPSHOT_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / private mode errors.
    }
  }

  loadSnapshot(): CachedFleetSnapshot | null {
    try {
      const raw = localStorage.getItem(SNAPSHOT_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CachedFleetSnapshot>;
      if (
        typeof parsed.savedAt !== 'number' ||
        !Array.isArray(parsed.services) ||
        !parsed.snapshot ||
        !Array.isArray(parsed.snapshot.metrics)
      ) {
        return null;
      }
      return parsed as CachedFleetSnapshot;
    } catch {
      return null;
    }
  }

  saveRules(rules: AlertRule[]): void {
    try {
      const payload: CachedRules = {
        savedAt: Date.now(),
        rules,
      };
      localStorage.setItem(RULES_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / private mode errors.
    }
  }

  loadRules(): CachedRules | null {
    try {
      const raw = localStorage.getItem(RULES_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CachedRules>;
      if (typeof parsed.savedAt !== 'number' || !Array.isArray(parsed.rules)) {
        return null;
      }
      return parsed as CachedRules;
    } catch {
      return null;
    }
  }
}
