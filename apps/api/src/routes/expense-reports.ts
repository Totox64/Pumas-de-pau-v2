import { Hono, type Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  EXPENSE_ERROR_CODES as CODES,
  clubToday,
  hasRole,
  isExpenseScope,
  parseExpenseReportInput,
} from '@pumas/shared-contracts';
import type {
  ExpenseFormOptionsResponse,
  ExpenseReportDetailDto,
  ExpenseReportResponse,
  ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { expenseScope, isBureau } from '../expense-reports/expense-access';
import {
  listPayees,
  listRecentMatches,
  resolvePayeeName,
} from '../expense-reports/form-options';
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
import { ticketStorageLimit } from '../expense-reports/ticket-storage';
import { loadCoachedTeamIds, inScope } from '../evenements/scope';
import { noStore } from '../http/no-store';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import { requireAnyRole } from '../middleware/auth';
import { TeamRepository } from '../referentiel/teams';

/**
 * Expense reports (DF-023, DT-068), `/api/expense-reports*`, every response
 * `no-store`. The scope is resolved on every request (bureau: all teams;
 * coach: the teams coached right now); a report outside it answers
 * `404 EXPENSE_REPORT_NOT_FOUND`, like an unknown one.
 *
 * | Action                                  | Coach of the team | Bureau        |
 * |-----------------------------------------|-------------------|---------------|
 * | File a report                           | its teams         | any team      |
 * | See reports                             | its teams         | all           |
 * | Edit an unpaid report, manage tickets   | yes               | yes           |
 * | Delete an unpaid report                 | yes               | yes           |
 * | Edit a paid report                      | no                | no            |
 * | Change the state                        | no                | yes           |
 * | Delete a paid report                    | no                | yes           |
 * | Export                                  | no                | yes           |
 * | See the storage                         | no                | yes           |
 *
 * - `GET /expense-reports?scope=coach|bureau` (default `coach`): the reports
 *   of the requested scope, the teams of that scope, whether the ticket
 *   storage is full and, for `bureau` only, the storage usage.
 * - `GET /expense-reports/form-options?teamId=`: the matches of the last 92
 *   days and the people who may be reimbursed for that team.
 * - `GET /expense-reports/:id`: one report with its lines and tickets.
 * - `POST /expense-reports`, `PUT /expense-reports/:id`: file or edit a
 *   report. The person reimbursed must come from `form-options` (or be the one
 *   already stored), the match must be a match of the team.
 * - `DELETE /expense-reports/:id`: delete a report (`204`).
 */
export const expenseReportsRoute = new Hono<AppEnv>()
  .use('/expense-reports', noStore)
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
    const scope = bureau ? 'all' : await loadCoachedTeamIds(c.env.DB, session);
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
        .filter((t) => inScope(scope, t.id))
        .map((t) => ({ id: t.id, name: t.name })),
      ticketStorageFull: used >= limit,
      storage: bureau ? { usedBytes: used, limitBytes: limit } : null,
    };
    return c.json(body);
  })
  .get('/expense-reports/form-options', async (c) => {
    const teamId = c.req.query('teamId');
    if (!teamId) {
      return error(c, 400, CODES.VALIDATION_ERROR, 'Équipe manquante.');
    }
    const session = c.get('session');
    const denied = await checkTeam(c, teamId);
    if (denied) return denied;
    const body: ExpenseFormOptionsResponse = {
      matches: await listRecentMatches(c.env.DB, teamId, clubToday()),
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
    const denied = await checkTeam(c, input.teamId);
    if (denied) return denied;
    const session = c.get('session');
    const payeeName = await payeeNameFor(c, input, null);
    if (payeeName === null) return invalid(c);
    if (!(await matchAllowed(c, input.eventId, input.teamId, null))) {
      return invalid(c);
    }
    const createdByName = await accountName(c.env.DB, session.userId);
    const report = await new ExpenseReportRepository(c.env.DB).create(input, {
      payeeName,
      createdBy: session.userId,
      createdByName,
    });
    const body: ExpenseReportResponse = { report };
    return c.json(body, 201);
  })
  .put('/expense-reports/:id', async (c) => {
    const existing = await loadReport(c, c.req.param('id'));
    if (existing instanceof Response) return existing;
    if (existing.state === 'paid') return paidResponse(c);
    const input = parseExpenseReportInput(await readJson(c));
    if (!input) return invalid(c);
    const denied = await checkTeam(c, input.teamId);
    if (denied) return denied;
    const payeeName = await payeeNameFor(c, input, existing);
    if (payeeName === null) return invalid(c);
    if (
      !(await matchAllowed(c, input.eventId, input.teamId, existing.match?.id))
    ) {
      return invalid(c);
    }
    const report = await new ExpenseReportRepository(c.env.DB).update(
      existing.id,
      input,
      payeeName,
    );
    const body: ExpenseReportResponse = { report };
    return c.json(body);
  })
  .delete('/expense-reports/:id', async (c) => {
    const existing = await loadReport(c, c.req.param('id'));
    if (existing instanceof Response) return existing;
    if (existing.state === 'paid' && !isBureau(c.get('session'))) {
      return paidResponse(c);
    }
    await new ExpenseReportRepository(c.env.DB).delete(existing.id);
    return c.body(null, 204);
  });

function invalid(c: Context<AppEnv>): Response {
  return error(c, 400, CODES.VALIDATION_ERROR, 'Note de frais invalide.');
}

function paidResponse(c: Context<AppEnv>): Response {
  return error(
    c,
    409,
    CODES.EXPENSE_REPORT_PAID,
    'Note payée : repassez-la à non payé pour la modifier.',
  );
}

/**
 * `null` when the caller may file for `teamId`; else `403 TEAM_FORBIDDEN`
 * (team outside the coach's scope) or `400` (unknown team, bureau).
 */
async function checkTeam(
  c: Context<AppEnv>,
  teamId: string,
): Promise<Response | null> {
  const scope = await expenseScope(c.env.DB, c.get('session'));
  if (scope !== 'all') {
    return inScope(scope, teamId)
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
    teamId: string;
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

/** No match, the match already linked, or a match of the team. */
async function matchAllowed(
  c: Context<AppEnv>,
  eventId: string | null,
  teamId: string,
  linkedEventId: string | undefined | null,
): Promise<boolean> {
  if (eventId === null || eventId === linkedEventId) return true;
  const row = await c.env.DB.prepare(
    `SELECT 1 AS ok FROM events WHERE id = ? AND team_id = ? AND type = 'match'`,
  )
    .bind(eventId, teamId)
    .first();
  return row !== null;
}

async function accountName(db: D1Database, userId: string): Promise<string> {
  const row = await db
    .prepare('SELECT first_name, last_name FROM users WHERE id = ?')
    .bind(userId)
    .first<{ first_name: string; last_name: string }>();
  return row ? `${row.first_name} ${row.last_name}` : '';
}

/**
 * The report when it exists and lies in the caller's scope, else the
 * `404 EXPENSE_REPORT_NOT_FOUND` response (same answer for both cases).
 */
export async function loadReport(
  c: Context<AppEnv>,
  id: string,
): Promise<ExpenseReportDetailDto | Response> {
  const report = await new ExpenseReportRepository(c.env.DB).findById(id);
  const scope = await expenseScope(c.env.DB, c.get('session'));
  if (!report || !inScope(scope, report.teamId)) {
    return error(
      c,
      404,
      CODES.EXPENSE_REPORT_NOT_FOUND,
      'Note de frais introuvable.',
    );
  }
  return report;
}
