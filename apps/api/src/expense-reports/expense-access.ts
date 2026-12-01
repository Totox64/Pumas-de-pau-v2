import type { Context } from 'hono';
import { EXPENSE_ERROR_CODES as CODES, hasRole } from '@pumas/shared-contracts';
import type { ExpenseReportDetailDto } from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import type { AppEnv } from '../bindings';
import {
  inScope,
  loadCoachedTeamIds,
  type TeamScope,
} from '../evenements/scope';
import { error } from '../http/responses';
import { ExpenseReportRepository } from './expense-reports';

/** The `bureau-admin` role: every report, state changes, export, storage. */
export function isBureau(session: SessionData): boolean {
  return hasRole(session.roles, 'bureau-admin');
}

/**
 * Teams whose reports the caller may reach (DT-068): every team for the
 * bureau, otherwise the teams coached right now (empty without the `coach`
 * role). Resolved on every request, never cached in the session.
 */
export async function expenseScope(
  db: D1Database,
  session: SessionData,
): Promise<TeamScope> {
  return isBureau(session) ? 'all' : loadCoachedTeamIds(db, session);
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
  if (!report || !inScope(scope, report.teamId)) return reportNotFound(c);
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
