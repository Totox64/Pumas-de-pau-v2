import type { Context } from 'hono';
import { EXPENSE_ERROR_CODES as CODES, hasRole } from '@pumas/shared-contracts';
import type {
  ExpenseReportDetailDto,
  ExpenseReportDto,
} from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import type { AppEnv } from '../bindings';
import { loadCoachedTeamIds } from '../evenements/scope';
import { error } from '../http/responses';
import {
  ExpenseReportRepository,
  type ExpenseReportScope,
} from './expense-reports';

/** The `bureau-admin` role: every report, state changes, export, storage. */
export function isBureau(session: SessionData): boolean {
  return hasRole(session.roles, 'bureau-admin');
}

/**
 * What the caller may reach (DT-068): everything for the bureau, otherwise the
 * reports of the teams coached right now (none without the `coach` role) and
 * the Club reports the caller filed, even with no team left. Resolved on every
 * request, never cached in the session.
 */
export async function expenseScope(
  db: D1Database,
  session: SessionData,
): Promise<ExpenseReportScope> {
  return isBureau(session) ? 'all' : coachExpenseScope(db, session);
}

/** The coach scope of the caller, even for a bureau account that also coaches. */
export async function coachExpenseScope(
  db: D1Database,
  session: SessionData,
): Promise<ExpenseReportScope> {
  return {
    teamIds: await loadCoachedTeamIds(db, session),
    userId: session.userId,
  };
}

/**
 * Keep in step with the SQL scope of `ExpenseReportRepository.list`.
 * Whether a report lies in `scope`: its team is coached, or the caller filed
 * it as Club.
 */
export function reportInScope(
  scope: ExpenseReportScope,
  r: Pick<ExpenseReportDto, 'teamId' | 'createdById'>,
): boolean {
  if (scope === 'all') return true;
  return r.teamId === null
    ? r.createdById === scope.userId
    : scope.teamIds.has(r.teamId);
}

/** Whether `teamId` is a team the caller may file for. */
export function teamInScope(
  scope: ExpenseReportScope,
  teamId: string,
): boolean {
  return scope === 'all' || scope.teamIds.has(teamId);
}

/** `404 EXPENSE_REPORT_NOT_FOUND`, the same answer for unknown and out of scope. */
export function reportNotFound(c: Context<AppEnv>): Response {
  return error(
    c,
    404,
    CODES.EXPENSE_REPORT_NOT_FOUND,
    'Note de frais introuvable.',
  );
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
  if (!report || !reportInScope(scope, report)) return reportNotFound(c);
  return report;
}

/** `409 EXPENSE_REPORT_PAID`: a paid report is read-only. */
export function paidResponse(c: Context<AppEnv>): Response {
  return error(
    c,
    409,
    CODES.EXPENSE_REPORT_PAID,
    'Note payée : repassez-la à non payé pour la modifier.',
  );
}

/** `502 STORAGE_UNAVAILABLE`: the ticket bucket failed (the caller logs). */
export function storageUnavailableResponse(c: Context<AppEnv>): Response {
  return error(
    c,
    502,
    CODES.STORAGE_UNAVAILABLE,
    'Stockage des tickets indisponible, réessayez plus tard.',
  );
}
