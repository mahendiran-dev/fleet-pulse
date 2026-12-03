import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { firstValueFrom, Observable, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmLeaveDialogComponent } from './confirm-leave-dialog';
import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;

  it('allows navigation immediately when there are no unsaved changes', () => {
    const open = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: MatDialog, useValue: { open } }],
    });

    const result = TestBed.runInInjectionContext(() =>
      unsavedChangesGuard({ hasUnsavedChanges: () => false }, route, state, state),
    );

    expect(result).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });

  it('opens custom MatDialog when form has unsaved changes', async () => {
    const open = vi.fn(() => ({ afterClosed: () => of(true) }));
    TestBed.configureTestingModule({
      providers: [{ provide: MatDialog, useValue: { open } }],
    });

    const result$ = TestBed.runInInjectionContext(() =>
      unsavedChangesGuard({ hasUnsavedChanges: () => true }, route, state, state),
    ) as Observable<boolean>;

    expect(await firstValueFrom(result$)).toBe(true);
    expect(open).toHaveBeenCalledWith(ConfirmLeaveDialogComponent, {
      width: '400px',
      disableClose: true,
    });
  });
});
