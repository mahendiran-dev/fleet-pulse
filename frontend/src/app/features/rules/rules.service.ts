import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, Observable, of, tap, throwError } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app.constants';
import type { AlertRule, CheckNameResponse, RuleDraft } from '../../core/models/rule.model';
import { IncidentStore } from '../../core/stream/incident.store';
import { OfflineCacheService } from '../../core/stream/offline-cache.service';
import { createIdempotencyKey } from '../../core/utils/idempotency.utils';

@Injectable({ providedIn: 'root' })
export class RulesService {
  private readonly http = inject(HttpClient);
  private readonly incidentStore = inject(IncidentStore);
  private readonly offlineCache = inject(OfflineCacheService);

  readonly rules = signal<AlertRule[]>([]);
  readonly cachedRulesAt = signal<number | null>(null);

  loadRules(): Observable<AlertRule[]> {
    return this.http.get<AlertRule[]>(`${APP_CONFIG.apiBaseUrl}/rules`).pipe(
      tap((list) => {
        this.cachedRulesAt.set(null);
        this.rules.set(list);
        this.incidentStore.setRules(list);
        this.offlineCache.saveRules(list);
      }),
      catchError((err: unknown) => {
        const cached = this.offlineCache.loadRules();
        if (cached && typeof navigator !== 'undefined' && !navigator.onLine) {
          this.cachedRulesAt.set(cached.savedAt);
          this.rules.set(cached.rules);
          this.incidentStore.setRules(cached.rules);
          return of(cached.rules);
        }
        return throwError(() => err);
      }),
    );
  }

  checkNameAvailable(name: string, excludeId?: string): Observable<CheckNameResponse> {
    const params: Record<string, string> = { name };
    if (excludeId) params['excludeId'] = excludeId;
    return this.http.get<CheckNameResponse>(`${APP_CONFIG.apiBaseUrl}/rules/check-name`, {
      params,
    });
  }

  createRuleOptimistic(draft: RuleDraft): Observable<AlertRule> {
    const previous = this.rules();
    const tempId = `temp-${Date.now()}`;
    const optimistic: AlertRule = {
      ...draft,
      id: tempId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.rules.set([optimistic, ...previous]);

    return this.http
      .post<AlertRule>(`${APP_CONFIG.apiBaseUrl}/rules`, draft, {
        headers: { 'Idempotency-Key': createIdempotencyKey() },
      })
      .pipe(
        tap((saved) => {
          const next = this.rules().map((r) => (r.id === tempId ? saved : r));
          this.rules.set(next);
          this.incidentStore.setRules(next);
        }),
        catchError((err: unknown) => {
          this.rules.set(previous);
          this.incidentStore.setRules(previous);
          return throwError(() => err);
        }),
      );
  }

  updateRuleOptimistic(id: string, draft: RuleDraft): Observable<AlertRule> {
    const previous = this.rules();
    const optimisticList = previous.map((r) =>
      r.id === id ? { ...r, ...draft, updatedAt: Date.now() } : r,
    );
    this.rules.set(optimisticList);

    return this.http.put<AlertRule>(`${APP_CONFIG.apiBaseUrl}/rules/${id}`, draft).pipe(
      tap((saved) => {
        const next = this.rules().map((r) => (r.id === id ? saved : r));
        this.rules.set(next);
        this.incidentStore.setRules(next);
      }),
      catchError((err: unknown) => {
        this.rules.set(previous);
        this.incidentStore.setRules(previous);
        return throwError(() => err);
      }),
    );
  }

  deleteRule(id: string): Observable<void> {
    const previous = this.rules();
    const next = previous.filter((r) => r.id !== id);
    this.rules.set(next);
    this.incidentStore.setRules(next);

    return this.http.delete<void>(`${APP_CONFIG.apiBaseUrl}/rules/${id}`).pipe(
      catchError((err: unknown) => {
        this.rules.set(previous);
        this.incidentStore.setRules(previous);
        return throwError(() => err);
      }),
    );
  }
}
