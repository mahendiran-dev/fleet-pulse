import { TestBed } from '@angular/core/testing';
import { MAT_SNACK_BAR_DATA, MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { describe, expect, it, vi } from 'vitest';
import { NotificationService } from './notification.service';
import { SnackbarToastComponent } from './snackbar-toast';

describe('NotificationService', () => {
  function setup() {
    const openFromComponent = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: MatSnackBar, useValue: { openFromComponent } }],
    });
    return { service: TestBed.inject(NotificationService), openFromComponent };
  }

  it('opens a light green snackbar at top-right with 5s timeout on add', () => {
    const { service, openFromComponent } = setup();

    service.added('Rule "latency" added');

    expect(openFromComponent).toHaveBeenCalledWith(SnackbarToastComponent, {
      data: { message: 'Rule "latency" added', tone: 'success' },
      duration: 5000,
      horizontalPosition: 'end',
      verticalPosition: 'top',
      panelClass: ['fp-snackbar', 'fp-snackbar-success'],
    });
  });

  it('opens a light blue snackbar at top-right with 5s timeout on update', () => {
    const { service, openFromComponent } = setup();

    service.updated('Rule "latency" updated');

    expect(openFromComponent).toHaveBeenCalledWith(SnackbarToastComponent, {
      data: { message: 'Rule "latency" updated', tone: 'info' },
      duration: 5000,
      horizontalPosition: 'end',
      verticalPosition: 'top',
      panelClass: ['fp-snackbar', 'fp-snackbar-info'],
    });
  });

  it('opens a light red snackbar at top-right on delete and error', () => {
    const { service, openFromComponent } = setup();

    service.deleted('Rule "latency" deleted');
    service.error('Failed to save rule');

    expect(openFromComponent).toHaveBeenNthCalledWith(1, SnackbarToastComponent, {
      data: { message: 'Rule "latency" deleted', tone: 'danger' },
      duration: 5000,
      horizontalPosition: 'end',
      verticalPosition: 'top',
      panelClass: ['fp-snackbar', 'fp-snackbar-danger'],
    });
    expect(openFromComponent).toHaveBeenNthCalledWith(2, SnackbarToastComponent, {
      data: { message: 'Failed to save rule', tone: 'danger' },
      duration: 5000,
      horizontalPosition: 'end',
      verticalPosition: 'top',
      panelClass: ['fp-snackbar', 'fp-snackbar-danger'],
    });
  });

  it('opens a light yellow warning snackbar at top-right', () => {
    const { service, openFromComponent } = setup();

    service.warning('Alert: High p95 on payments-api');

    expect(openFromComponent).toHaveBeenCalledWith(SnackbarToastComponent, {
      data: { message: 'Alert: High p95 on payments-api', tone: 'warning' },
      duration: 5000,
      horizontalPosition: 'end',
      verticalPosition: 'top',
      panelClass: ['fp-snackbar', 'fp-snackbar-warning'],
    });
  });

  it('dismisses the snackbar when the X cross button is clicked', () => {
    const dismiss = vi.fn();
    TestBed.configureTestingModule({
      imports: [SnackbarToastComponent],
      providers: [
        { provide: MAT_SNACK_BAR_DATA, useValue: { message: 'Rule added', tone: 'success' } },
        { provide: MatSnackBarRef, useValue: { dismiss } },
      ],
    });

    const fixture = TestBed.createComponent(SnackbarToastComponent);
    fixture.detectChanges();

    const closeBtn = fixture.nativeElement.querySelector('.toast-close') as HTMLButtonElement;
    expect(closeBtn.getAttribute('aria-label')).toBe('Close notification');
    closeBtn.click();

    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
