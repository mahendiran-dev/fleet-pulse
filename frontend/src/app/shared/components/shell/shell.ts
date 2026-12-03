import { Component, computed, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { FleetStore } from '../../../core/stream/fleet.store';
import { StreamManagerService } from '../../../core/stream/stream-manager.service';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog';
import { OpsAssistantComponent } from '../ops-assistant/ops-assistant';
import { ThemeDockComponent } from '../theme-dock/theme-dock';

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatToolbarModule,
    MatButtonModule,
    MatMenuModule,
    MatDividerModule,
    OpsAssistantComponent,
    ThemeDockComponent,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class ShellComponent {
  readonly auth = inject(AuthStore);
  private readonly stream = inject(StreamManagerService);
  private readonly fleet = inject(FleetStore);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly streamStatusLabel = computed(() => {
    const h = this.stream.health();
    if (h.phase === 'offline') return 'Offline';
    if (h.phase === 'reconnecting') return 'Reconnecting';
    if (h.transport === 'websocket') return 'Live (WebSocket)';
    if (h.transport === 'sse') return 'Live (SSE)';
    return 'Polling';
  });

  readonly streamLive = computed(() => {
    const h = this.stream.health();
    return h.phase === 'connected' && !h.isStale;
  });

  onLogout(): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        width: '380px',
        data: {
          title: 'Confirm Logout',
          message: 'Do you want to logout?',
          confirmText: 'Logout',
          cancelText: 'Cancel',
          confirmColor: 'warn',
        },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.fleet.stop();
        this.auth.logout('/fleet');
      });
  }
}
