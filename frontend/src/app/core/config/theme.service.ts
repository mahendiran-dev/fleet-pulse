import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'fleet_pulse_theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  private readonly systemDark = signal<boolean>(this.mediaQuery?.matches ?? true);
  private readonly modeState = signal<ThemeMode>(this.readInitialMode());

  readonly mode = this.modeState.asReadonly();
  readonly resolvedTheme = computed<ResolvedTheme>(() => {
    const selected = this.modeState();
    if (selected === 'system') {
      return this.systemDark() ? 'dark' : 'light';
    }
    return selected;
  });

  constructor() {
    this.applyToDocument(this.resolvedTheme());

    if (this.mediaQuery) {
      const onChange = (event: MediaQueryListEvent) => {
        this.systemDark.set(event.matches);
        this.applyToDocument(this.resolvedTheme());
      };
      this.mediaQuery.addEventListener('change', onChange);
      this.destroyRef.onDestroy(() => {
        this.mediaQuery?.removeEventListener('change', onChange);
      });
    }
  }

  setMode(mode: ThemeMode): void {
    this.modeState.set(mode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore private-mode storage errors.
    }
    this.applyToDocument(this.resolvedTheme());
  }

  cycleMode(): void {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    const idx = order.indexOf(this.modeState());
    this.setMode(order[(idx + 1) % order.length]);
  }

  private readInitialMode(): ThemeMode {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'system' || saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // Ignore storage errors.
    }
    return 'system';
  }

  private applyToDocument(theme: ResolvedTheme): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;
  }
}
