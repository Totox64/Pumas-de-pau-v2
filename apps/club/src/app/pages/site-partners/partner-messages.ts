import {
  PARTNERS_ERROR_CODES,
  PARTNERS_MAX,
  PARTNER_LOGO_EXTENSIONS,
  PARTNER_LOGO_MAX_BYTES,
  PARTNER_NAME_MAX,
  PARTNER_URL_MAX,
  documentMeta,
  hasControlCharacter,
  normalizePartnerName,
  normalizePartnerUrl,
  partnerLogoExtensionOf,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';

const LOGO_TOO_LARGE = 'Ce fichier dépasse 2 Mo.';
const LOGO_TYPE_REJECTED =
  'Format refusé. Formats admis : PNG, JPEG, WebP, SVG.';
const GENERIC_FAILURE = "L'opération a échoué. Réessayez.";

/** Header line replacing « Ajouter un partenaire » at the limit. */
export const PARTNERS_LIMIT_MESSAGE = `${PARTNERS_MAX} partenaires au plus : supprimez-en un pour en ajouter.`;

const FAILURES: ReadonlyMap<string | undefined, string> = new Map([
  [PARTNERS_ERROR_CODES.LOGO_TOO_LARGE, LOGO_TOO_LARGE],
  [PARTNERS_ERROR_CODES.LOGO_TYPE_REJECTED, LOGO_TYPE_REJECTED],
  [
    PARTNERS_ERROR_CODES.VALIDATION_ERROR,
    'Vérifiez le nom, le lien et le groupe.',
  ],
  [PARTNERS_ERROR_CODES.LIMIT_REACHED, PARTNERS_LIMIT_MESSAGE],
  [PARTNERS_ERROR_CODES.NOT_FOUND, "Ce partenaire n'existe plus."],
]);

/**
 * Message of a refused partner operation, by its API code.
 * `logoExtension` names the type of the logo sent (content refused).
 */
export function partnerFailureMessage(
  err: unknown,
  context: { logoExtension?: string },
): string {
  const code = apiErrorCode(err);
  if (code === PARTNERS_ERROR_CODES.LOGO_CONTENT_REJECTED) {
    return context.logoExtension
      ? `Ce fichier n'est pas une image ${context.logoExtension.toUpperCase()} valide.`
      : GENERIC_FAILURE;
  }
  return FAILURES.get(code) ?? GENERIC_FAILURE;
}

/** The API answered that the partner no longer exists (deleted elsewhere). */
export function isPartnerNotFound(err: unknown): boolean {
  return apiErrorCode(err) === PARTNERS_ERROR_CODES.NOT_FOUND;
}

/** Refusals after which the page's list is stale: it reloads on close. */
const STALE_CODES: ReadonlySet<string | undefined> = new Set([
  PARTNERS_ERROR_CODES.NOT_FOUND,
  PARTNERS_ERROR_CODES.LIMIT_REACHED,
]);

/**
 * The API refusal shows the list is stale: the partner was deleted
 * elsewhere, or others were added up to the limit.
 */
export function isPartnerListStale(err: unknown): boolean {
  return STALE_CODES.has(apiErrorCode(err));
}

/** Validation message of the « Nom » field while typing, or null. */
export function partnerNameError(raw: string): string | null {
  if (normalizePartnerName(raw) !== null) return null;
  const name = raw.trim();
  if (name.length > PARTNER_NAME_MAX) {
    return `${PARTNER_NAME_MAX} caractères au plus.`;
  }
  return hasControlCharacter(name)
    ? 'Le nom ne peut pas contenir de caractère de contrôle (tabulation, retour à la ligne).'
    : 'Donnez un nom au partenaire.';
}

/** Validation message of the « Lien » field while typing, or null. */
export function partnerUrlError(raw: string): string | null {
  if (normalizePartnerUrl(raw) !== null) return null;
  return raw.trim().length > PARTNER_URL_MAX
    ? `${PARTNER_URL_MAX} caractères au plus.`
    : 'Le lien commence par http:// ou https://.';
}

/** Refusal of a chosen logo (type, size), or null. */
export function partnerLogoError(file: File): string | null {
  if (partnerLogoExtensionOf(file.name) === null) return LOGO_TYPE_REJECTED;
  if (file.size > PARTNER_LOGO_MAX_BYTES) return LOGO_TOO_LARGE;
  return null;
}

/** "logo-hd.png · PNG · 3,8 Mo" for a logo accepted by {@link partnerLogoError}. */
export function logoFileMeta(file: File): string {
  const extension = partnerLogoExtensionOf(file.name) ?? '';
  return `${file.name} · ${documentMeta({ extension, sizeBytes: file.size })}`;
}

/** `accept` of the logo picker: the admitted extensions (DT-058). */
export const PARTNER_LOGO_ACCEPT = PARTNER_LOGO_EXTENSIONS.map(
  (extension) => `.${extension}`,
).join(',');
