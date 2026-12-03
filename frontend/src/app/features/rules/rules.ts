import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { extractApiErrorMessage } from '../../core/http/api-error.utils';
import type {
  AlertRule,
  RuleCondition,
  RuleMetric,
  RuleOperator,
} from '../../core/models/rule.model';
import { NotificationService } from '../../shared/services/notification.service';
import {
  metricThresholdRangeValidator,
  uniqueRuleNameValidator,
  warningBeforeCriticalValidator,
} from './rule.validators';
import { RulesService } from './rules.service';
import type { HasUnsavedChanges } from './unsaved-changes.guard';

const DRAFT_STORAGE_KEY = 'fleet_pulse_rule_draft';

interface StoredRuleDraft {
  editingId?: string;
  name: string;
  conditions: Array<{
    metric: RuleMetric;
    operator: RuleOperator;
    threshold: number;
    warningThreshold: number | null;
    durationSec: number;
  }>;
}

@Component({
  selector: 'app-rules',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
  ],
  templateUrl: './rules.html',
  styleUrl: './rules.scss',
})
export class RulesComponent implements OnInit, HasUnsavedChanges {
  private readonly fb = inject(FormBuilder);
  private readonly rulesService = inject(RulesService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly rules = this.rulesService.rules;
  readonly editingId = signal<string | undefined>(undefined);
  readonly saveError = signal<string | null>(null);
  readonly restoredDraft = signal(false);

  readonly form = this.fb.nonNullable.group({
    name: [
      '',
      [Validators.required, Validators.minLength(2), Validators.pattern(/\S/)],
      [uniqueRuleNameValidator(this.rulesService, () => this.editingId())],
    ],
    conditions: this.fb.array([this.createConditionGroup()]),
  });

  get conditions(): FormArray<ReturnType<RulesComponent['createConditionGroup']>> {
    return this.form.controls.conditions;
  }

  ngOnInit(): void {
    this.rulesService.loadRules().subscribe({
      error: (err: unknown) => {
        const msg = extractApiErrorMessage(err, 'Failed to load rules');
        this.saveError.set(msg);
        this.notifications.error(msg);
      },
    });

    this.restoreDraftIfAvailable();
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.form.dirty) {
        this.persistDraft();
      }
    });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty;
  }

  thresholdLabel(metric: RuleMetric): string {
    if (metric === 'errRate') return 'Critical threshold (0–100%)';
    if (metric === 'p95') return 'Critical latency (ms)';
    return 'Critical throughput (rps)';
  }

  addCondition(initial?: Partial<RuleCondition>): void {
    this.conditions.push(this.createConditionGroup(initial));
    this.form.markAsDirty();
  }

  removeCondition(index: number): void {
    if (this.conditions.length <= 1) return;
    this.conditions.removeAt(index);
    this.form.markAsDirty();
  }

  editRule(rule: AlertRule): void {
    this.editingId.set(rule.id);
    this.conditions.clear();
    for (const c of rule.conditions) {
      this.conditions.push(this.createConditionGroup(c));
    }
    this.form.controls.name.setValue(rule.name);
    this.form.markAsPristine();
    this.saveError.set(null);
  }

  saveRule(): void {
    if (this.form.invalid || this.form.pending) return;
    this.saveError.set(null);

    const raw = this.form.getRawValue();
    const draft = {
      name: raw.name.trim(),
      conditions: raw.conditions.map((c) => ({
        metric: c.metric,
        operator: c.operator,
        threshold: c.threshold,
        durationSec: c.durationSec,
        ...(c.warningThreshold !== null ? { warningThreshold: c.warningThreshold } : {}),
      })),
    };

    const id = this.editingId();
    const op$ = id
      ? this.rulesService.updateRuleOptimistic(id, draft)
      : this.rulesService.createRuleOptimistic(draft);

    op$.subscribe({
      next: () => {
        this.resetForm();
        if (id) {
          this.notifications.updated(`Rule "${draft.name}" updated`);
        } else {
          this.notifications.added(`Rule "${draft.name}" added`);
        }
      },
      error: (err: unknown) => {
        const msg = extractApiErrorMessage(err, 'Failed to save rule');
        this.saveError.set(msg);
        this.notifications.error(msg);
      },
    });
  }

  deleteRule(id: string): void {
    this.saveError.set(null);
    const targetName = this.rules().find((rule) => rule.id === id)?.name;
    this.rulesService.deleteRule(id).subscribe({
      next: () => {
        if (this.editingId() === id) {
          this.resetForm();
        }
        this.notifications.deleted(
          targetName ? `Rule "${targetName}" deleted` : 'Alert rule deleted',
        );
      },
      error: (err: unknown) => {
        const msg = extractApiErrorMessage(err, 'Failed to delete rule');
        this.saveError.set(msg);
        this.notifications.error(msg);
      },
    });
  }

  resetForm(): void {
    this.editingId.set(undefined);
    this.conditions.clear();
    this.conditions.push(this.createConditionGroup());
    this.form.reset({ name: '' });
    this.form.markAsPristine();
    this.clearDraft();
  }

  discardRestoredDraft(): void {
    this.resetForm();
  }

  private persistDraft(): void {
    try {
      const raw = this.form.getRawValue();
      const payload: StoredRuleDraft = {
        editingId: this.editingId(),
        name: raw.name,
        conditions: raw.conditions,
      };
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private mode errors.
    }
  }

  private restoreDraftIfAvailable(): void {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoredRuleDraft>;
      if (
        !parsed ||
        typeof parsed.name !== 'string' ||
        !Array.isArray(parsed.conditions) ||
        parsed.conditions.length === 0
      ) {
        return;
      }
      this.editingId.set(parsed.editingId);
      this.conditions.clear();
      for (const c of parsed.conditions) {
        this.conditions.push(
          this.createConditionGroup({
            metric: c.metric,
            operator: c.operator,
            threshold: c.threshold,
            durationSec: c.durationSec,
            ...(c.warningThreshold !== null && c.warningThreshold !== undefined
              ? { warningThreshold: c.warningThreshold }
              : {}),
          }),
        );
      }
      this.form.controls.name.setValue(parsed.name);
      this.form.markAsDirty();
      this.restoredDraft.set(true);
    } catch {
      this.clearDraft();
    }
  }

  private clearDraft(): void {
    this.restoredDraft.set(false);
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }

  private createConditionGroup(initial?: Partial<RuleCondition>) {
    return this.fb.group(
      {
        metric: this.fb.nonNullable.control<RuleMetric>(
          initial?.metric ?? 'p95',
          Validators.required,
        ),
        operator: this.fb.nonNullable.control<RuleOperator>(
          initial?.operator ?? '>',
          Validators.required,
        ),
        threshold: this.fb.nonNullable.control<number>(
          initial?.threshold ?? 500,
          Validators.required,
        ),
        warningThreshold: this.fb.control<number | null>(initial?.warningThreshold ?? null),
        durationSec: this.fb.nonNullable.control<number>(initial?.durationSec ?? 30, [
          Validators.required,
          Validators.min(1),
        ]),
      },
      { validators: [warningBeforeCriticalValidator, metricThresholdRangeValidator] },
    );
  }
}
