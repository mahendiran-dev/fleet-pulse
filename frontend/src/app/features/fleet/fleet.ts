import { ScrollingModule } from '@angular/cdk/scrolling';
import { DecimalPipe } from '@angular/common';
import {
  afterEveryRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import type { ServiceRow, ServiceStatus } from '../../core/models/service.model';
import { FleetStore } from '../../core/stream/fleet.store';
import { StreamManagerService } from '../../core/stream/stream-manager.service';
import {
  type FleetQueryState,
  type FleetSortField,
  parseFleetQueryParams,
  toFleetQueryParams,
} from '../../core/utils/url-state.utils';
import { ErrorPanelComponent } from '../../shared/components/error-panel/error-panel';
import { IncidentPanelComponent } from '../../shared/components/incident-panel/incident-panel';
import { FlashOnChangeDirective } from '../../shared/directives/flash-on-change.directive';
import { RelativeSecondsPipe } from '../../shared/pipes/relative-seconds.pipe';
import { NotificationService } from '../../shared/services/notification.service';
import { RulesService } from '../rules/rules.service';

const STATUS_WEIGHT: Record<ServiceStatus, number> = {
  down: 3,
  degraded: 2,
  healthy: 1,
};

@Component({
  selector: 'app-fleet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollingModule,
    DecimalPipe,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    FlashOnChangeDirective,
    RelativeSecondsPipe,
    ErrorPanelComponent,
    IncidentPanelComponent,
  ],
  templateUrl: './fleet.html',
  styleUrl: './fleet.scss',
})
export class FleetComponent implements OnInit {
  readonly store = inject(FleetStore);
  private readonly auth = inject(AuthStore);
  private readonly stream = inject(StreamManagerService);
  private readonly rulesService = inject(RulesService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly tbodyRef = viewChild<ElementRef<HTMLTableSectionElement>>('fleetBody');

  readonly health = this.stream.health;
  readonly counters = this.stream.counters;
  readonly accessWarning = this.auth.accessWarning;
  readonly domRowCount = signal(0);

  readonly statusSummary = computed(() => {
    let healthy = 0;
    let degraded = 0;
    let down = 0;
    for (const row of this.store.rows()) {
      if (row.status === 'healthy') healthy++;
      else if (row.status === 'degraded') degraded++;
      else down++;
    }
    return {
      total: this.store.rows().length,
      healthy,
      degraded,
      down,
    };
  });

  readonly queryState = signal<FleetQueryState>({
    search: '',
    status: 'all',
    sort: 'p95',
    dir: 'desc',
  });

  readonly filteredRows = computed(() => {
    const { search, status, sort, dir } = this.queryState();
    const term = search.trim().toLowerCase();
    const factor = dir === 'asc' ? 1 : -1;

    const filtered = this.store.rows().filter((row) => {
      if (status !== 'all' && row.status !== status) return false;
      if (!term) return true;
      return (
        row.name.toLowerCase().includes(term) ||
        row.id.toLowerCase().includes(term) ||
        row.team.toLowerCase().includes(term)
      );
    });

    return filtered.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name) * factor;
      if (sort === 'status') return (STATUS_WEIGHT[a.status] - STATUS_WEIGHT[b.status]) * factor;
      return (a[sort] - b[sort]) * factor;
    });
  });

  constructor() {
    afterEveryRender(() => {
      const count = this.tbodyRef()?.nativeElement.querySelectorAll('tr').length ?? 0;
      if (count !== this.domRowCount()) {
        this.domRowCount.set(count);
      }
    });

    effect(() => {
      const warning = this.accessWarning();
      if (warning) {
        this.notifications.warning(warning);
      }
    });
  }

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      this.queryState.set(parseFleetQueryParams(params));
    });

    if (this.store.rows().length === 0) {
      void this.store.initialize();
    }
    if (this.rulesService.rules().length === 0) {
      this.rulesService.loadRules().subscribe({ error: () => undefined });
    }
  }

  trackById(_index: number, row: ServiceRow): string {
    return row.id;
  }

  dismissAccessWarning(): void {
    this.auth.clearAccessWarning();
  }

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.updateQuery({ ...this.queryState(), search: value });
  }

  onStatusChange(status: ServiceStatus | 'all'): void {
    this.updateQuery({ ...this.queryState(), status });
  }

  clearFilters(): void {
    this.updateQuery({ ...this.queryState(), search: '', status: 'all' });
  }

  toggleSort(field: FleetSortField): void {
    const curr = this.queryState();
    const nextDir = curr.sort === field && curr.dir === 'desc' ? 'asc' : 'desc';
    this.updateQuery({ ...curr, sort: field, dir: nextDir });
  }

  ariaSort(field: FleetSortField): 'ascending' | 'descending' | 'none' {
    const curr = this.queryState();
    if (curr.sort !== field) return 'none';
    return curr.dir === 'asc' ? 'ascending' : 'descending';
  }

  retryLoad(): void {
    void this.store.initialize();
  }

  private updateQuery(next: FleetQueryState): void {
    this.queryState.set(next);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: toFleetQueryParams(next),
      replaceUrl: true,
    });
  }
}
