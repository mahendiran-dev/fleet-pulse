import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, Observable, shareReplay, Subject, tap, throwError } from 'rxjs';
import { APP_CONFIG } from '../config/app.constants';
import type { AuthResponse, AuthUser, LoginPayload } from '../models/auth.model';

const AUTH_CHANNEL_NAME = 'fleet_pulse_auth';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  // Access token stays in memory only (never localStorage/sessionStorage).
  private accessTokenValue: string | null = null;
  private refreshTokenValue: string | null = null;
  private expiresAtMs = 0;
  private inflightRefresh$: Observable<AuthResponse> | null = null;
  private readonly channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(AUTH_CHANNEL_NAME) : null;

  private readonly userState = signal<AuthUser | null>(null);
  private readonly returnUrlState = signal<string>('/fleet');
  private readonly accessWarningState = signal<string | null>(null);

  readonly sessionEnded$ = new Subject<void>();
  readonly user = this.userState.asReadonly();
  readonly isAuthenticated = computed(
    () => this.userState() !== null && this.accessTokenValue !== null,
  );
  readonly isOperator = computed(() => this.userState()?.role === 'operator');
  readonly returnUrl = this.returnUrlState.asReadonly();
  readonly accessWarning = this.accessWarningState.asReadonly();

  constructor() {
    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
        if (event.data?.type === 'logout' && this.isAuthenticated()) {
          this.logout(this.router.url, false);
        }
      };
      this.destroyRef.onDestroy(() => {
        this.channel?.close();
      });
    }
  }

  get accessToken(): string | null {
    return this.accessTokenValue;
  }

  isTokenExpired(): boolean {
    return this.accessTokenValue === null || Date.now() >= this.expiresAtMs;
  }

  setReturnUrl(url: string): void {
    if (url && !url.startsWith('/login')) {
      this.returnUrlState.set(url);
    }
  }

  setAccessWarning(message: string | null): void {
    this.accessWarningState.set(message);
  }

  clearAccessWarning(): void {
    this.accessWarningState.set(null);
  }

  login(payload: LoginPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${APP_CONFIG.apiBaseUrl}/auth/login`, payload)
      .pipe(tap((res) => this.applySession(res)));
  }

  refreshAccessToken(): Observable<AuthResponse> {
    if (this.inflightRefresh$) {
      return this.inflightRefresh$;
    }

    const refreshToken = this.refreshTokenValue;
    if (!refreshToken) {
      return throwError(() => new Error('No refresh token available'));
    }

    this.inflightRefresh$ = this.http
      .post<AuthResponse>(`${APP_CONFIG.apiBaseUrl}/auth/refresh`, { refreshToken })
      .pipe(
        tap((res) => this.applySession(res)),
        catchError((err: unknown) => {
          this.logout(this.router.url);
          return throwError(() => err);
        }),
        finalize(() => {
          this.inflightRefresh$ = null;
        }),
        shareReplay(1),
      );

    return this.inflightRefresh$;
  }

  logout(preserveUrl?: string, broadcast = true): void {
    if (preserveUrl) {
      this.setReturnUrl(preserveUrl);
    }
    this.accessTokenValue = null;
    this.refreshTokenValue = null;
    this.expiresAtMs = 0;
    this.userState.set(null);
    this.accessWarningState.set(null);
    this.sessionEnded$.next();
    if (broadcast) {
      this.channel?.postMessage({ type: 'logout' });
    }
    void this.router.navigate(['/login']);
  }

  private applySession(res: AuthResponse): void {
    this.accessTokenValue = res.accessToken;
    this.refreshTokenValue = res.refreshToken;
    this.expiresAtMs = Date.now() + res.expiresIn * 1000;
    this.userState.set(res.user);
    this.accessWarningState.set(null);
  }
}
