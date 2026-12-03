import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../auth/auth.store';
import { APP_CONFIG } from '../config/app.constants';
import { TelemetryErrorHandler } from './telemetry-error.handler';

describe('TelemetryErrorHandler', () => {
  let handler: ErrorHandler;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: { isAuthenticated: () => true } },
        { provide: ErrorHandler, useClass: TelemetryErrorHandler },
      ],
    });
    handler = TestBed.inject(ErrorHandler);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('reports errors to /telemetry while deduplicating and rate-limiting error loops', () => {
    // Duplicate error message within dedupe window -> 1 POST
    handler.handleError(new Error('Chart render failure'));
    handler.handleError(new Error('Chart render failure'));
    const dupReqs = httpMock.match(`${APP_CONFIG.apiBaseUrl}/telemetry`);
    expect(dupReqs).toHaveLength(1);
    dupReqs[0].flush(null, { status: 202, statusText: 'Accepted' });

    // Telemetry-related errors never trigger another report
    handler.handleError(new Error('POST /telemetry failed'));
    expect(httpMock.match(`${APP_CONFIG.apiBaseUrl}/telemetry`)).toHaveLength(0);

    // Rate cap across distinct error messages
    for (let i = 0; i < 10; i++) {
      handler.handleError(new Error(`Distinct failure ${i}`));
    }
    const capped = httpMock.match(`${APP_CONFIG.apiBaseUrl}/telemetry`);
    expect(capped).toHaveLength(APP_CONFIG.telemetry.maxReportsPerMinute - 1);
    capped.forEach((r) => r.flush(null, { status: 202, statusText: 'Accepted' }));
  });
});
