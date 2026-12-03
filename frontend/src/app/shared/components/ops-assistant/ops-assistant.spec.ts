import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../../core/auth/auth.store';
import { OpsAssistantComponent } from './ops-assistant';

class MockEventSource {
  static instances: MockEventSource[] = [];
  readonly listeners = new Map<string, Array<(evt: MessageEvent<string>) => void>>();
  close = vi.fn();

  constructor(readonly url: string) {
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: (evt: MessageEvent<string>) => void): void {
    const existing = this.listeners.get(type) ?? [];
    existing.push(cb);
    this.listeners.set(type, existing);
  }

  emit(type: string, data: unknown): void {
    const evt = new MessageEvent(type, { data: JSON.stringify(data) });
    for (const cb of this.listeners.get(type) ?? []) {
      cb(evt);
    }
  }
}

describe('OpsAssistantComponent', () => {
  const originalEventSource = globalThis.EventSource;

  afterEach(() => {
    MockEventSource.instances = [];
    globalThis.EventSource = originalEventSource;
  });

  function setup() {
    globalThis.EventSource = MockEventSource as unknown as typeof EventSource;
    TestBed.configureTestingModule({
      imports: [OpsAssistantComponent],
      providers: [
        {
          provide: AuthStore,
          useValue: {
            accessToken: 'tok-123',
            isTokenExpired: () => false,
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(OpsAssistantComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('starts collapsed to the AI icon and toggles the Ask Ops card open and closed', () => {
    const fixture = setup();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.ai-fab')).not.toBeNull();
    expect(el.querySelector('.assistant-panel')).toBeNull();

    (el.querySelector('.ai-fab') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('.ai-fab')).toBeNull();
    expect(el.querySelector('.assistant-panel')).not.toBeNull();

    (el.querySelector('.close-panel-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('.ai-fab')).not.toBeNull();
    expect(el.querySelector('.assistant-panel')).toBeNull();
  });

  it('streams assistant reply tokens for a submitted query', async () => {
    const fixture = setup();
    const el = fixture.nativeElement as HTMLElement;

    (el.querySelector('.ai-fab') as HTMLButtonElement).click();
    fixture.detectChanges();

    fixture.componentInstance.question = 'Why is checkout-api degraded?';
    await fixture.componentInstance.ask();
    fixture.detectChanges();

    expect(MockEventSource.instances).toHaveLength(1);
    const source = MockEventSource.instances[0];
    expect(source.url).toContain('/assistant/stream?q=Why%20is%20checkout-api%20degraded%3F');

    source.emit('token', { text: 'Elevated p95' });
    source.emit('token', { text: ' latency detected.' });
    fixture.detectChanges();

    expect(el.textContent).toContain('Why is checkout-api degraded?');
    expect(el.textContent).toContain('Elevated p95 latency detected.');

    source.emit('done', {});
    fixture.detectChanges();

    expect(fixture.componentInstance.streaming()).toBe(false);
    expect(source.close).toHaveBeenCalledTimes(1);
  });
});
