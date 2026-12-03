import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to system mode and updates resolvedTheme on light/dark selection', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });

    TestBed.configureTestingModule({});
    const service = TestBed.inject(ThemeService);

    expect(service.mode()).toBe('system');
    expect(service.resolvedTheme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    service.setMode('dark');
    expect(service.resolvedTheme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('fleet_pulse_theme')).toBe('dark');

    service.cycleMode(); // dark -> system
    expect(service.mode()).toBe('system');
    expect(service.resolvedTheme()).toBe('light');
  });
});
