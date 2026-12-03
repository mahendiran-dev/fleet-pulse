import type { NextFunction, Request, Response } from 'express';
import { getChaosConfig } from '../state/chaos-state.js';
import { sendApiError } from './auth.middleware.js';

export function createChaosMiddleware(applyHttpChaos: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!applyHttpChaos) {
      next();
      return;
    }

    const path = req.path;
    if (path.startsWith('/auth/') || path.startsWith('/chaos') || path === '/health') {
      next();
      return;
    }

    const chaos = getChaosConfig();

    if (chaos.httpSlowMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, chaos.httpSlowMs));
    }

    if (chaos.http429) {
      res.setHeader('Retry-After', '2');
      sendApiError(res, 429, 'rate_limited', 'Too many requests');
      return;
    }

    if (chaos.http500Pct > 0 && Math.random() * 100 < chaos.http500Pct) {
      sendApiError(res, 500, 'server_error', 'Injected chaos 500 error');
      return;
    }

    next();
  };
}

