import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog';

@Component({
  selector: 'app-confirm-leave-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialogComponent],
  template: `
    <app-confirm-dialog
      title="Unsaved Alert Rule Changes"
      message="You have unsaved changes in the rule editor. Leave without saving?"
      cancelText="Stay on page"
      confirmText="Leave without saving"
      confirmColor="warn"
    />
  `,
})
export class ConfirmLeaveDialogComponent {}
