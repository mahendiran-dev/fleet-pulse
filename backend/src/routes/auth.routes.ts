import { Router } from 'express';
import { sendApiError } from '../middleware/auth.middleware.js';
import { getChaosConfig } from '../state/chaos-state.js';
import { store, TEST_USERS } from '../state/mock-store.js';

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const { email, password } = (req.body ?? {}) as { email?: string; password?: string };
  if (!email || !password) {
    sendApiError(res, 400, 'bad_request', 'Email and password are required');
    return;
  }

  const record = TEST_USERS[email];
  if (!record || record.password !== password) {
    sendApiError(res, 401, 'invalid_credentials', 'Invalid email or password');
    return;
  }

  const ttl = getChaosConfig().tokenTtl;
  res.status(200).json(store.issueTokens(record.user, ttl));
});

authRouter.post('/refresh', (req, res) => {
  const { refreshToken } = (req.body ?? {}) as { refreshToken?: string };
  if (!refreshToken || store.usedRefreshTokens.has(refreshToken)) {
    sendApiError(res, 401, 'refresh_invalid', 'Refresh token is invalid or already used');
    return;
  }

  const user = store.refreshTokens.get(refreshToken);
  if (!user) {
    sendApiError(res, 401, 'refresh_invalid', 'Unknown refresh token');
    return;
  }

  store.refreshTokens.delete(refreshToken);
  store.usedRefreshTokens.add(refreshToken);

  const ttl = getChaosConfig().tokenTtl;
  res.status(200).json(store.issueTokens(user, ttl));
});

