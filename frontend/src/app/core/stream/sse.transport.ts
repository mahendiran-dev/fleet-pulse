import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app.constants';
import type { StreamTransport, TransportPacket } from './stream-transport';

@Injectable()
export class SseTransport implements StreamTransport {
  readonly kind = 'sse' as const;
  readonly priority = 1;

  connect(token: string): Observable<TransportPacket> {
    return new Observable<TransportPacket>((subscriber) => {
      const url = `${APP_CONFIG.apiBaseUrl}/stream/sse?access_token=${encodeURIComponent(token)}`;
      const source = new EventSource(url);

      const connectTimer = setTimeout(() => {
        if (source.readyState !== EventSource.OPEN) {
          source.close();
          subscriber.error(new Error('SSE connection timeout'));
        }
      }, APP_CONFIG.stream.connectTimeoutMs);

      source.onopen = () => {
        clearTimeout(connectTimer);
        subscriber.next({ kind: 'open' });
      };

      const onData = (event: MessageEvent<string>) => {
        subscriber.next({ kind: 'raw', payload: event.data });
      };

      source.addEventListener('metric', onData as EventListener);
      source.addEventListener('ping', onData as EventListener);
      source.onmessage = onData;

      source.onerror = () => {
        clearTimeout(connectTimer);
        source.close();
        subscriber.error(new Error('SSE connection error'));
      };

      return () => {
        clearTimeout(connectTimer);
        source.removeEventListener('metric', onData as EventListener);
        source.removeEventListener('ping', onData as EventListener);
        source.close();
      };
    });
  }
}
