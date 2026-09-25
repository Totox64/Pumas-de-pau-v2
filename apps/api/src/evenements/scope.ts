import { hasRole, heldLevels } from '@pumas/shared-contracts';
import type { HeldLevels } from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import { UserRepository } from '../auth/users';
import type { TeamScope } from './events';

export type { TeamScope } from './events';

/**
 * Périmètre d'équipes **éditables** : `bureau-admin` → tout ; `coach` → ses
 * `user_teams`, lues à chaque requête ; tout autre compte → aucune (un joueur
 * ou un officiel rattaché à une équipe n'y édite rien).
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

/** Les trois périmètres de l'appelant (spec officiels § 5), résolus à chaque requête. */
export interface CallerAccess {
  readonly userId: string;
  readonly teamScope: TeamScope;
  /** Rôle `officiel-admin` : tous les matchs, affectation. */
  readonly officialsAdmin: boolean;
  /** Rôle `officiel` : niveaux détenus par poste ; `null` sans le rôle. */
  readonly official: HeldLevels | null;
}

export async function resolveAccess(
  db: D1Database,
  session: SessionData,
): Promise<CallerAccess> {
  const teamScope = await resolveTeamScope(db, session);
  const official = hasRole(session.roles, 'officiel')
    ? heldLevels(await new UserRepository(db).diplomasOf(session.userId))
    : null;
  return {
    userId: session.userId,
    teamScope,
    officialsAdmin: hasRole(session.roles, 'officiel-admin'),
    official,
  };
}
