import { hasRole } from '@pumas/shared-contracts';
import type { StatsDestinationDto } from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import { UserRepository } from '../auth/users';
import { resolveAccess } from '../evenements/scope';
import type { CallerAccess } from '../evenements/scope';
import { findLinkedChild } from '../family/family-access';
import { EffectiveDiplomas } from '../officials/effective-diplomas';
import { TeamRepository } from '../referentiel/teams';
import { StatsRepository } from './stats-repository';

/** The caller's scopes, resolved on every request (DT-006, DT-035). */
export function loadStatsAccess(
  db: D1Database,
  session: SessionData,
): Promise<CallerAccess> {
  return resolveAccess(db, session, EffectiveDiplomas.lazy(db));
}

/**
 * Teams whose stats page the caller sees: played, coached, and those played by
 * their effective children. `teamScope` is deliberately not used: the board
 * edits every team but reads no stats.
 */
export function visibleTeamIds(access: CallerAccess): Set<string> {
  return new Set([
    ...access.playedTeamIds,
    ...access.coachedTeamIds,
    ...access.children.flatMap((c) => [...c.playedTeamIds]),
  ]);
}

export function canSeeTeam(access: CallerAccess, teamId: string): boolean {
  return visibleTeamIds(access).has(teamId);
}

/**
 * A player page is seen by the account itself, its effective parents, and
 * whoever sees a team whose followed championship holds a link to the account
 * (a player who left the team stays visible to its members).
 */
export async function canSeePlayer(
  db: D1Database,
  access: CallerAccess,
  userId: string,
  now: Date,
): Promise<boolean> {
  if (userId === access.userId) return true;
  if ((await findLinkedChild(db, access.userId, userId, now)) !== null) {
    return true;
  }
  const visible = visibleTeamIds(access);
  if (visible.size === 0) return false;
  const matching = await new StatsRepository(db).teamIdsMatching(userId);
  return [...matching].some((teamId) => visible.has(teamId));
}

/** Pages the caller can open: themself, their player children, their teams. */
export async function statsDestinations(
  db: D1Database,
  session: SessionData,
  access: CallerAccess,
): Promise<StatsDestinationDto[]> {
  const [users, teamNames] = await Promise.all([
    new UserRepository(db).findByIds(access.children.map((c) => c.id)),
    new TeamRepository(db).namesByIds([...visibleTeamIds(access)]),
  ]);
  const usersById = new Map(users.map((u) => [u.id, u]));
  const destinations: StatsDestinationDto[] = [];
  if (hasRole(session.roles, 'joueur')) {
    const self = (await new UserRepository(db).findByIds([session.userId]))[0];
    destinations.push({
      kind: 'self',
      id: session.userId,
      label: self ? `${self.firstName} ${self.lastName}` : '',
    });
  }
  for (const child of access.children) {
    const record = usersById.get(child.id);
    if (!record) continue;
    destinations.push({
      kind: 'child',
      id: child.id,
      label: `${record.firstName} ${record.lastName}`,
    });
  }
  const teams = [...teamNames]
    .map(([id, label]) => ({ kind: 'team' as const, id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  return [...destinations, ...teams];
}
