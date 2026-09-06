import { Route } from '@angular/router';
import { circleGuard } from './core/auth/circle.guard';

/**
 * Routing de l'app shell (SOCLE-T02 + US-001 + US002-FRONT). Routes d'auth
 * (`/login`, `/register`) publiques, routes de démonstration US-001 protégées
 * par `circleGuard` (`/espace-coach`, `/bureau-admin`, `/access-denied`), et
 * routes métier du **référentiel** (US-002, écrans bureau-admin) sous
 * `/referentiel/*` :
 * - `/referentiel` : hub de navigation (catégories/équipes/joueurs).
 * - `/referentiel/categories`, `/referentiel/equipes`, `/referentiel/joueurs` :
 *   CRUD, protégés `circleGuard('bureau-admin')`.
 * - `/referentiel/equipes/:id/effectif` : vue effectif d'une équipe (CA2),
 *   également protégée `bureau-admin` (rang suffisant pour l'endpoint back,
 *   qui exige `coach-staff`).
 *
 * Les autres routes métier (vitrine US-003) remplaceront le reste des pages
 * de démonstration au fil des stories suivantes.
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
  {
    path: 'referentiel',
    canActivate: [circleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/referentiel-home/referentiel-home').then(
        (m) => m.ReferentielHome,
      ),
  },
  {
    path: 'referentiel/categories',
    canActivate: [circleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/categories/categories').then(
        (m) => m.Categories,
      ),
  },
  {
    path: 'referentiel/equipes',
    canActivate: [circleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/teams/teams').then((m) => m.Teams),
  },
  {
    // Vue effectif d'une équipe (CA2). Protégée `bureau-admin` (l'endpoint
    // back exige `coach-staff`, satisfait par le rang supérieur de
    // `bureau-admin` — seul cercle qui atteint cette route côté front).
    path: 'referentiel/equipes/:id/effectif',
    canActivate: [circleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/effectif/effectif').then((m) => m.Effectif),
  },
  {
    path: 'referentiel/joueurs',
    canActivate: [circleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/players/players').then((m) => m.Players),
  },
];
