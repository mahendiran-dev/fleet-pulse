import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, takeUntil, throwError } from 'rxjs';
import { AuthStore } from './auth.store';

function isAuthEndpoint(url: string): boolean {
  return url.includes('/auth/login') || url.includes('/auth/refresh');
}

function isTokenExpiredError(err: unknown): boolean {
  if (!(err instanceof HttpErrorResponse) || err.status !== 401) {
    return false;
  }
  const code = (err.error as { error?: { code?: string } } | null)?.error?.code;
  return code === 'token_expired' || code === 'token_invalid' || !code;
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStore);

  if (isAuthEndpoint(req.url)) {
    return next(req);
  }

  const withBearer = auth.accessToken
    ? req.clone({ setHeaders: { Authorization: `Bearer ${auth.accessToken}` } })
    : req;

  return next(withBearer).pipe(
    takeUntil(auth.sessionEnded$),
    catchError((err: unknown) => {
      if (!isTokenExpiredError(err)) {
        return throwError(() => err);
      }

      return auth.refreshAccessToken().pipe(
        switchMap((session) => {
          const replayed = req.clone({
            setHeaders: { Authorization: `Bearer ${session.accessToken}` },
          });
          return next(replayed).pipe(takeUntil(auth.sessionEnded$));
        }),
      );
    }),
  );
};
