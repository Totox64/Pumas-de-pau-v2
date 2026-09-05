import {
  isMinorAt,
  type CreatePlayerInput,
  type PlayerDto,
  type UpdatePlayerInput,
} from '@pumas/shared-contracts';

/**
 * Accès à la table `players` de D1 (US002-BACK). Porte les **données
 * personnelles** des joueurs (prénom, nom, date de naissance) — RGPD/US-010.
 *
 * Le **statut mineur** est **dérivé de `birth_date` à la lecture** (`isMinorAt`),
 * jamais stocké (un booléen figé dériverait dans le temps). Ce repository ne fait
 * **aucune** projection RGPD : il expose le {@link PlayerDto} interne complet ;
 * la projection « zéro donnée mineur en public » est appliquée par la couche
 * route via `projectEffectifForCircle` (point de vérité unique, DT-006).
 */

interface PlayerRow {
  id: string;
  first_name: string;
  last_name: string;
  birth_date: string;
  team_id: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Projette une ligne D1 vers le DTO interne complet. `now` est injectable pour
 * des tests déterministes du calcul du statut mineur.
 */
export function toPlayerDto(row: PlayerRow, now: Date = new Date()): PlayerDto {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    birthDate: row.birth_date,
    isMinor: isMinorAt(row.birth_date, now),
    teamId: row.team_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class PlayerRepository {
  constructor(private readonly db: D1Database) {}

  /** Crée un joueur (rattachement d'équipe optionnel dès la création). */
  async create(input: CreatePlayerInput): Promise<PlayerDto> {
    const id = crypto.randomUUID();
    await this.db
      .prepare(
        'INSERT INTO players (id, first_name, last_name, birth_date, team_id) VALUES (?, ?, ?, ?, ?)'
      )
      .bind(
        id,
        input.firstName,
        input.lastName,
        input.birthDate,
        input.teamId ?? null
      )
      .run();
    const created = await this.findById(id);
    if (!created) throw new Error('Player creation failed: row not found');
    return created;
  }

  /** Liste tous les joueurs, triés par nom puis prénom. */
  async list(): Promise<PlayerDto[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM players ORDER BY last_name, first_name')
      .all<PlayerRow>();
    return results.map((row) => toPlayerDto(row));
  }

  /** Retrouve un joueur par id, ou `null`. */
  async findById(id: string): Promise<PlayerDto | null> {
    const row = await this.db
      .prepare('SELECT * FROM players WHERE id = ?')
      .bind(id)
      .first<PlayerRow>();
    return row ? toPlayerDto(row) : null;
  }

  /** Effectif d'une équipe : joueurs rattachés à `teamId`, triés. */
  async listByTeam(teamId: string): Promise<PlayerDto[]> {
    const { results } = await this.db
      .prepare(
        'SELECT * FROM players WHERE team_id = ? ORDER BY last_name, first_name'
      )
      .bind(teamId)
      .all<PlayerRow>();
    return results.map((row) => toPlayerDto(row));
  }

  /** Met à jour un joueur (champs optionnels). Renvoie le DTO, ou `null`. */
  async update(
    id: string,
    input: UpdatePlayerInput
  ): Promise<PlayerDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const firstName = input.firstName ?? existing.firstName;
    const lastName = input.lastName ?? existing.lastName;
    const birthDate = input.birthDate ?? existing.birthDate;
    const teamId =
      input.teamId !== undefined ? input.teamId : existing.teamId;
    await this.db
      .prepare(
        `UPDATE players SET first_name = ?, last_name = ?, birth_date = ?, team_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      )
      .bind(firstName, lastName, birthDate, teamId, id)
      .run();
    return this.findById(id);
  }

  /**
   * Rattache (ou détache avec `null`) un joueur à une équipe — CA2 US-002 : le
   * joueur apparaît dans l'effectif **sans re-saisie ailleurs**. Renvoie le DTO
   * à jour, ou `null` si l'id n'existe pas.
   */
  async assignTeam(
    id: string,
    teamId: string | null
  ): Promise<PlayerDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    await this.db
      .prepare(
        `UPDATE players SET team_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      )
      .bind(teamId, id)
      .run();
    return this.findById(id);
  }

  /** Supprime un joueur. Renvoie `true` si une ligne a été supprimée. */
  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM players WHERE id = ?').bind(id).run();
    return true;
  }
}
