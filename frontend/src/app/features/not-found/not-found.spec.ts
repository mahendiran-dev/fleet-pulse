import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { AuthStore } from '../../core/auth/auth.store';
import { NotFoundComponent } from './not-found';

@Component({ selector: 'app-dummy-target', template: '' })
class DummyTargetComponent {}

describe('NotFoundComponent', () => {
  async function setup(isAuthenticated: boolean, url: string) {
    const wildcardRoute = routes[routes.length - 1];
    expect(wildcardRoute.path).toBe('**');
    expect(wildcardRoute.redirectTo).toBeUndefined();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'fleet', component: DummyTargetComponent },
          { path: 'login', component: DummyTargetComponent },
          wildcardRoute,
        ]),
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: signal(isAuthenticated),
            setReturnUrl: () => undefined,
          },
        },
      ],
    });

    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(url, NotFoundComponent);
    harness.detectChanges();
    return { harness, component, router: TestBed.inject(Router) };
  }

  it('renders 404 page for invalid URLs and navigates to /fleet when authenticated', async () => {
    const { harness, component, router } = await setup(true, '/unknown/page');
    const text = (harness.routeNativeElement?.textContent ?? '').trim();

    expect(text).toContain('404');
    expect(text).toContain('Page not found');
    expect(text).toContain('/unknown/page');

    component.goHome();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/fleet');
  });

  it('navigates to /login when Go to Home is clicked while signed out', async () => {
    const { harness, component, router } = await setup(false, '/bad-url');

    component.goHome();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/login');
  });
});
