import { Router } from 'express';
import { streamEngine } from '../engine/stream-engine.js';
import { sendApiError, verifyAccessToken } from '../middleware/auth.middleware.js';
import { resolveConnectionChaos } from '../state/chaos-state.js';

export const streamRouter = Router();

streamRouter.get('/stream/sse', (req, res) => {
  const header = req.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  const queryToken = typeof req.query.access_token === 'string' ? req.query.access_token : undefined;

  const auth = verifyAccessToken(bearer ?? queryToken);
  if (!auth.valid) {
    sendApiError(res, 401, auth.code ?? 'token_invalid', 'Invalid or expired access token');
    return;
  }

  const chaos = resolveConnectionChaos(req.query as Record<string, unknown>);
  if (chaos.sse === 'down') {
    sendApiError(res, 503, 'unavailable', 'SSE transport is currently down');
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.flushHeaders();

  const client = { kind: 'sse' as const, res, chaos };
  streamEngine.addClient(client);

  req.on('close', () => {
    streamEngine.removeClient(client);
  });
});

