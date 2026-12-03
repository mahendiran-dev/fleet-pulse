import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';

export interface ConfirmDialogData {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  confirmColor?: 'primary' | 'warn';
}

@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ resolvedTitle() }}</h2>
    <mat-dialog-content>
      <p>{{ resolvedMessage() }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false">
        {{ resolvedCancelText() }}
      </button>
      <button mat-flat-button [color]="resolvedColor()" type="button" [mat-dialog-close]="true">
        {{ resolvedConfirmText() }}
      </button>
    </mat-dialog-actions>
  `,
})
export class ConfirmDialogComponent {
  private readonly data = inject<ConfirmDialogData | null>(MAT_DIALOG_DATA, { optional: true });

  readonly title = input<string>('Confirm Action');
  readonly message = input<string>('Are you sure?');
  readonly confirmText = input<string>('Confirm');
  readonly cancelText = input<string>('Cancel');
  readonly confirmColor = input<'primary' | 'warn'>('primary');

  resolvedTitle(): string {
    return this.data?.title ?? this.title();
  }

  resolvedMessage(): string {
    return this.data?.message ?? this.message();
  }

  resolvedConfirmText(): string {
    return this.data?.confirmText ?? this.confirmText();
  }

  resolvedCancelText(): string {
    return this.data?.cancelText ?? this.cancelText();
  }

  resolvedColor(): 'primary' | 'warn' {
    return this.data?.confirmColor ?? this.confirmColor();
  }
}
