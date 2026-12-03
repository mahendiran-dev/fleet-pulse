import { FormControl, FormGroup } from '@angular/forms';
import { firstValueFrom, of, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RuleMetric } from '../../core/models/rule.model';
import {
  metricThresholdRangeValidator,
  uniqueRuleNameValidator,
  warningBeforeCriticalValidator,
} from './rule.validators';
import type { RulesService } from './rules.service';

function makeConditionGroup(
  metric: RuleMetric,
  threshold: number,
  warningThreshold: number | null,
) {
  return new FormGroup(
    {
      metric: new FormControl<RuleMetric>(metric, { nonNullable: true }),
      threshold: new FormControl<number>(threshold, { nonNullable: true }),
      warningThreshold: new FormControl<number | null>(warningThreshold),
    },
    { validators: [warningBeforeCriticalValidator, metricThresholdRangeValidator] },
  );
}

describe('Rule validators', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('validates warningThreshold < critical threshold for latency and error rate', () => {
    expect(makeConditionGroup('p95', 500, 300).errors).toBeNull();
    expect(makeConditionGroup('p95', 500, 500).errors).toEqual({
      warningOrder: 'Warning threshold must be lower than critical',
    });
    expect(makeConditionGroup('errRate', 5, 8).errors).toEqual({
      warningOrder: 'Warning threshold must be lower than critical',
    });
  });

  it('validates warningThreshold > critical threshold for RPS', () => {
    expect(makeConditionGroup('rps', 200, 350).errors).toBeNull();
    expect(makeConditionGroup('rps', 200, 150).errors).toEqual({
      warningOrder: 'For RPS, warning must exceed critical',
    });
  });

  it('validates metric-specific threshold ranges', () => {
    expect(makeConditionGroup('errRate', 120, null).errors).toEqual({
      thresholdRange: 'Error rate must be between 0 and 100%',
    });
    expect(makeConditionGroup('errRate', -1, null).errors).toEqual({
      thresholdRange: 'Error rate must be between 0 and 100%',
    });
    expect(makeConditionGroup('p95', 0, null).errors).toEqual({
      thresholdRange: 'Threshold must be greater than 0',
    });
    expect(makeConditionGroup('errRate', 5, null).errors).toBeNull();
  });

  it('checks unique rule name asynchronously with debounce and excludeId', async () => {
    const checkNameAvailable = vi.fn((name: string) =>
      of({ available: name.toLowerCase() !== 'existing rule' }),
    );
    const stubService = { checkNameAvailable } as unknown as RulesService;

    const validator = uniqueRuleNameValidator(stubService, () => 'r-7');

    const takenControl = new FormControl('Existing Rule', { nonNullable: true });
    const takenPromise = firstValueFrom(validator(takenControl) as Observable<unknown>);
    await vi.advanceTimersByTimeAsync(300);
    expect(await takenPromise).toEqual({ nameTaken: true });
    expect(checkNameAvailable).toHaveBeenCalledWith('Existing Rule', 'r-7');

    const okControl = new FormControl('Fresh Rule', { nonNullable: true });
    const okPromise = firstValueFrom(validator(okControl) as Observable<unknown>);
    await vi.advanceTimersByTimeAsync(300);
    expect(await okPromise).toBeNull();
  });
});
