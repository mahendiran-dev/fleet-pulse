import { inject, Injectable } from '@angular/core';
import { MatSnackBar, type MatSnackBarRef } from '@angular/material/snack-bar';
import {
  type NotificationTone,
  SnackbarToastComponent,
  type SnackbarToastData,
} from './snackbar-toast';

export type { NotificationTone };

const PANEL_CLASS_BY_TONE: Record<NotificationTone, string> = {
  success: 'fp-snackbar-success',
  info: 'fp-snackbar-info',
  danger: 'fp-snackbar-danger',
  warning: 'fp-snackbar-warning',
};

const AUTO_CLOSE_MS = 5_000;

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly snackBar = inject(MatSnackBar);

  show(
    message: string,
    tone: NotificationTone = 'info',
    duration = AUTO_CLOSE_MS,
  ): MatSnackBarRef<SnackbarToastComponent> {
    return this.snackBar.openFromComponent<SnackbarToastComponent, SnackbarToastData>(
      SnackbarToastComponent,
      {
        data: { message, tone },
        duration,
        horizontalPosition: 'end',
        verticalPosition: 'top',
        panelClass: ['fp-snackbar', PANEL_CLASS_BY_TONE[tone]],
      },
    );
  }

  added(message: string): MatSnackBarRef<SnackbarToastComponent> {
    return this.show(message, 'success');
  }

  updated(message: string): MatSnackBarRef<SnackbarToastComponent> {
    return this.show(message, 'info');
  }

  deleted(message: string): MatSnackBarRef<SnackbarToastComponent> {
    return this.show(message, 'danger');
  }

  error(message: string): MatSnackBarRef<SnackbarToastComponent> {
    return this.show(message, 'danger');
  }

  warning(message: string): MatSnackBarRef<SnackbarToastComponent> {
    return this.show(message, 'warning');
  }
}
