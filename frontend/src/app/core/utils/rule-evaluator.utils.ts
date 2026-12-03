import type { MetricEvent } from '../models/metric.model';
import type { RuleCondition, RuleOperator } from '../models/rule.model';

export function compareThreshold(
  value: number,
  operator: RuleOperator,
  threshold: number,
): boolean {
  switch (operator) {
    case '>':
      return value > threshold;
    case '>=':
      return value >= threshold;
    case '<':
      return value < threshold;
    case '<=':
      return value <= threshold;
  }
}

export function conditionMatchesEvent(condition: RuleCondition, event: MetricEvent): boolean {
  const metricValue = event[condition.metric];
  return compareThreshold(metricValue, condition.operator, condition.threshold);
}
