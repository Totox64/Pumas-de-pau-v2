import {
  adultBirthDateCutoff,
  hasRole,
  heldLevels,
} from '@pumas/shared-contracts';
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

/** A child of the caller (effective parent link) who holds the `joueur` role. */
export interface ChildAccess {
  readonly id: string;
  /** `false`: the child has no login, the parent answers for them. */
  readonly hasAccess: boolean;
  readonly playedTeamIds: ReadonlySet<string>;
}

/**
 * Effective children (minor at `now`, or without access: DF-021, DT-062) of
 * `parentId` who hold the `joueur` role, with the teams they play in. One
 * query, read on every request.
 */
export async function loadPlayerChildren(
  db: D1Database,
  parentId: string,
  now: Date = new Date(),
): Promise<ChildAccess[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id AS child_id, c.email IS NOT NULL AS has_access, t.team_id
       FROM user_parents p
       JOIN users c ON c.id = p.user_id
       JOIN user_roles r ON r.user_id = c.id AND r.role = 'joueur'
       LEFT JOIN user_played_teams t ON t.user_id = c.id
       WHERE p.parent_id = ? AND (c.birth_date > ? OR c.email IS NULL)
       ORDER BY p.created_at, p.rowid`,
    )
    .bind(parentId, adultBirthDateCutoff(now))
    .all<{ child_id: string; has_access: number; team_id: string | null }>();
  const byId = new Map<
    string,
    { id: string; hasAccess: boolean; playedTeamIds: Set<string> }
  >();
  for (const row of results) {
    let child = byId.get(row.child_id);
    if (!child) {
      child = {
        id: row.child_id,
        hasAccess: row.has_access === 1,
        playedTeamIds: new Set(),
      };
      byId.set(row.child_id, child);
    }
    if (row.team_id !== null) child.playedTeamIds.add(row.team_id);
  }
  return [...byId.values()];
}
