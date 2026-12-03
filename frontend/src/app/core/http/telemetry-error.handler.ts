import { HttpClient } from '@angular/common/http';
import { ErrorHandler, inject, Injectable, Injector } from '@angular/core';
import { AuthStore } from '../auth/auth.store';
import { APP_CONFIG } from '../config/app.constants';

@Injectable()
export class TelemetryErrorHandler implements ErrorHandler {
  private readonly injector = inject(Injector);
  private recentTimestamps: number[] = [];
  private lastBySignature = new Map<string, number>();

  handleError(error: unknown): void {
    console.error(error);
    this.report(error);
  }

  private report(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error ?? 'Unknown error');
    const stack = error instanceof Error ? (error.stack ?? '') : '';

    // Prevent telemetry loop if /telemetry itself throws.
    if (message.includes('/telemetry') || stack.includes('TelemetryErrorHandler')) {
      return;
    }

    const auth = this.injector.get(AuthStore);
    if (!auth.isAuthenticated()) {
      return;
    }

    const now = Date.now();
    const lastSent = this.lastBySignature.get(message);
    if (lastSent !== undefined && now - lastSent < APP_CONFIG.telemetry.dedupeWindowMs) {
      return;
    }

    this.recentTimestamps = this.recentTimestamps.filter((ts) => now - ts < 60_000);
    if (this.recentTimestamps.length >= APP_CONFIG.telemetry.maxReportsPerMinute) {
      return;
    }

    this.lastBySignature.set(message, now);
    this.recentTimestamps.push(now);

    const http = this.injector.get(HttpClient);
    const currentUrl = typeof window !== 'undefined' ? window.location.href : '';
    http
      .post(`${APP_CONFIG.apiBaseUrl}/telemetry`, {
        errors: [{ message, stack, ts: now, url: currentUrl }],
      })
      .subscribe({ error: () => undefined });
  }
}
