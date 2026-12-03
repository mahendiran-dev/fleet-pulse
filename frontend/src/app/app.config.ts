import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, ErrorHandler, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { authInterceptor } from './core/auth/auth.interceptor';
import { httpResilienceInterceptor } from './core/http/http-resilience.interceptor';
import { TelemetryErrorHandler } from './core/http/telemetry-error.handler';
import { PollingTransport } from './core/stream/polling.transport';
import { SseTransport } from './core/stream/sse.transport';
import { STREAM_TRANSPORTS } from './core/stream/stream-transport';
import { WebSocketTransport } from './core/stream/websocket.transport';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: TelemetryErrorHandler },
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor, httpResilienceInterceptor])),
    { provide: STREAM_TRANSPORTS, useClass: WebSocketTransport, multi: true },
    { provide: STREAM_TRANSPORTS, useClass: SseTransport, multi: true },
    { provide: STREAM_TRANSPORTS, useClass: PollingTransport, multi: true },
  ],
};
