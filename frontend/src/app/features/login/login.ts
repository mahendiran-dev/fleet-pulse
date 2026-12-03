import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { extractApiErrorMessage } from '../../core/http/api-error.utils';
import type { UserRole } from '../../core/models/auth.model';
import { OfflineCacheService } from '../../core/stream/offline-cache.service';
import { RelativeSecondsPipe } from '../../shared/pipes/relative-seconds.pipe';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    RelativeSecondsPipe,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly offlineCache = inject(OfflineCacheService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isOnline = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly cachedSnapshot = this.offlineCache.loadSnapshot();
  readonly cachedRules = this.offlineCache.loadRules();
  readonly pending = signal(false);
  readonly hidePassword = signal(true);
  readonly serverError = signal<string | null>(null);

  constructor() {
    if (typeof window !== 'undefined') {
      const onOnline = () => this.isOnline.set(true);
      const onOffline = () => this.isOnline.set(false);
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      });
    }
  }

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  togglePasswordVisibility(): void {
    this.hidePassword.update((hidden) => !hidden);
  }

  fillDemo(role: UserRole): void {
    this.serverError.set(null);
    this.form.setValue({
      email: role === 'operator' ? 'operator@pulse.dev' : 'viewer@pulse.dev',
      password: 'pulse123',
    });
    this.form.markAsDirty();
  }

  submit(): void {
    if (this.form.invalid || this.pending()) return;
    this.pending.set(true);
    this.serverError.set(null);

    this.auth.login(this.form.getRawValue()).subscribe({
      next: () => {
        this.pending.set(false);
        void this.router.navigateByUrl(this.auth.returnUrl());
      },
      error: (err: unknown) => {
        this.pending.set(false);
        this.serverError.set(extractApiErrorMessage(err, 'Login failed'));
      },
    });
  }
}
