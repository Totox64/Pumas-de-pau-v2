import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorResponse } from '@pumas/shared-contracts';

/**
 * Réponses HTTP normalisées de l'API. Toutes les erreurs suivent l'enveloppe
 * {@link ErrorResponse} du contrat partagé (code stable + message) : le front
 * s'appuie sur le **code** (jamais sur le texte). Les messages restent
 * volontairement **génériques** pour ne pas divulguer d'information exploitable
 * (ex. ne pas distinguer « email inconnu » de « mot de passe erroné »).
 *
 * **Générique sur `Code`** (DT-027) : `Code` est **inféré à l'appel**, chaque
 * domaine apportant son propre type de code (`AuthErrorCode`, `ReferentielErrorCode`,
 * …) sans coupler ce helper à un domaine particulier. Signature inchangée
 * `(c, status, code, message)` → aucune casse pour les appelants existants.
 */
export function error<Code extends string>(
  c: Context,
  status: ContentfulStatusCode,
  code: Code,
  message: string,
): Response {
  const body: ErrorResponse<Code> = { error: { code, message } };
  return c.json(body, status);
}
