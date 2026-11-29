import { isMinorAt, type RosterPlayerDto } from '@pumas/shared-contracts';

// Same players as `TEAM_PLAYERS` (attendance-repository.ts): accounts with the
// `joueur` role that play in the team. Keep both in sync. The birth date is
// only read to derive `isMinor`; it is never returned.
const TEAM_ROSTER = `
SELECT u.id, u.first_name, u.last_name, u.birth_date
FROM user_played_teams upt
JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
JOIN users u ON u.id = upt.user_id
WHERE upt.team_id = ?
ORDER BY u.first_name, u.last_name, u.id`;

interface RosterRow {
  id: string;
  first_name: string;
  last_name: string;
  birth_date: string;
}

/** Read side of a team's roster: the player accounts of the team. */
export class TeamRosterRepository {
  constructor(private readonly db: D1Database) {}

  async players(
    teamId: string,
    now: Date = new Date(),
  ): Promise<RosterPlayerDto[]> {
    const { results } = await this.db
      .prepare(TEAM_ROSTER)
      .bind(teamId)
      .all<RosterRow>();
    return results.map((row) => ({
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      isMinor: isMinorAt(row.birth_date, now),
    }));
  }
}
