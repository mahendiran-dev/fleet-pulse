import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { TimeSeriesPoint } from '../../core/utils/downsample.utils';

@Component({
  selector: 'app-service-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './service-chart.html',
  styleUrl: './service-chart.scss',
})
export class ServiceChartComponent {
  readonly title = input.required<string>();
  readonly unit = input('');
  readonly stroke = input('#38bdf8');
  readonly points = input.required<readonly TimeSeriesPoint[]>();

  readonly latestLabel = computed(() => {
    const pts = this.points();
    if (pts.length === 0) return '—';
    const last = pts[pts.length - 1];
    return `${last.value}${this.unit()}`;
  });

  readonly polylinePoints = computed(() => {
    const pts = this.points();
    if (pts.length < 2) return '';

    const width = 600;
    const height = 150;
    const pad = 8;

    let minV = pts[0].value;
    let maxV = pts[0].value;
    for (const p of pts) {
      if (p.value < minV) minV = p.value;
      if (p.value > maxV) maxV = p.value;
    }

    const minTs = pts[0].ts;
    const spanTs = Math.max(1, pts[pts.length - 1].ts - minTs);
    const spanV = Math.max(1e-6, maxV - minV);

    return pts
      .map((p) => {
        const x = pad + ((p.ts - minTs) / spanTs) * (width - pad * 2);
        const y = height - pad - ((p.value - minV) / spanV) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  });
}
