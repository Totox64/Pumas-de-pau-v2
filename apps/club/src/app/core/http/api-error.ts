import type { ErrorResponse } from '@pumas/shared-contracts';

/**
 * Extracts the application error code of an Angular HTTP error.
 *
 * The API answers with the shared {@link ErrorResponse} envelope
 * (`{ error: { code, message } }`) that Angular puts in
 * `HttpErrorResponse.error`. This helper knows that shape **in one place**;
 * each caller then maps the (stable) `code` to a message of its domain.
 */
export function apiErrorCode(err: unknown): string | undefined {
  return (err as { error?: ErrorResponse } | undefined)?.error?.error?.code;
}

/**
 * The server's message of an Angular HTTP error, for the rare refusal whose
 * details only the server knows (e.g. names behind a stale list).
 */
export function apiErrorMessage(err: unknown): string | undefined {
  return (err as { error?: ErrorResponse } | undefined)?.error?.error?.message;
}

/** HTTP 401: the session is gone (expired, revoked or account deleted). */
export function isUnauthorized(err: unknown): boolean {
  return (err as { status?: number } | undefined)?.status === 401;
}
