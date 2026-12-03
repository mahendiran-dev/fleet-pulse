import type { NextFunction, Request, Response } from 'express';
import { store } from '../state/mock-store.js';
import type { ApiErrorBody, AuthUser } from '../types.js';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export function sendApiError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details: { field: string; message: string }[] = []
): void {
  const body: ApiErrorBody = { error: { code, message, details } };
  res.status(status).json(body);
}

export function verifyAccessToken(token: string | undefined): {
  valid: boolean;
  code?: 'token_invalid' | 'token_expired';
  user?: AuthUser;
} {
  if (!token) return { valid: false, code: 'token_invalid' };
  const session = store.accessTokens.get(token);
  if (!session) return { valid: false, code: 'token_invalid' };
  if (Date.now() >= session.expiresAt) return { valid: false, code: 'token_expired' };
  return { valid: true, user: session.user };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  const queryToken = typeof req.query.access_token === 'string' ? req.query.access_token : undefined;
  const result = verifyAccessToken(bearer ?? queryToken);

  if (!result.valid) {
    const code = result.code ?? 'token_invalid';
    const message = code === 'token_expired' ? 'Access token expired' : 'Invalid access token';
    sendApiError(res, 401, code, message);
    return;
  }

  req.authUser = result.user;
  next();
}

export function requireOperator(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (req.authUser?.role !== 'operator') {
    sendApiError(res, 403, 'forbidden', 'Operator role required');
    return;
  }
  next();
}

