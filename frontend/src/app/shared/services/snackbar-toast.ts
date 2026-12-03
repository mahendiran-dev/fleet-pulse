import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';

export type NotificationTone = 'success' | 'info' | 'danger' | 'warning';

export interface SnackbarToastData {
  message: string;
  tone: NotificationTone;
}

@Component({
  selector: 'app-snackbar-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule],
  template: `
    <div class="toast-row" [class]="'toast-row tone-' + data.tone">
      <span class="toast-icon" aria-hidden="true">
        @switch (data.tone) {
          @case ('success') {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M20 6L9 17l-5-5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          }
          @case ('info') {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8h.01" stroke-linecap="round" />
            </svg>
          }
          @case ('warning') {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 4L3 20h18L12 4Z" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M12 10v4M12 17h.01" stroke-linecap="round" />
            </svg>
          }
          @case ('danger') {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" stroke-linecap="round" />
            </svg>
          }
        }
      </span>

      <span class="toast-message">{{ data.message }}</span>

      <button
        mat-icon-button
        type="button"
        class="toast-close"
        aria-label="Close notification"
        (click)="snackBarRef.dismiss()"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  `,
  styles: `
    .toast-row {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      min-width: 260px;
      padding: 0.15rem 0;
      color: var(--mat-snack-bar-supporting-text-color);
    }

    .toast-icon {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      color: var(--mat-snack-bar-button-color);

      svg {
        width: 18px;
        height: 18px;
      }
    }

    .toast-message {
      flex: 1;
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.35;
    }

    .toast-close {
      width: 30px;
      height: 30px;
      padding: 0;
      display: grid;
      place-items: center;
      color: var(--mat-snack-bar-button-color);

      svg {
        width: 16px;
        height: 16px;
      }
    }
  `,
})
export class SnackbarToastComponent {
  readonly data = inject<SnackbarToastData>(MAT_SNACK_BAR_DATA);
  readonly snackBarRef = inject(MatSnackBarRef<SnackbarToastComponent>);
}
