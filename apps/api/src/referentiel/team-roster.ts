import { isMinorAt, type RosterPlayerDto } from '@pumas/shared-contracts';
import { UserRepository } from '../auth/users';
import { loadContactDetails } from '../contact-details/emergency-contacts';

// "The players of a team" as read by the Effectif page and by
// `GET /events/teams/:id/joueurs`: accounts with the `joueur` role that play in
// the team. The birth date never leaves the API: the roster
// derives only `isMinor` from it.
const TEAM_PLAYERS = `
SELECT u.id, u.first_name, u.last_name, u.birth_date
FROM user_played_teams upt
JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
JOIN users u ON u.id = upt.user_id
WHERE upt.team_id = ?
ORDER BY u.first_name, u.last_name, u.id`;

interface PlayerRow {
  id: string;
  first_name: string;
  last_name: string;
  birth_date: string;
}

/** A player account of a team, birth date included (never leaves the API). */
export interface TeamPlayerAccount {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
}

/** Read side of a team's players: the player accounts of the team. */
export class TeamRosterRepository {
  constructor(private readonly db: D1Database) {}

  /** The team's player accounts, ordered by first name, last name, id. */
  async accounts(teamId: string): Promise<TeamPlayerAccount[]> {
    const { results } = await this.db
      .prepare(TEAM_PLAYERS)
      .bind(teamId)
      .all<PlayerRow>();
    return results.map((row) => ({
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      birthDate: row.birth_date,
    }));
  }

  /**
   * The roster projection: `isMinor` derived at `now`, birth date dropped,
   * phone and effective emergency contacts added. The address never leaves.
   */
  async players(
    teamId: string,
    now: Date = new Date(),
  ): Promise<RosterPlayerDto[]> {
    const accounts = await this.accounts(teamId);
    const users = await new UserRepository(this.db).findByIds(
      accounts.map((a) => a.id),
    );
    const details = await loadContactDetails(this.db, users, now);
    return accounts.map((account) => {
      const contact = details.get(account.id);
      return {
        id: account.id,
        firstName: account.firstName,
        lastName: account.lastName,
        isMinor: isMinorAt(account.birthDate, now),
        phone: contact?.phone ?? null,
        emergencyContacts: contact?.emergencyContacts ?? [],
      };
    });
  }
}
