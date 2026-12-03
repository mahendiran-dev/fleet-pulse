import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { CircuitBreakerService } from '../../../core/http/circuit-breaker.service';
import { StreamManagerService } from '../../../core/stream/stream-manager.service';
import { RelativeSecondsPipe } from '../../pipes/relative-seconds.pipe';

@Component({
  selector: 'app-connection-badge',
  imports: [RelativeSecondsPipe],
  templateUrl: './connection-badge.html',
  styleUrl: './connection-badge.scss',
})
export class ConnectionBadgeComponent {
  private readonly stream = inject(StreamManagerService);
  private readonly breaker = inject(CircuitBreakerService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly now = signal(Date.now());
  readonly health = this.stream.health;
  readonly circuitState = this.breaker.circuitState;

  readonly label = computed(() => {
    const h = this.health();
    if (h.phase === 'offline') return 'Offline';
    if (h.isStale && h.lastEventAt !== null) {
      const ago = Math.max(0, Math.floor((this.now() - h.lastEventAt) / 1000));
      return `Stale: last event ${ago} s ago`;
    }
    if (h.phase === 'reconnecting') {
      return h.reconnectInSec !== null ? `Reconnecting in ${h.reconnectInSec} s` : 'Reconnecting';
    }
    if (h.transport === 'websocket') return 'Live (WebSocket)';
    if (h.transport === 'sse') return 'Live (SSE)';
    return 'Polling';
  });

  readonly badgeClass = computed(() => {
    const h = this.health();
    if (h.phase === 'offline') return 'connection-badge state-offline';
    if (h.isStale || h.phase === 'reconnecting') return 'connection-badge state-warn';
    if (h.transport === 'polling') return 'connection-badge state-polling';
    return 'connection-badge state-live';
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }
}
