import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { APP_CONFIG } from '../../core/config/app.constants';
import { type ThemeMode, ThemeService } from '../../core/config/theme.service';
import { IncidentStore } from '../../core/stream/incident.store';
import { StreamManagerService } from '../../core/stream/stream-manager.service';
import { NotificationService } from '../../shared/services/notification.service';

interface OperatorSettings {
  displayName: string;
  soundAlerts: boolean;
  staleBannerSeconds: number;
  theme: ThemeMode;
}

@Component({
  selector: 'app-settings',
  imports: [
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class SettingsComponent {
  private readonly stream = inject(StreamManagerService);
  private readonly incidentStore = inject(IncidentStore);
  private readonly themeService = inject(ThemeService);
  private readonly notifications = inject(NotificationService);

  model: OperatorSettings = {
    displayName: 'Primary On-Call',
    soundAlerts: this.incidentStore.soundAlerts,
    staleBannerSeconds: APP_CONFIG.stream.staleThresholdMs / 1000,
    theme: this.themeService.mode(),
  };

  save(valid: boolean): void {
    if (!valid) return;
    this.stream.setStaleThresholdSeconds(this.model.staleBannerSeconds);
    this.incidentStore.setSoundAlerts(this.model.soundAlerts);
    this.themeService.setMode(this.model.theme);
    this.notifications.updated('Preferences saved');
  }
}
