import { OFFICIAL_POSTS } from '@pumas/shared-contracts';
import type { MyResponseDto, OfficialPost } from '@pumas/shared-contracts';

/**
 * Accès à `event_official_responses` et au verrou de `match_officials`
 * (spec officiels 2026-09-22). Données **nominatives** par jointure sur
 * `users` : la projection par rôle est faite en amont par `access.ts`,
 * jamais ici. Le verrou pose `locked_at` **et** `retained` dans un même
 * `batch` ; le déverrouillage efface les deux et conserve les réponses.
 */
export interface OfficialResponseRow {
  event_id: string;
  user_id: string;
  /** `null` si `response = 'absent'`. */
  post: string | null;
  response: string;
  retained: number;
  updated_at: string;
}

const UPSERT =
  "INSERT INTO event_official_responses (event_id, user_id, post, response) VALUES (?, ?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET post = excluded.post, response = excluded.response, retained = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export class OfficialResponseRepository {
  constructor(private readonly db: D1Database) {}

  async listForEvent(eventId: string): Promise<OfficialResponseRow[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM event_official_responses WHERE event_id = ?')
      .bind(eventId)
      .all<OfficialResponseRow>();
    return results;
  }

  /** Toutes les réponses (volumétrie club) ; l'appelant filtre sur sa fenêtre d'événements. */
  async listAll(): Promise<OfficialResponseRow[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM event_official_responses')
      .all<OfficialResponseRow>();
    return results;
  }

  /** Une réponse par (match, compte) : un « présent » ne tient qu'un poste. Remet `retained` à 0. */
  async upsert(
    eventId: string,
    userId: string,
    response: MyResponseDto,
  ): Promise<void> {
    const post = response.response === 'present' ? response.post : null;
    await this.db
      .prepare(UPSERT)
      .bind(eventId, userId, post, response.response)
      .run();
  }

  /** Verrouille : `locked_at` + `retained = 1` sur les ids donnés (déjà validés présents et éligibles par la route). Remet d'abord tout le monde à 0 : un ré-appel sans `unlock` entre deux ne laisse pas de retenus obsolètes. */
  async lock(
    eventId: string,
    retained: Readonly<Record<OfficialPost, readonly string[]>>,
  ): Promise<void> {
    const statements = [
      this.db
        .prepare(
          "UPDATE match_officials SET locked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE event_id = ?",
        )
        .bind(eventId),
      this.db
        .prepare(
          'UPDATE event_official_responses SET retained = 0 WHERE event_id = ?',
        )
        .bind(eventId),
      ...OFFICIAL_POSTS.flatMap((post) =>
        retained[post].map((userId) =>
          this.db
            .prepare(
              'UPDATE event_official_responses SET retained = 1 WHERE event_id = ? AND user_id = ?',
            )
            .bind(eventId, userId),
        ),
      ),
    ];
    await this.db.batch(statements);
  }

  /** Déverrouille : les retenus redeviennent présents, les réponses sont conservées. */
  async unlock(eventId: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          'UPDATE match_officials SET locked_at = NULL WHERE event_id = ?',
        )
        .bind(eventId),
      this.db
        .prepare(
          'UPDATE event_official_responses SET retained = 0 WHERE event_id = ?',
        )
        .bind(eventId),
    ]);
  }
}
