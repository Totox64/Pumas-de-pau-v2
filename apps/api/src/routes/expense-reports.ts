import { Hono, type Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  EXPENSE_ERROR_CODES as CODES,
  hasRole,
  isExpenseScope,
} from '@pumas/shared-contracts';
import type {
  ExpenseReportDetailDto,
  ExpenseReportResponse,
  ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { expenseScope } from '../expense-reports/expense-access';
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
import { ticketStorageLimit } from '../expense-reports/ticket-storage';
import { loadCoachedTeamIds, inScope } from '../evenements/scope';
import { noStore } from '../http/no-store';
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
 * - `GET /expense-reports/:id`: one report with its lines and tickets.
 */
export const expenseReportsRoute = new Hono<AppEnv>()
  .use('/expense-reports', noStore)
  .use('/expense-reports/*', noStore)
  .use('/expense-reports', requireAnyRole('coach', 'bureau-admin'))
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
  .get('/expense-reports/:id', async (c) => {
    const report = await loadReport(c, c.req.param('id'));
    if (report instanceof Response) return report;
    const body: ExpenseReportResponse = { report };
    return c.json(body);
  });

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
