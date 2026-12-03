import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';
import type { TransportKind } from '../models/connection.model';

export type TransportPacket =
  { kind: 'open' } | { kind: 'raw'; payload: string } | { kind: 'snapshot'; payload: unknown };

export class StreamTransportError extends Error {
  constructor(
    message: string,
    readonly authFailed = false,
  ) {
    super(message);
    this.name = 'StreamTransportError';
  }
}

export interface StreamTransport {
  readonly kind: TransportKind;
  readonly priority: number;
  connect(token: string): Observable<TransportPacket>;
  probe?(token: string): Observable<boolean>;
}

export const STREAM_TRANSPORTS = new InjectionToken<readonly StreamTransport[]>(
  'STREAM_TRANSPORTS',
);
