import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { type ThemeMode, ThemeService } from '../../../core/config/theme.service';

@Component({
  selector: 'app-theme-dock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="theme-control">
      <button
        type="button"
        class="theme-toggle-trigger"
        [attr.aria-expanded]="expanded()"
        aria-label="Toggle theme options"
        (click)="toggleExpanded()"
      >
        <span class="current-mode">{{ theme.mode() }}</span>
        <svg
          class="chevron-icon"
          [class.rotated]="expanded()"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      @if (expanded()) {
        <div class="theme-dock" role="group" aria-label="Color theme">
          <button
            type="button"
            class="dock-btn"
            [class.active]="theme.mode() === 'system'"
            [disabled]="theme.mode() === 'system'"
            [attr.aria-pressed]="theme.mode() === 'system'"
            aria-label="System theme"
            (click)="select('system')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <rect x="3" y="4" width="18" height="12" rx="2" />
              <path d="M8 20h8M12 16v4" stroke-linecap="round" />
            </svg>
            <span>System</span>
          </button>

          <button
            type="button"
            class="dock-btn"
            [class.active]="theme.mode() === 'light'"
            [disabled]="theme.mode() === 'light'"
            [attr.aria-pressed]="theme.mode() === 'light'"
            aria-label="Light theme"
            (click)="select('light')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <circle cx="12" cy="12" r="4" />
              <path
                d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
                stroke-linecap="round"
              />
            </svg>
            <span>Light</span>
          </button>

          <button
            type="button"
            class="dock-btn"
            [class.active]="theme.mode() === 'dark'"
            [disabled]="theme.mode() === 'dark'"
            [attr.aria-pressed]="theme.mode() === 'dark'"
            aria-label="Dark theme"
            (click)="select('dark')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path
                d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>Dark</span>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .theme-control {
      display: grid;
      gap: 0.35rem;
    }

    .theme-toggle-trigger {
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.25rem 0.5rem;
      border-radius: 7px;
      border: 1px solid var(--fp-border);
      background: var(--fp-surface-soft);
      color: var(--fp-text);
      font-size: 0.82rem;
      font-weight: 500;
      text-transform: capitalize;
      cursor: pointer;

      &:hover {
        border-color: var(--fp-accent);
      }
    }

    .chevron-icon {
      width: 14px;
      height: 14px;
      color: var(--fp-text-muted);
      transition: transform 150ms ease;

      &.rotated {
        transform: rotate(180deg);
      }
    }

    .theme-dock {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      padding: 0.2rem;
      border-radius: 9px;
      background: var(--fp-surface-soft);
      border: 1px solid var(--fp-border);
    }

    .dock-btn {
      border: none;
      border-radius: 7px;
      background: transparent;
      color: var(--fp-text-muted);
      display: inline-flex;
      align-items: center;
      gap: 0.28rem;
      padding: 0.28rem 0.5rem;
      font-size: 0.74rem;
      font-weight: 500;
      cursor: pointer;

      svg {
        width: 13px;
        height: 13px;
      }

      &:hover:not(:disabled) {
        color: var(--fp-text);
        background: var(--fp-surface-tile);
      }

      &.active,
      &:disabled {
        background: var(--fp-accent-soft);
        color: var(--fp-accent);
        font-weight: 600;
        cursor: default;
      }
    }
  `,
})
export class ThemeDockComponent {
  readonly theme = inject(ThemeService);
  readonly expanded = signal(false);

  toggleExpanded(): void {
    this.expanded.update((open) => !open);
  }

  select(mode: ThemeMode): void {
    this.theme.setMode(mode);
    this.expanded.set(false);
  }
}
