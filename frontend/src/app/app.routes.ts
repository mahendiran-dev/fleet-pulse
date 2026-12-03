import type { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { operatorGuard } from './core/auth/role.guard';
import type { HasUnsavedChanges } from './features/rules/unsaved-changes.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((m) => m.LoginComponent),
  },
  {
    path: '',
    loadComponent: () => import('./shared/components/shell/shell').then((m) => m.ShellComponent),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'fleet' },
      {
        path: 'fleet',
        loadComponent: () => import('./features/fleet/fleet').then((m) => m.FleetComponent),
      },
      {
        path: 'services/:id',
        loadComponent: () =>
          import('./features/service-detail/service-detail').then((m) => m.ServiceDetailComponent),
      },
      {
        path: 'rules',
        canActivate: [operatorGuard],
        canDeactivate: [
          (
            component: HasUnsavedChanges,
            currentRoute: Parameters<typeof authGuard>[0],
            currentState: Parameters<typeof authGuard>[1],
            nextState: Parameters<typeof authGuard>[1],
          ) =>
            import('./features/rules/unsaved-changes.guard').then((m) =>
              m.unsavedChangesGuard(component, currentRoute, currentState, nextState),
            ),
        ],
        loadComponent: () => import('./features/rules/rules').then((m) => m.RulesComponent),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/settings/settings').then((m) => m.SettingsComponent),
      },
    ],
  },
  {
    path: '**',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFoundComponent),
  },
];
