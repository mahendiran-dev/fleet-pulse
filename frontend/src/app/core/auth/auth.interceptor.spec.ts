import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CONFIG } from '../config/app.constants';
import type { AuthResponse } from '../models/auth.model';
import { authInterceptor } from './auth.interceptor';
import { AuthStore } from './auth.store';

const INITIAL_SESSION: AuthResponse = {
  accessToken: 'atk-expired',
  refreshToken: 'rtk-1',
  expiresIn: 60,
  user: { id: 'u-1', email: 'operator@pulse.dev', role: 'operator' },
};

const REFRESHED_SESSION: AuthResponse = {
  accessToken: 'atk-fresh',
  refreshToken: 'rtk-2',
  expiresIn: 60,
  user: { id: 'u-1', email: 'operator@pulse.dev', role: 'operator' },
};

describe('authInterceptor & AuthStore', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthStore;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    auth.login({ email: 'operator@pulse.dev', password: 'pulse123' }).subscribe();
    httpMock.expectOne(`${APP_CONFIG.apiBaseUrl}/auth/login`).flush(INITIAL_SESSION);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('sends exactly one refresh call when 10 parallel requests fail with token_expired and replays all 10', () => {
    const results: number[] = [];

    for (let i = 0; i < 10; i++) {
      http
        .get<{ idx: number }>(`${APP_CONFIG.apiBaseUrl}/services?i=${i}`)
        .subscribe((res) => results.push(res.idx));
    }

    const initialReqs = httpMock.match((req) => req.url.includes('/services?i='));
    expect(initialReqs.length).toBe(10);
    for (const req of initialReqs) {
      expect(req.request.headers.get('Authorization')).toBe('Bearer atk-expired');
      req.flush(
        { error: { code: 'token_expired', message: 'Expired', details: [] } },
        { status: 401, statusText: 'Unauthorized' },
      );
    }

    const refreshReqs = httpMock.match(`${APP_CONFIG.apiBaseUrl}/auth/refresh`);
    expect(refreshReqs.length).toBe(1);
    expect(refreshReqs[0].request.body).toEqual({ refreshToken: 'rtk-1' });
    refreshReqs[0].flush(REFRESHED_SESSION);

    const replayedReqs = httpMock.match((req) => req.url.includes('/services?i='));
    expect(replayedReqs.length).toBe(10);
    replayedReqs.forEach((req, idx) => {
      expect(req.request.headers.get('Authorization')).toBe('Bearer atk-fresh');
      req.flush({ idx });
    });

    expect(results).toHaveLength(10);
    expect(auth.accessToken).toBe('atk-fresh');
  });

  it('logs out cleanly and clears token when refresh fails', () => {
    let errored = false;
    let sessionEndedCount = 0;
    auth.sessionEnded$.subscribe(() => {
      sessionEndedCount += 1;
    });

    http.get(`${APP_CONFIG.apiBaseUrl}/rules`).subscribe({
      error: () => {
        errored = true;
      },
    });

    httpMock
      .expectOne(`${APP_CONFIG.apiBaseUrl}/rules`)
      .flush(
        { error: { code: 'token_expired', message: 'Expired', details: [] } },
        { status: 401, statusText: 'Unauthorized' },
      );

    httpMock
      .expectOne(`${APP_CONFIG.apiBaseUrl}/auth/refresh`)
      .flush(
        { error: { code: 'refresh_invalid', message: 'Invalid refresh', details: [] } },
        { status: 401, statusText: 'Unauthorized' },
      );

    expect(errored).toBe(true);
    expect(sessionEndedCount).toBe(1);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.accessToken).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });
});
