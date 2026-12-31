import { Route, type RouterConfigOptions } from '@angular/router';
import { ROLES } from '@pumas/shared-contracts';
import {
  accessGuard,
  canSeeAttendanceRates,
  canSeeEvents,
  canSeeStats,
} from './core/auth/access';
import { authGuard } from './core/auth/auth.guard';
import { awaitingAccessGuard } from './core/auth/awaiting-access.guard';
import { guestGuard } from './core/auth/guest.guard';
import { landingRedirect } from './core/auth/landing-redirect';
import { roleGuard } from './core/auth/role.guard';
import { kanbanLeaveGuard } from './pages/kanban/kanban-leave.guard';
import { statsLandingGuard } from './pages/stats/stats-landing.guard';

/**
 * A navigation that a guard cancels on browser back goes forward again, instead
 * of overwriting the history entry it had reached: a second back during a
 * Kanban upload would otherwise leave the application.
 */
export const ROUTER_OPTIONS: RouterConfigOptions = {
  canceledNavigationResolution: 'computed',
};

/**
 * App shell routing (independent roles, no hierarchy — DF-001 revised).
 * - `/`: no page (DF-013), `landingRedirect` always redirects: a visitor to
 *   `/login`, an account holding any role (or parent of a player child) to
 *   `/evenements`, any other account to `/en-attente`.
 * - `/en-attente` ("waiting for access" banner): logged-in accounts without
 *   a role only (`awaitingAccessGuard`).
 * - `/login`, `/register`, `/mot-de-passe-oublie`: visitors only
 *   (`guestGuard`), a logged-in user is sent to the `retour` page when it is
 *   safe (DT-039), to `/` otherwise.
 * - `/installation` (PWA guide, DT-037): public.
 * - `/profil` (self-service profile) and `/notifications` (per-device Web Push
 *   setting): logged-in users (`authGuard`, no role required).
 * - `roleGuard(role)` routes: `/bureau-admin` and its site pages
 *   (`/bureau-admin/inscription`, `/bureau-admin/partenaires`,
 *   `/bureau-admin/notes-de-frais`) and `/bureau-admin/kanban` need
 *   `bureau-admin`, `/comptes` needs `bureau-admin`, `/evenements` needs
 *   any role or a player child (`accessGuard`), `/presences` a coach, a player
 *   or a parent of a player child, `/stats` (and its player and team pages,
 *   `/stats/joueur/:userId`, `/stats/equipe/:teamId`) the same, `/boutique` needs any role (a list,
 *   aligned with `requireAnyRole` on the API),
 *   `/mes-equipes` (teams coached by the caller) needs `coach`,
 *   `/notes-de-frais` (expense reports of the coach's teams) needs `coach`,
 *   `/officiels` needs `officiel-admin`.
 * - Reference data (US-002, bureau-admin screens) under `/referentiel/*`:
 *   the hub, then the categories / teams CRUD screens
 *   (`roleGuard('bureau-admin')`), and `/referentiel/equipes/:id/effectif`,
 *   a team roster protected by `roleGuard('coach')` (the API only serves it
 *   to the team's coaches).
 * - `**`: "not found" page, always last.
 *
 * Every route showing a page carries a `title`: shown in the compact shell
 * bar and in the browser tab through `PageTitleStrategy` (core/navigation).
 */
