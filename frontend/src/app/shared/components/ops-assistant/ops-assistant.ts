import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { APP_CONFIG } from '../../../core/config/app.constants';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderSimpleMarkdown(raw: string): string {
  const escaped = escapeHtml(raw);
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br />');
}

@Component({
  selector: 'app-ops-assistant',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  templateUrl: './ops-assistant.html',
  styleUrl: './ops-assistant.scss',
})
export class OpsAssistantComponent {
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);
  private activeSource: EventSource | null = null;

  question = '';
  readonly isOpen = signal(false);
  readonly streaming = signal(false);
  readonly messages = signal<AssistantMessage[]>([]);

  constructor() {
    this.destroyRef.onDestroy(() => this.closeStream());
  }

  toggle(): void {
    this.isOpen.update((open) => !open);
  }

  close(): void {
    this.isOpen.set(false);
  }

  formatMarkdown(text: string): string {
    return renderSimpleMarkdown(text);
  }

  async ask(): Promise<void> {
    const trimmed = this.question.trim();
    if (!trimmed || this.streaming()) return;

    this.question = '';
    const userMsg: AssistantMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    const assistantId = `a-${Date.now()}`;
    this.messages.update((list) => [
      ...list,
      userMsg,
      { id: assistantId, role: 'assistant', text: '' },
    ]);
    this.streaming.set(true);

    let token = this.auth.accessToken;
    if (this.auth.isTokenExpired()) {
      try {
        const refreshed = await firstValueFrom(this.auth.refreshAccessToken());
        token = refreshed.accessToken;
      } catch {
        this.finishWithError(assistantId, 'Session expired. Please sign in again.');
        return;
      }
    }

    if (!token) {
      this.finishWithError(assistantId, 'Authentication token unavailable.');
      return;
    }

    const url = `${APP_CONFIG.apiBaseUrl}/assistant/stream?q=${encodeURIComponent(trimmed)}&access_token=${encodeURIComponent(token)}`;
    const source = new EventSource(url);
    this.activeSource = source;

    source.addEventListener('token', (evt: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(evt.data) as { text?: string };
        const chunk = parsed.text ?? '';
        this.messages.update((list) =>
          list.map((m) => (m.id === assistantId ? { ...m, text: m.text + chunk } : m)),
        );
      } catch {
        // Ignore malformed token chunk
      }
    });

    source.addEventListener('done', () => {
      this.closeStream();
    });

    source.addEventListener('error', () => {
      this.finishWithError(assistantId, 'Assistant stream interrupted.');
    });

    source.onerror = () => {
      if (this.streaming()) {
        this.finishWithError(assistantId, 'Failed to stream assistant response.');
      }
    };
  }

  stop(): void {
    this.closeStream();
  }

  private finishWithError(id: string, errText: string): void {
    this.closeStream();
    this.messages.update((list) =>
      list.map((m) =>
        m.id === id ? { ...m, text: m.text ? `${m.text}\n[${errText}]` : errText, error: true } : m,
      ),
    );
  }

  private closeStream(): void {
    this.activeSource?.close();
    this.activeSource = null;
    this.streaming.set(false);
  }
}
