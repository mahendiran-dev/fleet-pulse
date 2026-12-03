import { HttpErrorResponse } from '@angular/common/http';
import type { ApiErrorBody } from '../models/api-error.model';

export function extractApiErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as Partial<ApiErrorBody> | null;
    if (body?.error?.message) {
      return body.error.message;
    }
    if (err.status === 0) {
      return 'Network error: server unreachable';
    }
    return `HTTP ${err.status}: ${err.statusText || fallback}`;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
