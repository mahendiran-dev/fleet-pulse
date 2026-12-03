import { Router } from 'express';
import { requireAuth, sendApiError, verifyAccessToken } from '../middleware/auth.middleware.js';

export const extrasRouter = Router();

extrasRouter.post('/telemetry', requireAuth, (_req, res) => {
  res.status(202).send();
});

extrasRouter.get('/assistant/stream', (req, res) => {
  const header = req.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  const queryToken = typeof req.query.access_token === 'string' ? req.query.access_token : undefined;

  const auth = verifyAccessToken(bearer ?? queryToken);
  if (!auth.valid) {
    sendApiError(res, 401, auth.code ?? 'token_invalid', 'Invalid or expired access token');
    return;
  }

  const question = typeof req.query.q === 'string' ? req.query.q : '';
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.flushHeaders();

  const words = `Ops summary for "${question || 'fleet'}": check services with elevated p95 latency and inspect replay gaps if any transport recently switched.`.split(' ');
  let idx = 0;

  const timer = setInterval(() => {
    if (idx < words.length) {
      const chunk = (idx === 0 ? '' : ' ') + words[idx++];
      res.write(`event: token\ndata: ${JSON.stringify({ text: chunk })}\n\n`);
      return;
    }
    clearInterval(timer);
    res.write('event: done\ndata: {}\n\n');
    res.end();
  }, 40);

  req.on('close', () => clearInterval(timer));
});

