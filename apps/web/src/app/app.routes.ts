import { Route } from '@angular/router';
import { circleGuard } from './core/auth/circle.guard';

/**
 * Routing de l'app shell (SOCLE-T02 + US-001). Routes d'auth (`/login`,
 * `/register`) publiques, plus des routes de démonstration protégées par
 * `circleGuard` qui prouvent les critères d'acceptation US-001 :
 * - `/espace-coach` : accessible à partir du cercle `coach-staff`.
 * - `/bureau-admin` : accessible uniquement au cercle `bureau-admin`.
 * - `/access-denied` : cible de redirection quand un utilisateur connecté n'a
 *   pas le cercle requis.
 *
 * Les routes métier réelles (référentiel US-002, vitrine US-003) remplaceront
 * les pages de démonstration au fil des stories suivantes.
 */
export const appRoutes: Route[] = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./pages/register/register').then((m) => m.Register),
  },
  {
    path: 'access-denied',
    loadComponent: () =>
      import('./pages/access-denied/access-denied').then(
        (m) => m.AccessDenied,
      ),
  },
  {
    path: 'espace-coach',
    canActivate: [circleGuard('coach-staff')],
    loadComponent: () =>
      import('./pages/coach-space/coach-space').then((m) => m.CoachSpace),
  },
  {
    path: 'bureau-admin',
    canActivate: [circleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/bureau-admin-space/bureau-admin-space').then(
        (m) => m.BureauAdminSpace,
      ),
  },
];
