import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthStore } from './auth.store';

export const operatorGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  if (auth.isOperator()) {
    return true;
  }
  auth.setAccessWarning(
    "Access denied: you don't have permission to access Alert Rules (operator role required).",
  );
  return inject(Router).createUrlTree(['/fleet']);
};