export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: landingRedirect },
  {
    path: 'en-attente',
    title: 'Accès en attente',
    canActivate: [awaitingAccessGuard],
    loadComponent: () =>
      import('./pages/awaiting-access/awaiting-access').then(
        (m) => m.AwaitingAccess,
      ),
  },
  {
    path: 'login',
    title: 'Connexion',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: 'register',
    title: 'Inscription',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/register/register').then((m) => m.Register),
  },
  {
    path: 'mot-de-passe-oublie',
    title: 'Mot de passe oublié',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/forgot-password/forgot-password').then(
        (m) => m.ForgotPassword,
      ),
  },
  {
    // Public, no guest guard: a logged-in user testing a link must not be
    // redirected (DF-020).
    path: 'nouveau-mot-de-passe',
    title: 'Nouveau mot de passe',
    loadComponent: () =>
      import('./pages/new-password/new-password').then((m) => m.NewPassword),
  },
  {
    path: 'access-denied',
    title: 'Accès refusé',
    loadComponent: () =>
      import('./pages/access-denied/access-denied').then((m) => m.AccessDenied),
  },
  {
    // Public (DT-037): a parent must be able to install the app before
    // having an account. No personal data on this page.
    path: 'installation',
    title: "Installer l'application",
    loadComponent: () =>
      import('./pages/installation/installation').then((m) => m.Installation),
  },
  {
    // Logged-in users only (authGuard): self-service profile, reached through
    // the shell account menu and the "waiting for access" banner.
    path: 'profil',
    title: 'Mon profil',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/profile/profile').then((m) => m.Profile),
  },
  {
    // Logged-in users only (authGuard): per-device setting of the account,
    // reached through the shell account menu.
    path: 'notifications',
    title: 'Notifications',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/notifications/notifications').then(
        (m) => m.Notifications,
      ),
  },
  {
    // Open to any role and to the parent of a player child, aligned with
    // `requireAuth` plus the scope on the API.
    path: 'evenements',
    title: 'Évènements',
    canActivate: [accessGuard(canSeeEvents)],
    loadComponent: () => import('./pages/events/events').then((m) => m.Events),
  },
  {
    // Coaches, players and parents of a player child.
    path: 'presences',
    title: 'Présences',
    canActivate: [accessGuard(canSeeAttendanceRates)],
    loadComponent: () =>
      import('./pages/attendance-rates/attendance-rates').then(
        (m) => m.AttendanceRates,
      ),
  },
  {
    // Coaches, players and parents of a player child. `/stats` lands on the
    // first destination; the page itself only shows the empty card.
    path: 'stats',
    title: 'Stats',
    canActivate: [accessGuard(canSeeStats), statsLandingGuard],
    loadComponent: () =>
      import('./pages/stats/stats-empty/stats-empty').then((m) => m.StatsEmpty),
  },
  {
    path: 'stats/joueur/:userId',
    title: 'Stats',
    canActivate: [accessGuard(canSeeStats)],
    loadComponent: () =>
      import('./pages/stats/player-stats/player-stats').then(
        (m) => m.PlayerStats,
      ),
  },
  {
    path: 'stats/equipe/:teamId',
    title: 'Stats',
    canActivate: [accessGuard(canSeeStats)],
    loadComponent: () =>
      import('./pages/stats/team-stats/team-stats').then((m) => m.TeamStats),
  },
  {
    // The club's HelloAsso shop (DF-018), open to any role like the events,
    // aligned with `requireAnyRole` on the API.
    path: 'boutique',
    title: 'Boutique',
    canActivate: [roleGuard(ROLES)],
    loadComponent: () => import('./pages/shop/shop').then((m) => m.Shop),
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
    // Registration documents of the site (DT-056), aligned with
    // `requireRole('bureau-admin')` on the API. Tab title distinct from the
    // « Inscription » of `/register`.
    path: 'bureau-admin/inscription',
    title: "Documents d'inscription",
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/site-registration/site-registration').then(
        (m) => m.SiteRegistration,
      ),
  },
  {
    // Partners of the site and partnership file (DT-058, DT-056), aligned
    // with `requireRole('bureau-admin')` on the API.
    path: 'bureau-admin/partenaires',
    title: 'Partenaires',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/site-partners/site-partners').then((m) => m.SitePartners),
  },
  {
    // All expense reports, paid / unpaid, export and storage gauge, aligned
    // with the bureau scope of `/api/expense-reports` on the API.
    path: 'bureau-admin/notes-de-frais',
    title: 'Notes de frais',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/expense-reports-admin/expense-reports-admin').then(
        (m) => m.ExpenseReportsAdmin,
      ),
  },
  {
    // Kanban of the board, aligned with `requireRole('bureau-admin')` on the
    // API.
    path: 'bureau-admin/kanban',
    title: 'Kanban',
    canActivate: [roleGuard('bureau-admin')],
    canDeactivate: [kanbanLeaveGuard],
    loadComponent: () => import('./pages/kanban/kanban').then((m) => m.Kanban),
  },
  {
    // Accounts management, aligned with `requireRole('bureau-admin')` on the
    // API.
    path: 'comptes',
    title: 'Comptes',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/accounts/accounts').then((m) => m.Accounts),
  },
  {
    // Teams coached by the caller, each linking to its roster.
    path: 'mes-equipes',
    title: 'Mes équipes',
    canActivate: [roleGuard('coach')],
    loadComponent: () =>
      import('./pages/my-teams/my-teams').then((m) => m.MyTeams),
  },
  {
    // Expense reports of the coach's teams, aligned with the coach scope of
    // `/api/expense-reports` on the API.
    path: 'notes-de-frais',
    title: 'Notes de frais',
    canActivate: [roleGuard('coach')],
    loadComponent: () =>
      import('./pages/expense-reports/expense-reports').then(
        (m) => m.ExpenseReports,
      ),
  },
  {
    // Officials overview (diplomas, activity, validity), aligned with
    // `requireRole('officiel-admin')` on the API.
    path: 'officiels',
    title: 'Officiels',
    canActivate: [roleGuard('officiel-admin')],
    loadComponent: () =>
      import('./pages/officials/officials').then((m) => m.Officials),
  },
  {
    path: 'referentiel',
    title: 'Référentiel',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/reference-data/reference-data-home/reference-data-home').then(
        (m) => m.ReferenceDataHome,
      ),
  },
  {
    path: 'referentiel/categories',
    title: 'Catégories',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/reference-data/categories/categories').then(
        (m) => m.Categories,
      ),
  },
  {
    path: 'referentiel/equipes',
    title: 'Équipes',
    canActivate: [roleGuard('bureau-admin')],
    loadComponent: () =>
      import('./pages/reference-data/teams/teams').then((m) => m.Teams),
  },
  {
    // Team roster. Protected by `coach`; the API only serves it to the
    // team's coaches (a `bureau-admin` without the `coach` role cannot reach
    // it, independent roles without hierarchy).
    path: 'referentiel/equipes/:id/effectif',
    title: 'Effectif',
    canActivate: [roleGuard('coach')],
    loadComponent: () =>
      import('./pages/reference-data/roster/roster').then((m) => m.Roster),
  },
  {
    path: '**',
    title: 'Page introuvable',
    loadComponent: () =>
      import('./pages/not-found/not-found').then((m) => m.NotFound),
  },
];
