import { HttpErrorResponse, HttpEventType, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { retry, tap, throwError, timeout, timer } from 'rxjs';
import { APP_CONFIG } from '../config/app.constants';
import { computeBackoffMs } from '../utils/backoff.utils';
import { CircuitBreakerService } from './circuit-breaker.service';

function parseRetryAfterMs(err: HttpErrorResponse): number | null {
  const raw = err.headers.get('Retry-After');
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  const targetMs = Date.parse(raw);
  return Number.isNaN(targetMs) ? null : Math.max(0, targetMs - Date.now());
}

function canRetryRequest(method: string, hasIdempotencyKey: boolean, err: unknown): boolean {
  if (!(err instanceof HttpErrorResponse)) {
    return false;
  }
  const isRetryableStatus = APP_CONFIG.http.retryableStatuses.includes(err.status);
  if (!isRetryableStatus) {
    return false;
  }
  if (method === 'GET') {
    return true;
  }
  return method === 'POST' && hasIdempotencyKey;
}

function isCircuitBreakerFailure(err: unknown): boolean {
  if (!(err instanceof HttpErrorResponse)) return true;
  return err.status === 0 || err.status === 429 || err.status >= 500;
}

export const httpResilienceInterceptor: HttpInterceptorFn = (req, next) => {
  const breaker = inject(CircuitBreakerService);
  const decision = breaker.evaluateRequest(req.url, req.method);

  if (decision.mode === 'reject') {
    return throwError(
      () =>
        new HttpErrorResponse({
          status: 503,
          statusText: 'Circuit Breaker Open',
          url: req.url,
          error: {
            error: {
              code: 'unavailable',
              message: 'Primary endpoint circuit breaker is open; failing fast.',
              details: [],
            },
          },
        }),
    );
  }

  const targetReq =
    decision.mode === 'secondary'
      ? req.clone({
          url: req.url.replace(APP_CONFIG.apiBaseUrl, APP_CONFIG.secondaryApiBaseUrl),
        })
      : req;

  const isTrial = decision.mode === 'trial';
  const trackPrimary = decision.mode === 'primary' || isTrial;
  const hasIdempotencyKey = targetReq.headers.has('Idempotency-Key');

  return next(targetReq).pipe(
    timeout(APP_CONFIG.http.timeoutMs),
    retry({
      count: isTrial ? 0 : APP_CONFIG.http.maxRetries,
      delay: (err, retryIndex) => {
        if (!canRetryRequest(targetReq.method, hasIdempotencyKey, err)) {
          return throwError(() => err);
        }
        const retryAfterMs =
          err instanceof HttpErrorResponse && err.status === 429 ? parseRetryAfterMs(err) : null;
        const delayMs =
          retryAfterMs ??
          computeBackoffMs(
            retryIndex,
            APP_CONFIG.http.baseRetryDelayMs,
            APP_CONFIG.stream.reconnectCapMs,
          );
        return timer(delayMs);
      },
    }),
    tap({
      next: (event) => {
        if (trackPrimary && event.type === HttpEventType.Response) {
          breaker.recordSuccess(isTrial);
        }
      },
      error: (err: unknown) => {
        if (trackPrimary && isCircuitBreakerFailure(err)) {
          breaker.recordFailure(req.url, isTrial);
        }
      },
    }),
  );
};
