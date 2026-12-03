import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { describe, expect, it } from 'vitest';
import { AuthStore } from './auth.store';
import { operatorGuard } from './role.guard';

describe('operatorGuard', () => {
  it('redirects non-operator users to /fleet and sets an access warning', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });

    const auth = TestBed.inject(AuthStore);
    const result = TestBed.runInInjectionContext(() =>
      operatorGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );

    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/fleet');
    expect(auth.accessWarning()).toContain('Access denied');
  });
});
