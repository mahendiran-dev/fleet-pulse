import type {
  AbstractControl,
  AsyncValidatorFn,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { catchError, map, of, switchMap, timer } from 'rxjs';
import type { RuleMetric } from '../../core/models/rule.model';
import type { RulesService } from './rules.service';

export const warningBeforeCriticalValidator: ValidatorFn = (
  group: AbstractControl,
): ValidationErrors | null => {
  const metric = group.get('metric')?.value as RuleMetric | undefined;
  const warning = group.get('warningThreshold')?.value as number | null | undefined;
  const threshold = group.get('threshold')?.value as number | null | undefined;

  if (warning === null || warning === undefined || threshold === null || threshold === undefined) {
    return null;
  }

  if (metric === 'rps') {
    return warning > threshold ? null : { warningOrder: 'For RPS, warning must exceed critical' };
  }
  return warning < threshold
    ? null
    : { warningOrder: 'Warning threshold must be lower than critical' };
};

export const metricThresholdRangeValidator: ValidatorFn = (
  group: AbstractControl,
): ValidationErrors | null => {
  const metric = group.get('metric')?.value as RuleMetric | undefined;
  const threshold = group.get('threshold')?.value as number | null | undefined;
  if (threshold === null || threshold === undefined) return null;

  if (metric === 'errRate' && (threshold < 0 || threshold > 100)) {
    return { thresholdRange: 'Error rate must be between 0 and 100%' };
  }
  if ((metric === 'p95' || metric === 'rps') && threshold <= 0) {
    return { thresholdRange: 'Threshold must be greater than 0' };
  }
  return null;
};

export function uniqueRuleNameValidator(
  rulesService: RulesService,
  getExcludeId: () => string | undefined,
): AsyncValidatorFn {
  return (control: AbstractControl) => {
    const raw = String(control.value ?? '').trim();
    if (!raw) return of(null);

    return timer(300).pipe(
      switchMap(() => rulesService.checkNameAvailable(raw, getExcludeId())),
      map((res) => (res.available ? null : { nameTaken: true })),
      catchError(() => of(null)),
    );
  };
}
