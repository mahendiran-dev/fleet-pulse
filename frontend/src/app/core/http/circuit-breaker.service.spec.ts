import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CONFIG } from '../config/app.constants';
import { CircuitBreakerService } from './circuit-breaker.service';
import { httpResilienceInterceptor } from './http-resilience.interceptor';

describe('CircuitBreakerService & failover routing', () => {
  let breaker: CircuitBreakerService;
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([httpResilienceInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    breaker = TestBed.inject(CircuitBreakerService);
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    breaker.reset();
    httpMock.verify();
    vi.useRealTimers();
  });

  it('opens after 5 failures in 30 s, routes GET reads to secondary 4001, fails fast on POST, and probes trial after 20 s', async () => {
    for (let i = 0; i < APP_CONFIG.circuitBreaker.failureThreshold; i++) {
      http.get(`${APP_CONFIG.apiBaseUrl}/rules`).subscribe({ error: () => undefined });
      httpMock
        .expectOne(`${APP_CONFIG.apiBaseUrl}/rules`)
        .flush('err', { status: 500, statusText: 'Server Error' });
    }

    expect(breaker.circuitState()).toBe('open');

    // Reads route to secondary port 4001 while open
    let secondaryLoaded = false;
    http.get(`${APP_CONFIG.apiBaseUrl}/services`).subscribe(() => {
      secondaryLoaded = true;
    });
    httpMock.expectOne(`${APP_CONFIG.secondaryApiBaseUrl}/services`).flush([]);
    expect(secondaryLoaded).toBe(true);

    // Non-GET requests fail fast without hitting network
    let postStatus = 0;
    http.post(`${APP_CONFIG.apiBaseUrl}/rules`, { name: 'x' }).subscribe({
      error: (err: { status: number }) => {
        postStatus = err.status;
      },
    });
    expect(postStatus).toBe(503);

    // After 20 s, allows one trial request to primary and closes on success
    await vi.advanceTimersByTimeAsync(APP_CONFIG.circuitBreaker.openDurationMs);
    let trialOk = false;
    http.get(`${APP_CONFIG.apiBaseUrl}/services`).subscribe(() => {
      trialOk = true;
    });
    httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/services`).flush([]);
    expect(trialOk).toBe(true);
    expect(breaker.circuitState()).toBe('closed');
  });
});
