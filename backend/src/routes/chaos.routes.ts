import { Router } from 'express';
import { streamEngine } from '../engine/stream-engine.js';
import { getChaosConfig, mergeChaosConfig, resetChaosConfig } from '../state/chaos-state.js';

export const chaosRouter = Router();

chaosRouter.get('/chaos', (_req, res) => {
  res.status(200).json(getChaosConfig());
});

chaosRouter.post('/chaos', (req, res) => {
  const updated = mergeChaosConfig((req.body ?? {}) as Record<string, unknown>);
  streamEngine.enforceTransportAvailability();
  res.status(200).json(updated);
});

chaosRouter.delete('/chaos', (_req, res) => {
  const reset = resetChaosConfig();
  res.status(200).json(reset);
});

chaosRouter.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

