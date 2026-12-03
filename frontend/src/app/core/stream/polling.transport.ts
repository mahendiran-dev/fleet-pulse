import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { concatMap, Observable, of, switchMap, timer } from 'rxjs';
import { APP_CONFIG } from '../config/app.constants';
import type { SnapshotResponse } from '../models/metric.model';
import type { StreamTransport, TransportPacket } from './stream-transport';

@Injectable()
export class PollingTransport implements StreamTransport {
  readonly kind = 'polling' as const;
  readonly priority = 2;

  private readonly http = inject(HttpClient);

  connect(): Observable<TransportPacket> {
    let opened = false;
    return timer(0, APP_CONFIG.stream.pollingIntervalMs).pipe(
      switchMap(() => this.http.get<SnapshotResponse>(`${APP_CONFIG.apiBaseUrl}/metrics/snapshot`)),
      concatMap((snapshot) => {
        if (!opened) {
          opened = true;
          return of<TransportPacket[]>({ kind: 'open' }, { kind: 'snapshot', payload: snapshot });
        }
        return of<TransportPacket[]>({ kind: 'snapshot', payload: snapshot });
      }),
    );
  }
}
