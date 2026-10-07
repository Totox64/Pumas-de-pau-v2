import { Route } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { roleGuard } from './core/auth/role.guard';

/**
 * Routing de l'app shell (SOCLE-T02 + rôles indépendants + US002-FRONT).
 * Routes d'auth (`/login`, `/register`) et page `/installation` (guide PWA,
 * DT-037) publiques, `/notifications` (réglage Web Push par appareil, spec
 * 2026-09-25) réservée aux connectés via `authGuard` (aucun rôle requis),
 * routes protégées par
 * `roleGuard(role)` (pas de hiérarchie, DF-001 révisée) : `/espace-coach`
 * exige `coach`, `/bureau-admin` exige `bureau-admin`, `/comptes` exige
 * `bureau-admin` **ou** `officiel-admin`, `/evenements` exige `coach`,
 * `bureau-admin`, `officiel` **ou** `officiel-admin` (`roleGuard` avec une
 * liste, alignée sur `requireAnyRole` côté API), et les routes métier du
 * **référentiel** (US-002, écrans bureau-admin) sous `/referentiel/*` :
 * - `/referentiel` : hub de navigation (catégories/équipes/joueurs).
 * - `/referentiel/categories`, `/referentiel/equipes`, `/referentiel/joueurs` :
 *   CRUD, protégés `roleGuard('bureau-admin')`.
 * - `/referentiel/equipes/:id/effectif` : vue effectif d'une équipe (CA2),
 *   protégée `roleGuard('coach')` (alignée sur l'exigence de l'endpoint back).
 *
 * Les autres routes métier (vitrine US-003) remplaceront le reste des pages
 * de démonstration au fil des stories suivantes.
 *
 * Chaque route porte un `title` : affiché dans la barre compacte du shell et
 * dans l'onglet du navigateur via `PageTitleStrategy` (core/navigation).
 */
export const appRoutes: Route[] = [
  {
    path: '',
    title: 'Accueil',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'login',
    title: 'Connexion',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: 'register',
    title: 'Inscription',
    loadComponent: () =>
      import('./pages/register/register').then((m) => m.Register),
  },
  {
    path: 'access-denied',
    title: 'Accès refusé',
    loadComponent: () =>
      import('./pages/access-denied/access-denied').then((m) => m.AccessDenied),
  },
  {
    // Publique (DT-037) : un parent doit pouvoir installer l'app avant
    // d'avoir un compte. Aucune donnée personnelle sur cette page.
    path: 'installation',
    title: "Installer l'application",
    loadComponent: () =>
      import('./pages/installation/installation').then((m) => m.Installation),
  },
  {
    // Réservée aux connectés (authGuard) : réglage par appareil du compte,
    // accessible via le menu de compte du shell (spec 2026-09-25).
    path: 'notifications',
    title: 'Notifications',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/notifications/notifications').then(
        (m) => m.Notifications,
      ),
  },
  {
    path: 'espace-coach',
    title: 'Espace coach',
    canActivate: [roleGuard('coach')],
    loadComponent: () =>
      import('./pages/coach-space/coach-space').then((m) => m.CoachSpace),
  },
  {
    // Ouverte à `coach`, `bureau-admin`, `officiel` OU `officiel-admin`
    // (rôles indépendants, un seul suffit), alignée sur `requireAnyRole`
    // côté API.
    path: 'evenements',
    title: 'Événements',
    canActivate: [
      roleGuard(['coach', 'bureau-admin', 'officiel', 'officiel-admin']),
    ],
    loadComponent: () =>
      import('./pages/evenements/evenements').then((m) => m.Evenements),
  },
  {
    path: 'bureau-admin',
    title: 'Bureau admin',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/bureau-admin-hub/bureau-admin-hub').then(
        (m) => m.BureauAdminHub,
      ),
  },
  {
    // Ouverte à `bureau-admin` (tout) OU `officiel-admin` (diplômes des
    // officiels), alignée sur `requireAnyRole` côté API.
    path: 'comptes',
    title: 'Comptes',
    canActivate: [roleGuard(['bureau-admin', 'officiel-admin'])],
    loadComponent: () =>
      import('./pages/accounts/accounts').then((m) => m.Accounts),
  },
  {
    path: 'referentiel',
    title: 'Référentiel',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/referentiel-home/referentiel-home').then(
        (m) => m.ReferentielHome,
      ),
  },
  {
    path: 'referentiel/categories',
    title: 'Catégories',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/categories/categories').then(
        (m) => m.Categories,
      ),
  },
  {
    path: 'referentiel/equipes',
    title: 'Équipes',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/teams/teams').then((m) => m.Teams),
  },
  {
    // Vue effectif d'une équipe (CA2). Protégée `coach` (aligné sur
    // l'exigence de l'endpoint back — un `bureau-admin` sans rôle `coach`
    // n'y accède pas, rôles indépendants sans hiérarchie).
    path: 'referentiel/equipes/:id/effectif',
    title: 'Effectif',
    canActivate: [roleGuard('coach')],
    loadComponent: () =>
      import('./pages/referentiel/effectif/effectif').then((m) => m.Effectif),
  },
  {
    path: 'referentiel/joueurs',
    title: 'Joueurs',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/referentiel/players/players').then((m) => m.Players),
  },
];
