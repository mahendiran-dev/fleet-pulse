import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAuth, requireOperator, sendApiError } from '../middleware/auth.middleware.js';
import { store } from '../state/mock-store.js';
import type { AlertRule, ApiErrorDetail, RuleCondition } from '../types.js';

export const rulesRouter = Router();

const VALID_METRICS = new Set(['p95', 'errRate', 'rps']);
const VALID_OPERATORS = new Set(['>', '>=', '<', '<=']);

function validateRuleBody(body: unknown): ApiErrorDetail[] {
  const errors: ApiErrorDetail[] = [];
  if (!body || typeof body !== 'object') {
    return [{ field: 'body', message: 'Request body must be a JSON object' }];
  }

  const payload = body as Record<string, unknown>;
  if (typeof payload.name !== 'string' || !payload.name.trim()) {
    errors.push({ field: 'name', message: 'Rule name is required' });
  }

  if (!Array.isArray(payload.conditions) || payload.conditions.length === 0) {
    errors.push({ field: 'conditions', message: 'At least one condition is required' });
  } else {
    payload.conditions.forEach((cond, idx) => {
      const c = cond as Partial<RuleCondition>;
      if (!c.metric || !VALID_METRICS.has(c.metric)) {
        errors.push({ field: `conditions[${idx}].metric`, message: 'Invalid metric' });
      }
      if (!c.operator || !VALID_OPERATORS.has(c.operator)) {
        errors.push({ field: `conditions[${idx}].operator`, message: 'Invalid operator' });
      }
      if (typeof c.threshold !== 'number' || !Number.isFinite(c.threshold)) {
        errors.push({ field: `conditions[${idx}].threshold`, message: 'Threshold must be a number' });
      }
      if (typeof c.durationSec !== 'number' || c.durationSec <= 0) {
        errors.push({ field: `conditions[${idx}].durationSec`, message: 'Duration must be > 0' });
      }
    });
  }

  return errors;
}

function isNameTaken(name: string, excludeId?: string): boolean {
  const normalized = name.trim().toLowerCase();
  for (const rule of store.rules.values()) {
    if (excludeId && rule.id === excludeId) continue;
    if (rule.name.trim().toLowerCase() === normalized) return true;
  }
  return false;
}

rulesRouter.get('/check-name', requireAuth, (req, res) => {
  const name = typeof req.query.name === 'string' ? req.query.name : '';
  const excludeId = typeof req.query.excludeId === 'string' ? req.query.excludeId : undefined;
  res.status(200).json({ available: Boolean(name.trim()) && !isNameTaken(name, excludeId) });
});

rulesRouter.get('/', requireAuth, (_req, res) => {
  res.status(200).json(Array.from(store.rules.values()));
});

rulesRouter.get('/:id', requireAuth, (req, res) => {
  const rule = store.rules.get(String(req.params.id));
  if (!rule) {
    sendApiError(res, 404, 'not_found', 'Rule not found');
    return;
  }
  res.status(200).json(rule);
});

rulesRouter.post('/', requireAuth, requireOperator, (req, res) => {
  const idemKey = req.header('Idempotency-Key');
  if (idemKey) {
    const cached = store.idempotencyCache.get(idemKey);
    if (cached) {
      res.status(201).json(cached);
      return;
    }
  }

  const details = validateRuleBody(req.body);
  if (details.length > 0) {
    sendApiError(res, 422, 'validation', 'Invalid rule payload', details);
    return;
  }

  const body = req.body as Omit<AlertRule, 'id' | 'createdAt' | 'updatedAt'>;
  if (isNameTaken(body.name)) {
    sendApiError(res, 409, 'name_taken', 'Rule name is already taken');
    return;
  }

  const now = Date.now();
  const created: AlertRule = {
    ...body,
    id: `r-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: now,
    updatedAt: now,
  };

  store.rules.set(created.id, created);
  if (idemKey) store.idempotencyCache.set(idemKey, created);
  res.status(201).json(created);
});

rulesRouter.put('/:id', requireAuth, requireOperator, (req, res) => {
  const id = String(req.params.id);
  const existing = store.rules.get(id);
  if (!existing) {
    sendApiError(res, 404, 'not_found', 'Rule not found');
    return;
  }

  const details = validateRuleBody(req.body);
  if (details.length > 0) {
    sendApiError(res, 422, 'validation', 'Invalid rule payload', details);
    return;
  }

  const body = req.body as Omit<AlertRule, 'id' | 'createdAt' | 'updatedAt'>;
  if (isNameTaken(body.name, existing.id)) {
    sendApiError(res, 409, 'name_taken', 'Rule name is already taken');
    return;
  }

  const updated: AlertRule = {
    ...body,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
  };

  store.rules.set(existing.id, updated);
  res.status(200).json(updated);
});

rulesRouter.delete('/:id', requireAuth, requireOperator, (req, res) => {
  const id = String(req.params.id);
  if (!store.rules.has(id)) {
    sendApiError(res, 404, 'not_found', 'Rule not found');
    return;
  }
  store.rules.delete(id);
  res.status(204).send();
});

