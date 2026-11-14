/**
 * Forgotten-password flow (DF-020): a member reports the loss, the board
 * hands over a one-time reset link, the member picks a new password.
 */

/** Club web app path of the "new password" page. */
export const PASSWORD_RESET_PATH = '/nouveau-mot-de-passe';

/** Query parameter carrying the reset token in the link. */
export const PASSWORD_RESET_TOKEN_QUERY_PARAM = 'jeton';

/** `<origin>/nouveau-mot-de-passe?jeton=<token>`; `origin` without trailing slash. */
export function passwordResetUrl(origin: string, token: string): string {
  return `${origin}${PASSWORD_RESET_PATH}?${PASSWORD_RESET_TOKEN_QUERY_PARAM}=${token}`;
}

/** `POST /auth/password-reset/request`. */
export interface PasswordResetRequestBody {
  readonly email: string;
}

/** `POST /auth/password-reset/check`. */
export interface PasswordResetCheckBody {
  readonly token: string;
}

/** Response of a valid link check. */
export interface PasswordResetCheckResponse {
  readonly email: string;
}

/** `POST /auth/password-reset`. */
export interface PasswordResetBody {
  readonly token: string;
  readonly newPassword: string;
}

/** `POST /users/:id/password-reset-link` (`bureau-admin` only). */
export interface PasswordResetLinkResponse {
  readonly token: string;
  readonly expiresAt: string;
}
