import { hasRole } from '@pumas/shared-contracts';
import type { SessionData } from '../auth/session';
import type { TeamScope } from './events';

export type { TeamScope } from './events';

/**
 * Périmètre d'équipes de l'appelant (spec événements § 5) : `bureau-admin`
 * voit tout ; sinon les `team_id` de `user_teams`, lus **à chaque requête**
 * (pas en session : un rattachement fait par le bureau prend effet
 * immédiatement, sans reconnexion).
 */
export async function resolveTeamScope(
  db: D1Database,
  session: SessionData,
): Promise<TeamScope> {
  if (hasRole(session.roles, 'bureau-admin')) return 'all';
  const { results } = await db
    .prepare('SELECT team_id FROM user_teams WHERE user_id = ?')
    .bind(session.userId)
    .all<{ team_id: string }>();
  return new Set(results.map((r) => r.team_id));
}

export function inScope(scope: TeamScope, teamId: string): boolean {
  return scope === 'all' || scope.has(teamId);
}
