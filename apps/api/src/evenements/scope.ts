import { hasRole, heldLevels } from '@pumas/shared-contracts';
import type { HeldLevels } from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import { UserRepository } from '../auth/users';
import type { EffectiveDiplomasLoader } from '../officials/effective-diplomas';
import type { TeamScope } from './events';

export type { TeamScope } from './events';

/**
 * Scope of **editable** teams: `bureau-admin` → all; `coach` → their
 * `user_teams`, read on every request; any other account → none (a player or
 * an official attached to a team edits nothing there).
 */
export async function resolveTeamScope(
  db: D1Database,
  session: SessionData,
): Promise<TeamScope> {
  if (hasRole(session.roles, 'bureau-admin')) return 'all';
  if (!hasRole(session.roles, 'coach')) return new Set();
  const { results } = await db
    .prepare('SELECT team_id FROM user_teams WHERE user_id = ?')
    .bind(session.userId)
    .all<{ team_id: string }>();
  return new Set(results.map((r) => r.team_id));
}

export function inScope(scope: TeamScope, teamId: string): boolean {
  return scope === 'all' || scope.has(teamId);
}

/** The caller's three scopes (union, DT-035), resolved on every request. */
export interface CallerAccess {
  readonly userId: string;
  readonly teamScope: TeamScope;
  /** `officiel-admin` role: every match, assignment. */
  readonly officialsAdmin: boolean;
  /** `officiel` role: levels per post of the effective diplomas; `null` without the role. */
  readonly official: HeldLevels | null;
}

export async function resolveAccess(
  db: D1Database,
  session: SessionData,
  loadEffective: EffectiveDiplomasLoader,
): Promise<CallerAccess> {
  const teamScope = await resolveTeamScope(db, session);
  const official = hasRole(session.roles, 'officiel')
    ? heldLevels(
        (await loadEffective()).codes(
          await new UserRepository(db).diplomasOf(session.userId),
        ),
      )
    : null;
  return {
    userId: session.userId,
    teamScope,
    officialsAdmin: hasRole(session.roles, 'officiel-admin'),
    official,
  };
}
