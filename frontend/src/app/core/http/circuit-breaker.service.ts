import { Injectable, signal } from '@angular/core';
import { APP_CONFIG } from '../config/app.constants';

export type CircuitState = 'closed' | 'open' | 'half-open';

export type CircuitDecision =
  { mode: 'primary' } | { mode: 'trial' } | { mode: 'secondary' } | { mode: 'reject' };

@Injectable({ providedIn: 'root' })
export class CircuitBreakerService {
  private state: CircuitState = 'closed';
  private failureTimestamps: number[] = [];
  private openedAtMs = 0;
  private trialInFlight = false;

  private readonly stateSignal = signal<CircuitState>('closed');
  readonly circuitState = this.stateSignal.asReadonly();

  evaluateRequest(url: string, method: string, nowMs = Date.now()): CircuitDecision {
    if (!this.isProtectedPrimaryEndpoint(url)) {
      return { mode: 'primary' };
    }

    if (this.state === 'closed') {
      return { mode: 'primary' };
    }

    if (this.state === 'open') {
      if (nowMs - this.openedAtMs >= APP_CONFIG.circuitBreaker.openDurationMs) {
        this.transitionTo('half-open');
      } else {
        return method === 'GET' ? { mode: 'secondary' } : { mode: 'reject' };
      }
    }

    // Half-open allows exactly one trial request to primary; other reads use secondary.
    if (!this.trialInFlight) {
      this.trialInFlight = true;
      return { mode: 'trial' };
    }

    return method === 'GET' ? { mode: 'secondary' } : { mode: 'reject' };
  }

  recordSuccess(wasTrial: boolean): void {
    if (wasTrial || this.state === 'half-open') {
      this.trialInFlight = false;
      this.failureTimestamps = [];
      this.transitionTo('closed');
      return;
    }

    if (this.state === 'closed' && this.failureTimestamps.length > 0) {
      this.failureTimestamps = [];
    }
  }

  recordFailure(url: string, wasTrial: boolean, nowMs = Date.now()): void {
    if (!this.isProtectedPrimaryEndpoint(url)) return;

    if (wasTrial || this.state === 'half-open') {
      this.trialInFlight = false;
      this.openedAtMs = nowMs;
      this.transitionTo('open');
      return;
    }

    const cutoff = nowMs - APP_CONFIG.circuitBreaker.failureWindowMs;
    this.failureTimestamps = this.failureTimestamps.filter((ts) => ts >= cutoff);
    this.failureTimestamps.push(nowMs);

    if (this.failureTimestamps.length >= APP_CONFIG.circuitBreaker.failureThreshold) {
      this.openedAtMs = nowMs;
      this.transitionTo('open');
    }
  }

  reset(): void {
    this.failureTimestamps = [];
    this.openedAtMs = 0;
    this.trialInFlight = false;
    this.transitionTo('closed');
  }

  private isProtectedPrimaryEndpoint(url: string): boolean {
    if (!url.startsWith(APP_CONFIG.apiBaseUrl)) return false;
    const path = url.slice(APP_CONFIG.apiBaseUrl.length);
    return (
      !path.startsWith('/auth/') &&
      !path.startsWith('/chaos') &&
      !path.startsWith('/health') &&
      !path.startsWith('/telemetry')
    );
  }

  private transitionTo(next: CircuitState): void {
    if (this.state === next) return;
    this.state = next;
    this.stateSignal.set(next);
  }
}
