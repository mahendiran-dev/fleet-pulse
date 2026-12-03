import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { type ThemeMode, ThemeService } from '../../../core/config/theme.service';
import { ThemeDockComponent } from './theme-dock';

describe('ThemeDockComponent', () => {
  it('starts collapsed with toggle icon, disables active theme cursor, and switches themes on click', () => {
    const mode = signal<ThemeMode>('system');
    const setMode = vi.fn((next: ThemeMode) => mode.set(next));
    TestBed.configureTestingModule({
      imports: [ThemeDockComponent],
      providers: [{ provide: ThemeService, useValue: { mode, setMode } }],
    });

    const fixture = TestBed.createComponent(ThemeDockComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Collapsed initially
    expect(el.querySelector('.theme-dock')).toBeNull();
    const toggle = el.querySelector('.theme-toggle-trigger') as HTMLButtonElement;
    expect(toggle.textContent?.trim()).toBe('system');

    // Open options
    toggle.click();
    fixture.detectChanges();

    let buttons = Array.from(el.querySelectorAll('.theme-dock button')) as HTMLButtonElement[];
    expect(buttons).toHaveLength(3);
    expect(buttons[0].disabled).toBe(true); // active System option disabled
    expect(buttons[1].disabled).toBe(false);
    expect(buttons[2].disabled).toBe(false);

    // Choose Light -> switches and collapses
    buttons[1].click();
    fixture.detectChanges();
    expect(setMode).toHaveBeenCalledWith('light');
    expect(el.querySelector('.theme-dock')).toBeNull();

    // Re-open -> Light disabled, Dark enabled -> choose Dark
    toggle.click();
    fixture.detectChanges();
    buttons = Array.from(el.querySelectorAll('.theme-dock button')) as HTMLButtonElement[];
    expect(buttons[1].disabled).toBe(true);
    expect(buttons[2].disabled).toBe(false);
    buttons[2].click();
    expect(setMode).toHaveBeenCalledWith('dark');
  });
});
