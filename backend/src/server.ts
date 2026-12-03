import http from 'node:http';
import { URL } from 'node:url';
import cors from 'cors';
import express from 'express';
import { WebSocketServer } from 'ws';
import { streamEngine } from './engine/stream-engine.js';
import { verifyAccessToken } from './middleware/auth.middleware.js';
import { createChaosMiddleware } from './middleware/chaos.middleware.js';
import { authRouter } from './routes/auth.routes.js';
import { chaosRouter } from './routes/chaos.routes.js';
import { extrasRouter } from './routes/extras.routes.js';
import { metricsRouter } from './routes/metrics.routes.js';
import { rulesRouter } from './routes/rules.routes.js';
import { streamRouter } from './routes/stream.routes.js';
import { resolveConnectionChaos } from './state/chaos-state.js';

function createApp(applyHttpChaos: boolean) {
  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json());
  app.use(createChaosMiddleware(applyHttpChaos));

  app.use('/auth', authRouter);
  app.use('/rules', rulesRouter);
  app.use('/', metricsRouter);
  app.use('/', streamRouter);
  app.use('/', chaosRouter);
  app.use('/', extrasRouter);

  return app;
}

function attachWebSocket(server: http.Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const parsed = new URL(req.url ?? '/', 'http://localhost');
    if (parsed.pathname !== '/stream') {
      socket.destroy();
      return;
    }

    const query: Record<string, string> = {};
    parsed.searchParams.forEach((value, key) => {
      query[key] = value;
    });

    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const auth = verifyAccessToken(bearer ?? query.access_token);
    if (!auth.valid) {
      wss.handleUpgrade(req, socket, head, (ws) => ws.close(4401, 'Unauthorized'));
      return;
    }

    const chaos = resolveConnectionChaos(query);
    if (chaos.ws === 'down') {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const client = { kind: 'ws' as const, socket: ws, chaos };
      streamEngine.addClient(client);
      ws.on('close', () => streamEngine.removeClient(client));
    });
  });
}

const primaryPort = Number(process.env.PORT ?? 4000);
const secondaryPort = Number(process.env.SECONDARY_PORT ?? 4001);

const primaryServer = http.createServer(createApp(true));
attachWebSocket(primaryServer);

const secondaryServer = http.createServer(createApp(false));
attachWebSocket(secondaryServer);

streamEngine.start();

primaryServer.listen(primaryPort, () => {
  console.log(`Fleet Pulse mock backend (primary) listening on :${primaryPort}`);
});

secondaryServer.listen(secondaryPort, () => {
  console.log(`Fleet Pulse mock backend (failover) listening on :${secondaryPort}`);
});

