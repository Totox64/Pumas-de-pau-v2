import {
  adultBirthDateCutoff,
  hasRole,
  heldLevels,
} from '@pumas/shared-contracts';
import type {
  EventDto,
  HeldLevels,
  InvitableRole,
  OtherEventDto,
} from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import { UserRepository } from '../auth/users';
import { EFFECTIVE_CHILD_SQL } from '../family/family-rules';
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
   * Set for a `coach` without any team: the one role nothing else here tells
   * (read it through `holdsRole`).
   */
  readonly teamlessCoach?: true;
  /** `parent` role: no scope of its own (read it through `holdsRole`). */
  readonly parent?: true;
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
    ...(hasRole(session.roles, 'coach') && coachedTeamIds.size === 0
      ? { teamlessCoach: true as const }
      : {}),
    ...(hasRole(session.roles, 'parent') ? { parent: true as const } : {}),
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
  /** Roles the child can be invited by (every one but `joueur`); absent if none. */
  readonly invitableRoles?: readonly InvitableRole[];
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
      `SELECT c.id AS child_id, c.email IS NOT NULL AS has_access, c.first_name AS first_name, t.team_id,
              (SELECT json_group_array(cr.role) FROM user_roles cr WHERE cr.user_id = c.id) AS child_roles
       FROM user_parents p
       JOIN users c ON c.id = p.user_id
       JOIN user_roles r ON r.user_id = c.id AND r.role = 'joueur'
       LEFT JOIN user_played_teams t ON t.user_id = c.id
       WHERE p.parent_id = ? AND ${EFFECTIVE_CHILD_SQL}
       ORDER BY p.created_at, p.rowid`,
    )
    .bind(parentId, adultBirthDateCutoff(now))
    .all<{
      child_id: string;
      has_access: number;
      first_name: string;
      team_id: string | null;
      child_roles?: string;
    }>();
  const byId = new Map<
    string,
    {
      id: string;
      firstName: string;
      hasAccess: boolean;
      playedTeamIds: Set<string>;
      invitableRoles?: InvitableRole[];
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
      const roles = (JSON.parse(row.child_roles ?? '[]') as string[]).filter(
        (role): role is InvitableRole => role !== 'joueur',
      );
      if (roles.length > 0) child.invitableRoles = roles;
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

/** The caller holds this role (read from the scopes it gives). */
export function holdsRole(access: CallerAccess, role: InvitableRole): boolean {
  switch (role) {
    case 'bureau-admin':
      return access.teamScope === 'all';
    case 'coach':
      return access.coachedTeamIds.size > 0 || access.teamlessCoach === true;
    case 'officiel':
      return access.official !== null;
    case 'officiel-admin':
      return access.officialsAdmin;
    case 'parent':
      return access.parent === true;
  }
}

/**
 * Edits an « Autre » event and manages all of its guests: the bureau, or a
 * coach of **every** team of an event that invites no role. The team count is
 * tested on purpose: « every team » holds on an empty list.
 */
export function managesWholeOtherEvent(
  access: CallerAccess,
  event: OtherEventDto,
): boolean {
  if (access.teamScope === 'all') return true;
  const { teamScope } = access;
  return (
    event.roles.length === 0 &&
    event.teams.length > 0 &&
    event.teams.every((team) => teamScope.has(team.id))
  );
}

/**
 * Whose attendance the caller reads and writes: `'all'` the guests, the players
 * of the teams of the set only, or `null` (no management). On a match or a
 * training, the coach of the team alone (the bureau is not one); on an « Autre »
 * event, whoever edits it manages all, a coach of some of its teams theirs.
 */
export function attendanceManager(
  access: CallerAccess,
  event: EventDto,
): 'all' | ReadonlySet<string> | null {
  if (event.type !== 'autre')
    return isTeamCoach(access, event.teamId) ? 'all' : null;
  if (managesWholeOtherEvent(access, event)) return 'all';
  const coached = event.teams
    .map((team) => team.id)
    .filter((id) => isTeamCoach(access, id));
  return coached.length > 0 ? new Set(coached) : null;
}

/** Teams whose events the caller may read as a player or as a parent of a player. */
export function relatedTeamIds(access: CallerAccess): ReadonlySet<string> {
  const ids = new Set(access.playedTeamIds);
  for (const child of access.children)
    for (const teamId of child.playedTeamIds) ids.add(teamId);
  return ids;
}
