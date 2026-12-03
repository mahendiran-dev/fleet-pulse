import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../../core/auth/auth.store';
import { ThemeService } from '../../../core/config/theme.service';
import { FleetStore } from '../../../core/stream/fleet.store';
import { StreamManagerService } from '../../../core/stream/stream-manager.service';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog';
import { ShellComponent } from './shell';

describe('ShellComponent logout confirmation', () => {
  function setup(confirmResult: boolean) {
    const open = vi.fn(() => ({ afterClosed: () => of(confirmResult) }));
    const stop = vi.fn();
    const logout = vi.fn();

    TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: { open } },
        {
          provide: AuthStore,
          useValue: {
            user: signal({ email: 'operator@pulse.dev', role: 'operator' as const }),
            isOperator: signal(true),
            logout,
          },
        },
        {
          provide: FleetStore,
          useValue: {
            stop,
          },
        },
        {
          provide: ThemeService,
          useValue: {
            mode: signal('system' as const),
            cycleMode: vi.fn(),
          },
        },
        {
          provide: StreamManagerService,
          useValue: {
            health: signal({
              phase: 'connected' as const,
              transport: 'websocket' as const,
              isStale: false,
              lastEventAt: null,
              reconnectInSec: null,
            }),
          },
        },
      ],
    }).overrideComponent(ShellComponent, {
      set: {
        template: '<button type="button" (click)="onLogout()">Logout</button>',
      },
    });

    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();
    return { fixture, open, stop, logout };
  }

  it('asks for confirmation and logs out immediately when confirmed', () => {
    const { fixture, open, stop, logout } = setup(true);

    fixture.componentInstance.onLogout();

    expect(open).toHaveBeenCalledWith(ConfirmDialogComponent, {
      width: '380px',
      data: {
        title: 'Confirm Logout',
        message: 'Do you want to logout?',
        confirmText: 'Logout',
        cancelText: 'Cancel',
        confirmColor: 'warn',
      },
    });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(logout).toHaveBeenCalledWith('/fleet');
  });

  it('does not log out when the confirmation dialog is canceled', () => {
    const { fixture, stop, logout } = setup(false);

    fixture.componentInstance.onLogout();

    expect(stop).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  });

  it('exposes stream status label for profile details card', () => {
    const { fixture } = setup(false);

    expect(fixture.componentInstance.streamStatusLabel()).toBe('Live (WebSocket)');
  });
});
