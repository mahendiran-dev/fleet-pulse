import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { AlertRule } from '../../core/models/rule.model';
import { NotificationService } from '../../shared/services/notification.service';
import { RulesComponent } from './rules';
import { RulesService } from './rules.service';

describe('RulesComponent CRUD notifications', () => {
  const sampleRule: AlertRule = {
    id: 'rule-1',
    name: 'High p95',
    conditions: [
      {
        metric: 'p95',
        operator: '>',
        threshold: 500,
        durationSec: 30,
      },
    ],
    createdAt: 1000,
    updatedAt: 1000,
  };

  function setup() {
    const rulesSignal = signal<AlertRule[]>([sampleRule]);
    const added = vi.fn();
    const updated = vi.fn();
    const deleted = vi.fn();
    const error = vi.fn();

    const rulesServiceMock = {
      rules: rulesSignal,
      loadRules: vi.fn(() => of([sampleRule])),
      checkNameAvailable: vi.fn(() => of({ available: true })),
      createRuleOptimistic: vi.fn((draft) =>
        of({ ...draft, id: 'rule-2', createdAt: 2000, updatedAt: 2000 }),
      ),
      updateRuleOptimistic: vi.fn((id, draft) =>
        of({ ...draft, id, createdAt: 1000, updatedAt: 2000 }),
      ),
      deleteRule: vi.fn(() => of(undefined)),
    };

    TestBed.configureTestingModule({
      imports: [RulesComponent],
      providers: [
        { provide: RulesService, useValue: rulesServiceMock },
        { provide: NotificationService, useValue: { added, updated, deleted, error } },
      ],
    }).overrideComponent(RulesComponent, {
      set: { template: '' },
    });

    localStorage.removeItem('fleet_pulse_rule_draft');
    const fixture = TestBed.createComponent(RulesComponent);
    fixture.detectChanges();

    return {
      component: fixture.componentInstance,
      rulesServiceMock,
      added,
      updated,
      deleted,
      error,
    };
  }

  it('shows green snackbar when adding a rule', () => {
    vi.useFakeTimers();
    try {
      const { component, added } = setup();
      component.form.controls.name.setValue('Error spike');
      vi.advanceTimersByTime(350);

      component.saveRule();

      expect(added).toHaveBeenCalledWith('Rule "Error spike" added');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows info snackbar after editing and saving a rule', () => {
    vi.useFakeTimers();
    try {
      const { component, updated } = setup();
      component.editRule(sampleRule);
      component.form.controls.name.setValue('High p95 updated');
      vi.advanceTimersByTime(350);

      component.saveRule();

      expect(updated).toHaveBeenCalledWith('Rule "High p95 updated" updated');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows red snackbar when deleting a rule', () => {
    const { component, deleted } = setup();

    component.deleteRule('rule-1');

    expect(deleted).toHaveBeenCalledWith('Rule "High p95" deleted');
  });

  it('shows red error snackbar when saving a rule fails', () => {
    vi.useFakeTimers();
    try {
      const { component, rulesServiceMock, error } = setup();
      rulesServiceMock.createRuleOptimistic.mockReturnValueOnce(
        throwError(() => new Error('Backend failure')),
      );
      component.form.controls.name.setValue('Broken rule');
      vi.advanceTimersByTime(350);

      component.saveRule();

      expect(error).toHaveBeenCalledWith('Backend failure');
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks short or blank rule names invalid with minlength and pattern errors', () => {
    const { component } = setup();

    component.form.controls.name.setValue('a');
    expect(component.form.controls.name.hasError('minlength')).toBe(true);

    component.form.controls.name.setValue('   ');
    expect(component.form.controls.name.hasError('pattern')).toBe(true);
  });
});
