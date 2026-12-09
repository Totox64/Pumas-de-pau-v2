import {
  ageAt,
  isMinorAt,
  type RosterParentDto,
  type RosterPlayerDto,
  type RosterTeamDto,
} from '@pumas/shared-contracts';
import { UserRepository, type UserRecord } from '../auth/users';
import {
  loadEffectiveParents,
  toContactDetailsDto,
} from '../contact-details/emergency-contacts';
import { TeamRepository } from './teams';

// "The players of a team" as read by the Effectif page and by
// `GET /events/teams/:id/joueurs`: accounts with the `joueur` role that play in
// the team. The birth date never leaves the API: the roster derives only `age`
// and `isMinor` from it. No address (of the player or of a parent) leaves it
// either: the roster only carries phones and emails.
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
   * The roster projection: `age` and `isMinor` derived at `now`, birth date
   * dropped; licence, email, phone, effective emergency contacts, played teams
   * (sorted by name) and effective parents added. The address never leaves.
   * Fixed number of queries whatever the number of players.
   */
  async players(
    teamId: string,
    now: Date = new Date(),
  ): Promise<RosterPlayerDto[]> {
    const accounts = await this.accounts(teamId);
    const users = await new UserRepository(this.db).findByIds(
      accounts.map((a) => a.id),
    );
    const usersById = new Map(users.map((u) => [u.id, u]));
    const [parentsOf, teamNames] = await Promise.all([
      loadEffectiveParents(this.db, users, now),
      new TeamRepository(this.db).namesByIds(
        users.flatMap((u) => u.playedTeamIds),
      ),
    ]);
    return accounts.flatMap((account) => {
      const user = usersById.get(account.id);
      if (!user) return [];
      const parents = parentsOf.get(user.id) ?? [];
      const { phone, emergencyContacts } = toContactDetailsDto(user, parents);
      return [
        {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          licenceNumber: user.licenceNumber,
          age: ageAt(user.birthDate, now),
          isMinor: isMinorAt(user.birthDate, now),
          email: user.email,
          phone,
          emergencyContacts,
          playedTeams: playedTeamsOf(user, teamNames),
          parents: parents.map(toRosterParent),
        },
      ];
    });
  }
}

/** Played teams of `user` with their name, sorted by name. */
function playedTeamsOf(
  user: UserRecord,
  teamNames: ReadonlyMap<string, string>,
): RosterTeamDto[] {
  return user.playedTeamIds
    .flatMap((id) => {
      const name = teamNames.get(id);
      return name === undefined ? [] : [{ id, name }];
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

function toRosterParent(parent: UserRecord): RosterParentDto {
  return {
    id: parent.id,
    firstName: parent.firstName,
    lastName: parent.lastName,
    email: parent.email,
    phone: parent.contactDetails.phone,
  };
}
