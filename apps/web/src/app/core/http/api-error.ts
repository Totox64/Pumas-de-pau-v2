import type { ErrorResponse } from '@pumas/shared-contracts';

/**
 * Extrait le code d'erreur applicatif d'une erreur HTTP Angular.
 *
 * L'API renvoie l'enveloppe partagée {@link ErrorResponse}
 * (`{ error: { code, message } }`) qu'Angular place dans `HttpErrorResponse.error`.
 * Ce helper connaît cette forme **en un seul endroit** ; chaque appelant se
 * contente ensuite de mapper le `code` (stable) vers un message de son domaine.
 */
export function apiErrorCode(err: unknown): string | undefined {
  return (err as { error?: ErrorResponse } | undefined)?.error?.error?.code;
}
