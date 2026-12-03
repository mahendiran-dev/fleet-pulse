import { inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import type { CanDeactivateFn } from '@angular/router';
import { map } from 'rxjs';
import { ConfirmLeaveDialogComponent } from './confirm-leave-dialog';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (!component.hasUnsavedChanges()) {
    return true;
  }

  const dialog = inject(MatDialog);
  return dialog
    .open(ConfirmLeaveDialogComponent, {
      width: '400px',
      disableClose: true,
    })
    .afterClosed()
    .pipe(map((confirmed) => Boolean(confirmed)));
};
