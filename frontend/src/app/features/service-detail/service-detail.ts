import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  catchError,
  combineLatest,
  EMPTY,
  filter,
  map,
  startWith,
  Subject,
  switchMap,
  tap,
} from 'rxjs';
import { APP_CONFIG } from '../../core/config/app.constants';
import { extractApiErrorMessage } from '../../core/http/api-error.utils';
import type { HistoryPoint, HistoryResponse } from '../../core/models/metric.model';
import { FleetStore } from '../../core/stream/fleet.store';
import { StreamManagerService } from '../../core/stream/stream-manager.service';
import { downsampleSeries, type TimeSeriesPoint } from '../../core/utils/downsample.utils';
import { ErrorPanelComponent } from '../../shared/components/error-panel/error-panel';
import { NotificationService } from '../../shared/services/notification.service';
import { RulesService } from '../rules/rules.service';
import { ServiceChartComponent } from './service-chart';

export type HistoryRangeMinutes = 5 | 15 | 60;

function isValidHistoryPoint(point: HistoryPoint): boolean {
  return (
    Number.isFinite(point.ts) &&
    Number.isFinite(point.p95) &&
    Number.isFinite(point.errRate) &&
    Number.isFinite(point.rps)
  );
}

@Component({
  selector: 'app-service-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, ServiceChartComponent, ErrorPanelComponent],
  templateUrl: './service-detail.html',
  styleUrl: './service-detail.scss',
})
export class ServiceDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly fleet = inject(FleetStore);
  private readonly stream = inject(StreamManagerService);
  private readonly rulesService = inject(RulesService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reloadTrigger$ = new Subject<void>();

  readonly health = this.stream.health;
  readonly serviceId = signal('');
  readonly selectedMinutes = signal<HistoryRangeMinutes>(APP_CONFIG.charts.defaultHistoryMinutes);
  private readonly selectedMinutes$ = toObservable(this.selectedMinutes);
  readonly rawPoints = signal<HistoryPoint[]>([]);
  readonly chartError = signal<string | null>(null);

  readonly p95Series = computed(() => this.reduceSeries('p95'));
  readonly errSeries = computed(() => this.reduceSeries('errRate'));
  readonly rpsSeries = computed(() => this.reduceSeries('rps'));

  ngOnInit(): void {
    if (this.fleet.rows().length === 0) {
      void this.fleet.initialize();
    }
    if (this.rulesService.rules().length === 0) {
      this.rulesService.loadRules().subscribe({ error: () => undefined });
    }

    combineLatest([
      this.route.paramMap.pipe(
        map((params) => params.get('id') ?? ''),
        filter(Boolean),
      ),
      this.selectedMinutes$,
    ])
      .pipe(
        switchMap(([id, minutes]) => {
          // Immediately clear stale points before switching so previous service data never flashes.
          this.serviceId.set(id);
          this.rawPoints.set([]);
          this.chartError.set(null);

          return this.reloadTrigger$.pipe(
            startWith(undefined),
            switchMap(() => {
              this.chartError.set(null);
              return this.http
                .get<HistoryResponse>(`${APP_CONFIG.apiBaseUrl}/metrics/history`, {
                  params: {
                    serviceId: id,
                    minutes: String(minutes),
                  },
                })
                .pipe(
                  tap((res) => {
                    if (!Array.isArray(res?.points)) {
                      throw new Error('Malformed history payload');
                    }
                    this.rawPoints.set(res.points.filter(isValidHistoryPoint));
                  }),
                  switchMap(() => this.stream.events$.pipe(filter((evt) => evt.serviceId === id))),
                  catchError((err: unknown) => {
                    const msg = extractApiErrorMessage(err, 'Failed to load service history');
                    this.chartError.set(msg);
                    this.notifications.error(msg);
                    return EMPTY;
                  }),
                );
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((liveEvent) => {
        const nextPoint: HistoryPoint = {
          ts: liveEvent.ts,
          p95: liveEvent.p95,
          errRate: liveEvent.errRate,
          rps: liveEvent.rps,
        };
        if (!isValidHistoryPoint(nextPoint)) return;

        const windowStart = Date.now() - this.selectedMinutes() * 60 * 1000;
        this.rawPoints.update((pts) => [...pts, nextPoint].filter((p) => p.ts >= windowStart));
      });
  }

  setRange(minutes: HistoryRangeMinutes): void {
    if (this.selectedMinutes() !== minutes) {
      this.selectedMinutes.set(minutes);
    }
  }

  reload(): void {
    this.reloadTrigger$.next();
  }

  private reduceSeries(field: 'p95' | 'errRate' | 'rps'): TimeSeriesPoint[] {
    const mapped = this.rawPoints().map((p) => ({ ts: p.ts, value: p[field] }));
    return downsampleSeries(mapped, APP_CONFIG.charts.maxPointsPerSeries);
  }
}
