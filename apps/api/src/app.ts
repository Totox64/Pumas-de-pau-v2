import { Hono } from 'hono';
import type { AppEnv } from './bindings';
import { healthRoute } from './routes/health';
import { authRoute } from './routes/auth';
import { passwordResetRoute } from './routes/password-reset';
import { usersRoute } from './routes/users';
import { userParentsRoute } from './routes/user-parents';
import { referenceDataRoute } from './routes/reference-data';
import { eventsRoute } from './routes/events';
import { attendanceRoute } from './routes/attendance';
import { attendanceRatesRoute } from './routes/attendance-rates';
import { pushRoute } from './routes/push';
import { notificationAnswersRoute } from './routes/notification-answers';
import { officialsRoute } from './routes/officials';
import { profileRoute } from './routes/profile';
import { childrenRoute } from './routes/children';
import { socialRoute } from './routes/social';
import { publicEventsRoute } from './routes/public-events';
import { publicRegistrationRoute } from './routes/public-registration';
import { shopRoute } from './routes/shop';
import { publicPartnershipRoute } from './routes/public-partnership';
import { registrationDocumentsRoute } from './routes/registration-documents';
import { partnershipDocumentsRoute } from './routes/partnership-documents';
import { partnersRoute } from './routes/partners';
import { publicPartnersRoute } from './routes/public-partners';
import { expenseReportTicketsRoute } from './routes/expense-report-tickets';
import { expenseReportsRoute } from './routes/expense-reports';
import { followedChampionshipsRoute } from './routes/followed-championships';
import { statsRoute } from './routes/stats';
import { kanbanRoute } from './routes/kanban';
import { kanbanFilesRoute } from './routes/kanban-files';

/**
 * Factory for the `api` Worker's Hono application (single Worker, DT-011).
 *
 * Central assembly point of the back end: mounts the routers from `routes/`
 * and the cross-cutting middlewares from `middleware/` (authorization through
 * independent roles, US001-BACK, DT-006: the front end is never trusted).
 * Exposed as a factory so tests can instantiate it cleanly.
 *
 * `basePath('/api')` (DT-024, US018-T02): every route is served under
 * `/api/*` (`/api/health`, `/api/auth/*`, `/api/auth/password-reset*`, `/api/users/*` (accounts and their parent links `/api/users/:id/parents/:parentId`), `/api/events/*` (their attendance: `/api/events/:id/presences*`, `/api/events/teams/:id/joueurs`, `/api/events/autre/joueurs`),
 * `/api/push/*`, `/api/notifications/reponse/:token` (answer from a push
 * notification button, public: the signed token authenticates),
 * `/api/officiels/*`, `/api/profil/*` (the parent's children:
 * `/api/profil/enfants/*`), `/api/shop` (any role), `/api/social/*`,
 * `/api/public/events`, `/api/public/registration`,
 * `/api/public/registration/documents`,
 * `/api/public/partnership/documents`, `/api/public/partners`,
 * `/api/public/partners/logos/:fileName`, and the `bureau-admin` management
 * of the documents `/api/registration/documents`,
 * `/api/partnership/documents` and of the partners `/api/partners`, and the
 * expense reports `/api/expense-reports*` (`coach` or `bureau-admin`), and
 * the championships followed by the teams `/api/championnats-suivis` and
 * `/api/teams/:id/championnats*` (`bureau-admin`), and the members' stats
 * pages `/api/stats/*` (any account, scoped by `stats-access`), and the
 * board's Kanban `/api/kanban*` (`bureau-admin`)), a
 * **same-origin** topology: the Worker answers `<host>/api/*` (DT-024)
 * behind the same public origin as the front end (Cloudflare Pages). No
 * CORS, `SameSite=Lax` session cookie kept (DT-021).
 */
export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api');

  app.route('/', healthRoute);
  app.route('/', authRoute);
  app.route('/', passwordResetRoute);
  app.route('/', usersRoute);
  app.route('/', userParentsRoute);
  app.route('/', referenceDataRoute);
  app.route('/', eventsRoute);
  app.route('/', attendanceRoute);
  app.route('/', attendanceRatesRoute);
  app.route('/', pushRoute);
  app.route('/', notificationAnswersRoute);
  app.route('/', officialsRoute);
  app.route('/', profileRoute);
  app.route('/', childrenRoute);
  app.route('/', socialRoute);
  app.route('/', publicEventsRoute);
  app.route('/', publicRegistrationRoute);
  app.route('/', shopRoute);
  app.route('/', publicPartnershipRoute);
  app.route('/', registrationDocumentsRoute);
  app.route('/', partnershipDocumentsRoute);
  app.route('/', partnersRoute);
  app.route('/', publicPartnersRoute);
  app.route('/', expenseReportsRoute);
  app.route('/', expenseReportTicketsRoute);
  app.route('/', followedChampionshipsRoute);
  app.route('/', statsRoute);
  app.route('/', kanbanRoute);
  app.route('/', kanbanFilesRoute);

  return app;
}
