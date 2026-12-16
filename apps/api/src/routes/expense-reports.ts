import { Hono, type Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  EXPENSE_ERROR_CODES as CODES,
  clubToday,
  hasRole,
  isExpenseScope,
  isExpenseState,
  parseExpenseReportInput,
} from '@pumas/shared-contracts';
import type {
  ExpenseFormOptionsResponse,
  ExpenseReportDetailDto,
  ExpenseReportResponse,
  ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import type { ExpenseReportScope } from '../expense-reports/expense-reports';
import {
  coachExpenseScope,
  expenseScope,
  teamInScope,
  isBureau,
  loadReport,
  paidResponse,
  reportNotFound,
} from '../expense-reports/expense-access';
import {
  listPayees,
  matchAllowed,
  listRecentMatches,
  resolvePayeeName,
} from '../expense-reports/form-options';
import {
  notifyBureauOfNewReport,
  notifyDepositorOfPayment,
} from '../expense-reports/expense-notifications';
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
import {
  deleteTicketObjects,
  ticketKey,
  ticketStorageLimit,
} from '../expense-reports/ticket-storage';
import { noStore } from '../http/no-store';
import { runInBackground } from '../http/background-task';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import { requireAnyRole } from '../middleware/auth';
import { UserRepository } from '../auth/users';
import { TeamRepository } from '../referentiel/teams';

/**
 * Expense reports (DF-023, DT-068), `/api/expense-reports*`, every response
 * `no-store`. The scope is resolved on every request (bureau: all teams;
 * coach: the teams coached right now and the Club reports they filed); a
 * report outside it answers `404 EXPENSE_REPORT_NOT_FOUND`, like an unknown
 * one.
 *
 * | Action                                | Coach                       | Bureau         |
 * |---------------------------------------|-----------------------------|----------------|
 * | File a report                         | its teams, Club             | any team, Club |
 * | See reports                           | its teams, its Club reports | all            |
 * | Move a report to Club                 | only its filer              | yes            |
 * | Edit an unpaid report, manage tickets | yes                         | yes            |
 * | Delete an unpaid report               | yes                         | yes            |
 * | Edit a paid report                    | no                          | no             |
 * | Change the state                      | no                          | yes            |
 * | Delete a paid report                  | no                          | yes            |
 * | Export                                | no                          | yes            |
 * | See the storage                       | no                          | yes            |
 *
 * - `GET /expense-reports?scope=coach|bureau` (default `coach`): the reports
 *   of the requested scope, the teams of that scope, whether the ticket
 *   storage is full and, for `bureau` only, the storage usage.
 * - `GET /expense-reports/form-options?teamId=`: the matches of the last 92
 *   days and the people who may be reimbursed for that team. Without `teamId`
 *   (Club report): no match, the people of every team the caller coaches.
 * - `GET /expense-reports/:id`: one report with its lines and tickets.
 * - `POST /expense-reports`, `PUT /expense-reports/:id`: file or edit a
 *   report (`teamId: null` = Club). The person reimbursed must come from
 *   `form-options` (or be the one already stored for the same attachment), the
 *   match must be a match of the team.
 * - `DELETE /expense-reports/:id`: delete a report (`204`).
 * - `PUT /expense-reports/:id/state` (bureau, body `{ state }`): mark paid
 *   (today, author and name copied; the depositor is notified once, on the
 *   unpaid to paid transition) or back to unpaid (date and author cleared).
 * - `PUT /expense-reports/:id/exported` (bureau): records today as export day.
 */
export const expenseReportsRoute = new Hono<AppEnv>()
  .use('/expense-reports/*', noStore)
  .use('/expense-reports/*', requireAnyRole('coach', 'bureau-admin'))
  .get('/expense-reports', async (c) => {
    const requested = c.req.query('scope') ?? 'coach';
    if (!isExpenseScope(requested)) {
      return error(
        c,
        400,
        CODES.VALIDATION_ERROR,
        'Périmètre de notes de frais invalide.',
      );
    }
    const session = c.get('session');
    const bureau = requested === 'bureau';
    if (!hasRole(session.roles, bureau ? 'bureau-admin' : 'coach')) {
      return error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle requis absent.');
    }
    const scope: ExpenseReportScope = bureau
      ? 'all'
      : await coachExpenseScope(c.env.DB, session);
    const repo = new ExpenseReportRepository(c.env.DB);
    const [reports, teams, used] = await Promise.all([
      repo.list(scope),
      new TeamRepository(c.env.DB).list(),
      repo.ticketBytesUsed(),
    ]);
    const limit = ticketStorageLimit(c.env);
    const body: ExpenseReportsResponse = {
      reports,
      teams: teams
        .filter((t) => teamInScope(scope, t.id))
        .map((t) => ({ id: t.id, name: t.name })),
      ticketStorageFull: used >= limit,
      storage: bureau ? { usedBytes: used, limitBytes: limit } : null,
    };
    return c.json(body);
  })
  .get('/expense-reports/form-options', async (c) => {
    const teamId = c.req.query('teamId') || null;
    const session = c.get('session');
    const denied = await checkAttachment(c, teamId, null);
    if (denied) return denied;
    const body: ExpenseFormOptionsResponse = {
      matches:
        teamId === null
          ? []
          : await listRecentMatches(c.env.DB, teamId, clubToday()),
      payees: await listPayees(
        c.env.DB,
        { userId: session.userId, bureau: isBureau(session) },
        teamId,
      ),
    };
    return c.json(body);
  })
  .get('/expense-reports/:id', async (c) => {
    const report = await loadReport(c, c.req.param('id'));
    if (report instanceof Response) return report;
    const body: ExpenseReportResponse = { report };
    return c.json(body);
  })
  .post('/expense-reports', async (c) => {
    const input = parseExpenseReportInput(await readJson(c));
    if (!input) return invalid(c);
    const denied = await checkAttachment(c, input.teamId, null);
    if (denied) return denied;
    const session = c.get('session');
    const payeeName = await payeeNameFor(c, input, null);
    if (payeeName === null) return invalid(c);
    if (
      input.teamId !== null &&
      !(await matchAllowed(c.env.DB, input.eventId, input.teamId, null))
    ) {
      return invalid(c);
    }
    const createdByName = await accountName(c, session.userId);
    const report = await new ExpenseReportRepository(c.env.DB).create(input, {
      payeeName,
      createdBy: session.userId,
      createdByName,
    });
    runInBackground(c, notifyBureauOfNewReport(c.env, report, session.userId));
    const body: ExpenseReportResponse = { report };
    return c.json(body, 201);
  })
  .put('/expense-reports/:id', async (c) => {
    const existing = await loadReport(c, c.req.param('id'));
    if (existing instanceof Response) return existing;
    if (existing.state === 'paid') return paidResponse(c);
    const input = parseExpenseReportInput(await readJson(c));
    if (!input) return invalid(c);
    const denied = await checkAttachment(c, input.teamId, existing);
    if (denied) return denied;
    // Stored payee and match are kept only within the same attachment.
    const stored = input.teamId === existing.teamId ? existing : null;
    const payeeName = await payeeNameFor(c, input, stored);
    if (payeeName === null) return invalid(c);
    if (
      input.teamId !== null &&
      !(await matchAllowed(
        c.env.DB,
        input.eventId,
        input.teamId,
        stored?.match?.id,
      ))
    ) {
      return invalid(c);
    }
    const report = await new ExpenseReportRepository(c.env.DB).update(
      existing.id,
      input,
      payeeName,
    );
    if (!report) return paidResponse(c);
    const body: ExpenseReportResponse = { report };
    return c.json(body);
  })
  .delete('/expense-reports/:id', async (c) => {
    const existing = await loadReport(c, c.req.param('id'));
    if (existing instanceof Response) return existing;
    if (existing.state === 'paid' && !isBureau(c.get('session'))) {
      return paidResponse(c);
    }
    const bureau = isBureau(c.get('session'));
    const deleted = await new ExpenseReportRepository(c.env.DB).delete(
      existing.id,
      { unpaidOnly: !bureau },
    );
    // Only the bureau deletes a paid report: a miss means it already vanished.
    if (!deleted) return bureau ? reportNotFound(c) : paidResponse(c);
    await deleteTicketObjects(c.env.MEDIA, deleted.map(ticketKey));
    return c.body(null, 204);
  })
  .put('/expense-reports/:id/state', async (c) => {
    const denied = requireBureau(c);
    if (denied) return denied;
    const existing = await loadReport(c, c.req.param('id'));
    if (existing instanceof Response) return existing;
    const state = ((await readJson(c)) as { state?: unknown } | null)?.state;
    if (!isExpenseState(state)) return invalid(c);
    const repo = new ExpenseReportRepository(c.env.DB);
    const session = c.get('session');
    if (state === 'unpaid') {
      await repo.setPaid(existing.id, null);
    } else {
      const changed = await repo.setPaid(existing.id, {
        on: clubToday(),
        by: session.userId,
        byName: await accountName(c, session.userId),
      });
      // Only the call that made the transition notifies.
      if (changed) {
        const depositorId = await repo.createdBy(existing.id);
        const paid = await loadReport(c, existing.id);
        if (!(paid instanceof Response)) {
          runInBackground(
            c,
            notifyDepositorOfPayment(c.env, paid, depositorId, session.userId),
          );
        }
      }
    }
    return reportResponse(c, existing.id);
  })
  .put('/expense-reports/:id/exported', async (c) => {
    const denied = requireBureau(c);
    if (denied) return denied;
    const existing = await loadReport(c, c.req.param('id'));
    if (existing instanceof Response) return existing;
    await new ExpenseReportRepository(c.env.DB).markExported(
      existing.id,
      clubToday(),
    );
    return reportResponse(c, existing.id);
  });

/** `null` for the bureau, else `403 FORBIDDEN`; checked before any read. */
function requireBureau(c: Context<AppEnv>): Response | null {
  return isBureau(c.get('session'))
    ? null
    : error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle requis absent.');
}

/** The stored report as the route response. */
async function reportResponse(
  c: Context<AppEnv>,
  id: string,
): Promise<Response> {
  const report = await loadReport(c, id);
  if (report instanceof Response) return report;
  const body: ExpenseReportResponse = { report };
  return c.json(body);
}

function invalid(c: Context<AppEnv>): Response {
  return error(c, 400, CODES.VALIDATION_ERROR, 'Note de frais invalide.');
}

/**
 * `null` when the caller may attach a report to `teamId` (`null` = Club); else
 * `403 TEAM_FORBIDDEN` (team outside the coach's scope, or a coach moving to
 * Club a report he did not file) or `400` (unknown team, bureau). Filing a new
 * report (no `existing`) under Club is open to every caller the route
 * admits (coach or bureau).
 */
async function checkAttachment(
  c: Context<AppEnv>,
  teamId: string | null,
  existing: ExpenseReportDetailDto | null,
): Promise<Response | null> {
  const session = c.get('session');
  if (teamId === null) {
    if (
      isBureau(session) ||
      !existing ||
      existing.createdById === session.userId
    ) {
      return null;
    }
    return error(
      c,
      403,
      CODES.TEAM_FORBIDDEN,
      'Seul le déposant peut rattacher cette note au Club.',
    );
  }
  const scope = await expenseScope(c.env.DB, session);
  if (scope !== 'all') {
    return teamInScope(scope, teamId)
      ? null
      : error(c, 403, CODES.TEAM_FORBIDDEN, 'Équipe hors de votre périmètre.');
  }
  return (await new TeamRepository(c.env.DB).findById(teamId))
    ? null
    : invalid(c);
}

/**
 * Name copied onto the report: the stored one when the person is unchanged,
 * the account's name when it is among the proposed people, the typed name for
 * someone outside the club; `null` when the person is not allowed.
 */
async function payeeNameFor(
  c: Context<AppEnv>,
  input: {
    teamId: string | null;
    payeeUserId: string | null;
    payeeName: string | null;
  },
  existing: ExpenseReportDetailDto | null,
): Promise<string | null> {
  if (input.payeeUserId === null) return input.payeeName;
  if (existing && existing.payeeUserId === input.payeeUserId) {
    return existing.payeeName;
  }
  const session = c.get('session');
  return resolvePayeeName(
    c.env.DB,
    { userId: session.userId, bureau: isBureau(session) },
    input.teamId,
    input.payeeUserId,
  );
}

/** First and last name of the account, `''` when it no longer exists. */
async function accountName(
  c: Context<AppEnv>,
  userId: string,
): Promise<string> {
  const user = await new UserRepository(c.env.DB).findById(userId);
  return user ? `${user.firstName} ${user.lastName}` : '';
}
