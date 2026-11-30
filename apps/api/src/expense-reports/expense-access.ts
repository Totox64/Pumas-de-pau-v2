import { hasRole } from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import { loadCoachedTeamIds, type TeamScope } from '../evenements/scope';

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
