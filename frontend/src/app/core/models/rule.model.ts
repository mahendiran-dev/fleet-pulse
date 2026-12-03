export type RuleMetric = 'p95' | 'errRate' | 'rps';
export type RuleOperator = '>' | '>=' | '<' | '<=';

export interface RuleCondition {
  metric: RuleMetric;
  operator: RuleOperator;
  threshold: number;
  durationSec: number;
  warningThreshold?: number;
}

export interface AlertRule {
  id: string;
  name: string;
  conditions: RuleCondition[];
  createdAt: number;
  updatedAt: number;
}

export type RuleDraft = Omit<AlertRule, 'id' | 'createdAt' | 'updatedAt'>;

export interface CheckNameResponse {
  available: boolean;
}

export interface Incident {
  id: string;
  ruleId: string;
  ruleName: string;
  serviceId: string;
  serviceName: string;
  summary: string;
  firedAt: number;
}
