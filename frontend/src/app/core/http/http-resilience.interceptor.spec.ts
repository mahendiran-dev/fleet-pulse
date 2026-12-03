import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CONFIG } from '../config/app.constants';
import { httpResilienceInterceptor } from './http-resilience.interceptor';

describe('httpResilienceInterceptor', () => {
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
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('retries GET on 503 up to 3 times and succeeds', async () => {
    let payload: unknown = null;
    http.get(`${APP_CONFIG.apiBaseUrl}/services`).subscribe((res) => {
      payload = res;
    });

    for (let attempt = 0; attempt < 3; attempt++) {
      httpMock
        .expectOne(`${APP_CONFIG.apiBaseUrl}/services`)
        .flush('unavailable', { status: 503, statusText: 'Service Unavailable' });
      await vi.advanceTimersByTimeAsync(5_000);
    }

    httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/services`).flush([{ id: 'svc-0001' }]);
    expect(payload).toEqual([{ id: 'svc-0001' }]);
  });

  it('honors Retry-After header on 429 for GET requests', async () => {
    let completed = false;
    http.get(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`).subscribe(() => {
      completed = true;
    });

    httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`).flush('rate limited', {
      status: 429,
      statusText: 'Too Many Requests',
      headers: { 'Retry-After': '2' },
    });

    await vi.advanceTimersByTimeAsync(1_500);
    expect(httpMock.match(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`)).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(600);
    httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`).flush({ offset: 1 });
    expect(completed).toBe(true);
  });

  it('never retries non-429 4xx errors on GET', () => {
    let status = 0;
    http.get(`${APP_CONFIG.apiBaseUrl}/rules/missing`).subscribe({
      error: (err: { status: number }) => {
        status = err.status;
      },
    });

    httpMock
      .expectOne(`${APP_CONFIG.apiBaseUrl}/rules/missing`)
      .flush('not found', { status: 404, statusText: 'Not Found' });

    expect(status).toBe(404);
  });

  it('never retries POST without Idempotency-Key, but retries POST with Idempotency-Key', async () => {
    let postWithoutKeyStatus = 0;
    http.post(`${APP_CONFIG.apiBaseUrl}/rules`, { name: 'r1' }).subscribe({
      error: (err: { status: number }) => {
        postWithoutKeyStatus = err.status;
      },
    });

    httpMock
      .expectOne(`${APP_CONFIG.apiBaseUrl}/rules`)
      .flush('bad gateway', { status: 502, statusText: 'Bad Gateway' });
    expect(postWithoutKeyStatus).toBe(502);

    let created = false;
    http
      .post(
        `${APP_CONFIG.apiBaseUrl}/rules`,
        { name: 'r2' },
        { headers: { 'Idempotency-Key': 'idem-123' } },
      )
      .subscribe(() => {
        created = true;
      });

    httpMock
      .expectOne(`${APP_CONFIG.apiBaseUrl}/rules`)
      .flush('bad gateway', { status: 502, statusText: 'Bad Gateway' });
    await vi.advanceTimersByTimeAsync(1_000);

    const retryReq = httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/rules`);
    expect(retryReq.request.headers.get('Idempotency-Key')).toBe('idem-123');
    retryReq.flush({ id: 'r-2' });
    expect(created).toBe(true);
  });

  it('times out requests after configured timeoutMs', async () => {
    let errName = '';
    http.get(`${APP_CONFIG.apiBaseUrl}/services`).subscribe({
      error: (err: Error) => {
        errName = err.name;
      },
    });

    const req = httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/services`);
    await vi.advanceTimersByTimeAsync(APP_CONFIG.http.timeoutMs + 10);

    expect(req.cancelled).toBe(true);
    expect(errName).toBe('TimeoutError');
  });
});
