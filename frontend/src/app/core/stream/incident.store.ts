import { inject, Injectable, signal } from '@angular/core';
import { NotificationService } from '../../shared/services/notification.service';
import { AuthStore } from '../auth/auth.store';
import type { MetricEvent } from '../models/metric.model';
import type { AlertRule, Incident } from '../models/rule.model';
import { conditionMatchesEvent } from '../utils/rule-evaluator.utils';
import { FleetStore } from './fleet.store';
import { StreamManagerService } from './stream-manager.service';

@Injectable({ providedIn: 'root' })
export class IncidentStore {
  private readonly auth = inject(AuthStore);
  private readonly stream = inject(StreamManagerService);
  private readonly fleet = inject(FleetStore);
  private readonly notifications = inject(NotificationService);

  private readonly rulesState = signal<AlertRule[]>([]);
  private readonly breachStartMs = new Map<string, number>();
  private readonly activeIncidents = new Set<string>();
  private soundAlertsEnabled = false;

  readonly rules = this.rulesState.asReadonly();
  readonly incidents = signal<Incident[]>([]);

  constructor() {
    this.auth.sessionEnded$.subscribe(() => this.clearIncidents());
    this.stream.events$.subscribe((event) => this.evaluateEvent(event));
  }

  setSoundAlerts(enabled: boolean): void {
    this.soundAlertsEnabled = enabled;
  }

  get soundAlerts(): boolean {
    return this.soundAlertsEnabled;
  }

  setRules(rules: AlertRule[]): void {
    this.rulesState.set(rules);
  }

  clearIncidents(): void {
    this.incidents.set([]);
    this.activeIncidents.clear();
    this.breachStartMs.clear();
  }

  private evaluateEvent(event: MetricEvent): void {
    const currentRules = this.rulesState();
    if (currentRules.length === 0) return;

    for (const rule of currentRules) {
      const key = `${rule.id}:${event.serviceId}`;
      const allMatch =
        rule.conditions.length > 0 &&
        rule.conditions.every((cond) => conditionMatchesEvent(cond, event));

      if (!allMatch) {
        this.breachStartMs.delete(key);
        this.activeIncidents.delete(key);
        continue;
      }

      const firstSeen = this.breachStartMs.get(key) ?? event.ts;
      if (!this.breachStartMs.has(key)) {
        this.breachStartMs.set(key, firstSeen);
      }

      const requiredMs = Math.max(...rule.conditions.map((c) => c.durationSec)) * 1000;
      if (event.ts - firstSeen < requiredMs || this.activeIncidents.has(key)) {
        continue;
      }

      this.activeIncidents.add(key);
      const serviceName = this.fleet.getById(event.serviceId)?.name ?? event.serviceId;
      const incident: Incident = {
        id: `${key}:${event.ts}`,
        ruleId: rule.id,
        ruleName: rule.name,
        serviceId: event.serviceId,
        serviceName,
        summary: `p95=${event.p95}ms, err=${event.errRate}%, rps=${event.rps}`,
        firedAt: event.ts,
      };

      this.incidents.update((list) => [incident, ...list].slice(0, 100));
      this.notifications.warning(`Alert: ${rule.name} on ${serviceName}`);
    }
  }
}
