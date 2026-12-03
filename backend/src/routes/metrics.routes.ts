import { Router } from 'express';
import { requireAuth, sendApiError } from '../middleware/auth.middleware.js';
import { store } from '../state/mock-store.js';

export const metricsRouter = Router();

metricsRouter.get('/services', requireAuth, (_req, res) => {
  res.status(200).json(store.services);
});

metricsRouter.get('/metrics/snapshot', requireAuth, (_req, res) => {
  res.status(200).json({
    offset: store.currentOffset,
    ts: Date.now(),
    metrics: Array.from(store.latestMetrics.values()),
  });
});

metricsRouter.get('/metrics/history', requireAuth, (req, res) => {
  const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : '';
  const minutes = Number(req.query.minutes ?? 15);

  if (!serviceId || !store.latestMetrics.has(serviceId)) {
    sendApiError(res, 404, 'not_found', 'Unknown serviceId');
    return;
  }

  res.status(200).json({
    serviceId,
    points: store.buildHistory(serviceId, Number.isFinite(minutes) ? minutes : 15),
  });
});

metricsRouter.get('/metrics/replay', requireAuth, (req, res) => {
  const since = Number(req.query.since);
  if (!Number.isFinite(since) || since < 0) {
    sendApiError(res, 400, 'bad_request', 'Invalid since offset');
    return;
  }

  const replay = store.getReplaySince(since);
  if (replay.tooOld) {
    sendApiError(res, 410, 'replay_too_old', 'Requested offset is outside the replay window');
    return;
  }

  res.status(200).json({ events: replay.events, offset: replay.offset });
});

