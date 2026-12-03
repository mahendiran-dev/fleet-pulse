import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from '../config/app.constants';
import {
  StreamTransportError,
  type StreamTransport,
  type TransportPacket,
} from './stream-transport';

@Injectable()
export class WebSocketTransport implements StreamTransport {
  readonly kind = 'websocket' as const;
  readonly priority = 0;

  connect(token: string): Observable<TransportPacket> {
    return new Observable<TransportPacket>((subscriber) => {
      const url = `${APP_CONFIG.wsBaseUrl}/stream?access_token=${encodeURIComponent(token)}`;
      const socket = new WebSocket(url);

      const connectTimer = setTimeout(() => {
        if (socket.readyState !== WebSocket.OPEN) {
          socket.close();
          subscriber.error(new Error('WebSocket connection timeout'));
        }
      }, APP_CONFIG.stream.connectTimeoutMs);

      socket.onopen = () => {
        clearTimeout(connectTimer);
        subscriber.next({ kind: 'open' });
      };

      socket.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data === 'string') {
          subscriber.next({ kind: 'raw', payload: event.data });
        }
      };

      socket.onerror = () => {
        clearTimeout(connectTimer);
        subscriber.error(new Error('WebSocket error'));
      };

      socket.onclose = (event) => {
        clearTimeout(connectTimer);
        subscriber.error(
          new StreamTransportError(`WebSocket closed (${event.code})`, event.code === 4401),
        );
      };

      return () => {
        clearTimeout(connectTimer);
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close();
        }
      };
    });
  }
}
