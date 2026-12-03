import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ThemeService } from '../../core/config/theme.service';
import { IncidentStore } from '../../core/stream/incident.store';
import { StreamManagerService } from '../../core/stream/stream-manager.service';
import { NotificationService } from '../../shared/services/notification.service';
import { SettingsComponent } from './settings';

describe('SettingsComponent notifications', () => {
  function setup(renderTemplate = false) {
    const updated = vi.fn();
    const builder = TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        { provide: StreamManagerService, useValue: { setStaleThresholdSeconds: vi.fn() } },
        {
          provide: IncidentStore,
          useValue: { soundAlerts: false, setSoundAlerts: vi.fn() },
        },
        {
          provide: ThemeService,
          useValue: { mode: signal('system' as const), setMode: vi.fn() },
        },
        { provide: NotificationService, useValue: { updated } },
      ],
    });

    if (!renderTemplate) {
      builder.overrideComponent(SettingsComponent, {
        set: { template: '' },
      });
    }

    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, updated };
  }

  it('shows info snackbar when valid preferences are saved', () => {
    const { component, updated } = setup();

    component.save(true);

    expect(updated).toHaveBeenCalledWith('Preferences saved');
  });

  it('does not show snackbar when form is invalid', () => {
    const { component, updated } = setup();

    component.save(false);

    expect(updated).not.toHaveBeenCalled();
  });

  it('displays user-friendly mat-error messages for invalid Settings inputs', async () => {
    const { fixture } = setup(true);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const staleInput = el.querySelector('input[name="staleBannerSeconds"]') as HTMLInputElement;
    staleInput.value = '1152';
    staleInput.dispatchEvent(new Event('input'));
    staleInput.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.textContent).toContain('Threshold cannot exceed 120 seconds');

    staleInput.value = '2';
    staleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.textContent).toContain('Threshold must be at least 5 seconds');

    const handleInput = el.querySelector('input[name="displayName"]') as HTMLInputElement;
    handleInput.value = 'A';
    handleInput.dispatchEvent(new Event('input'));
    handleInput.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.textContent).toContain('On-call handle must be at least 2 characters');
  });
});
