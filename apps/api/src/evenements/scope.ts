import {
  adultBirthDateCutoff,
  hasRole,
  heldLevels,
} from '@pumas/shared-contracts';
import type {
  EventDto,
  HeldLevels,
  TeamEventDto,
} from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import { UserRepository } from '../auth/users';
import type { EffectiveDiplomasLoader } from '../officials/effective-diplomas';
import type { TeamScope } from './events';

export type { TeamScope } from './events';

/** Teams the account coaches: `user_teams`, only with the `coach` role. */
export async function loadCoachedTeamIds(
  db: D1Database,
  session: SessionData,
): Promise<ReadonlySet<string>> {
  if (!hasRole(session.roles, 'coach')) return new Set();
  const { results } = await db
    .prepare('SELECT team_id FROM user_teams WHERE user_id = ?')
    .bind(session.userId)
    .all<{ team_id: string }>();
  return new Set(results.map((r) => r.team_id));
}

/** Teams the account plays in: `user_played_teams`, only with the `joueur` role. */
async function loadPlayedTeamIds(
  db: D1Database,
  session: SessionData,
): Promise<ReadonlySet<string>> {
  if (!hasRole(session.roles, 'joueur')) return new Set();
  const { results } = await db
    .prepare('SELECT team_id FROM user_played_teams WHERE user_id = ?')
    .bind(session.userId)
    .all<{ team_id: string }>();
  return new Set(results.map((r) => r.team_id));
}

export function inScope(scope: TeamScope, teamId: string): boolean {
  return scope === 'all' || scope.has(teamId);
}

/** The caller's scopes (union, DT-035), resolved on every request. */
export interface CallerAccess {
  readonly userId: string;
  /**
   * **Editable** teams: `bureau-admin` → all; `coach` → their `user_teams`;
   * any other account → none. Never use it to mean "coach of the team".
   */
  readonly teamScope: TeamScope;
  /** Teams actually coached (`user_teams`); empty without the `coach` role. */
  readonly coachedTeamIds: ReadonlySet<string>;
  /** Teams played (`user_played_teams`); empty without the `joueur` role. */
  readonly playedTeamIds: ReadonlySet<string>;
  /** Effective children holding `joueur`, read on every request. */
  readonly children: readonly ChildAccess[];
  /** `officiel-admin` role: every match, assignment. */
  readonly officialsAdmin: boolean;
  /** `officiel` role: levels per post of the effective diplomas; `null` without the role. */
  readonly official: HeldLevels | null;
}

export async function resolveAccess(
  db: D1Database,
  session: SessionData,
  loadEffective: EffectiveDiplomasLoader,
  now?: Date,
): Promise<CallerAccess> {
  const [coachedTeamIds, playedTeamIds, children] = await Promise.all([
    loadCoachedTeamIds(db, session),
    loadPlayedTeamIds(db, session),
    loadPlayerChildren(db, session.userId, now),
  ]);
  const official = hasRole(session.roles, 'officiel')
    ? heldLevels(
        (await loadEffective()).codes(
          await new UserRepository(db).diplomasOf(session.userId),
        ),
      )
    : null;
  return {
    userId: session.userId,
    teamScope: hasRole(session.roles, 'bureau-admin') ? 'all' : coachedTeamIds,
    coachedTeamIds,
    playedTeamIds,
    children,
    officialsAdmin: hasRole(session.roles, 'officiel-admin'),
    official,
  };
}

/** A child of the caller (effective parent link) who holds the `joueur` role. */
export interface ChildAccess {
  readonly id: string;
  readonly firstName: string;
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
      `SELECT c.id AS child_id, c.email IS NOT NULL AS has_access, c.first_name AS first_name, t.team_id
       FROM user_parents p
       JOIN users c ON c.id = p.user_id
       JOIN user_roles r ON r.user_id = c.id AND r.role = 'joueur'
       LEFT JOIN user_played_teams t ON t.user_id = c.id
       WHERE p.parent_id = ? AND (c.birth_date > ? OR c.email IS NULL)
       ORDER BY p.created_at, p.rowid`,
    )
    .bind(parentId, adultBirthDateCutoff(now))
    .all<{
      child_id: string;
      has_access: number;
      first_name: string;
      team_id: string | null;
    }>();
  const byId = new Map<
    string,
    {
      id: string;
      firstName: string;
      hasAccess: boolean;
      playedTeamIds: Set<string>;
    }
  >();
  for (const row of results) {
    let child = byId.get(row.child_id);
    if (!child) {
      child = {
        id: row.child_id,
        firstName: row.first_name,
        hasAccess: row.has_access === 1,
        playedTeamIds: new Set(),
      };
      byId.set(row.child_id, child);
    }
    if (row.team_id !== null) child.playedTeamIds.add(row.team_id);
  }
  return [...byId.values()];
}

/** The caller coaches the team (`coachedTeamIds`, empty without the `coach` role). */
export function isTeamCoach(access: CallerAccess, teamId: string): boolean {
  return access.coachedTeamIds.has(teamId);
}

/** The event when it has a team the caller coaches; `null` otherwise. */
export function coachedTeamEvent(
  access: CallerAccess,
  event: EventDto,
): TeamEventDto | null {
  return event.type !== 'autre' && isTeamCoach(access, event.teamId)
    ? event
    : null;
}

/** Teams whose events the caller may read as a player or as a parent of a player. */
export function relatedTeamIds(access: CallerAccess): ReadonlySet<string> {
  const ids = new Set(access.playedTeamIds);
  for (const child of access.children)
    for (const teamId of child.playedTeamIds) ids.add(teamId);
  return ids;
}
