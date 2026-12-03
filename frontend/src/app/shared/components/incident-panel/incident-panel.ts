import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { AuthStore } from '../../../core/auth/auth.store';
import { IncidentStore } from '../../../core/stream/incident.store';

@Component({
  selector: 'app-incident-panel',
  imports: [DatePipe, MatButtonModule],
  templateUrl: './incident-panel.html',
  styleUrl: './incident-panel.scss',
})
export class IncidentPanelComponent {
  readonly store = inject(IncidentStore);
  readonly auth = inject(AuthStore);
  readonly incidents = this.store.incidents;
}
