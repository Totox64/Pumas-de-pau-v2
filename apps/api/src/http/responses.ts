import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AuthErrorCode, ErrorResponse } from '@pumas/shared-contracts';

/**
 * Réponses HTTP normalisées de l'API. Toutes les erreurs suivent l'enveloppe
 * {@link ErrorResponse} du contrat partagé (code stable + message) : le front
 * s'appuie sur le **code** (jamais sur le texte). Les messages restent
 * volontairement **génériques** pour ne pas divulguer d'information exploitable
 * (ex. ne pas distinguer « email inconnu » de « mot de passe erroné »).
 */
export function error(
  c: Context,
  status: ContentfulStatusCode,
  code: AuthErrorCode,
  message: string
): Response {
  const body: ErrorResponse = { error: { code, message } };
  return c.json(body, status);
}
