import { hasControlCharacter } from './public-documents';

/**
 * Partners contract: administered list shown on the site's partners page,
 * logos stored in R2 (DT-058).
 */

export const PARTNER_GROUP_KEYS = ['partners', 'special'] as const;
export type PartnerGroupKey = (typeof PARTNER_GROUP_KEYS)[number];
export const PARTNER_LOGO_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'webp',
  'svg',
] as const;
export type PartnerLogoExtension = (typeof PARTNER_LOGO_EXTENSIONS)[number];
export const PARTNER_LOGO_MAX_BYTES = 2_000_000;
export const PARTNERS_MAX = 50;
export const PARTNER_NAME_MAX = 100;
export const PARTNER_URL_MAX = 500;

export interface PublicPartnerDto {
  readonly name: string;
  readonly url: string;
  readonly group: PartnerGroupKey;
  readonly logoFileName: string;
}

export interface PublicPartnersResponse {
  readonly partners: readonly PublicPartnerDto[];
}

export interface PartnerDto extends PublicPartnerDto {
  readonly id: string;
}

export interface PartnersResponse {
  readonly partners: readonly PartnerDto[];
}

export interface PartnerResponse {
  readonly partner: PartnerDto;
}

export type PartnerMoveDirection = 'up' | 'down';

export function isPartnerGroupKey(value: unknown): value is PartnerGroupKey {
  return (PARTNER_GROUP_KEYS as readonly unknown[]).includes(value);
}

/** Trimmed name of 1 to 100 chars without control character, or null. */
export function normalizePartnerName(raw: string): string | null {
  const name = raw.trim();
  if (name.length < 1 || name.length > PARTNER_NAME_MAX) return null;
  return hasControlCharacter(name) ? null : name;
}

/** Trimmed absolute http(s) URL of at most 500 chars, as typed, or null. */
export function normalizePartnerUrl(raw: string): string | null {
  const url = raw.trim();
  if (url.length === 0 || url.length > PARTNER_URL_MAX) return null;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export function partnerLogoExtensionOf(
  fileName: string,
): PartnerLogoExtension | null {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return null;
  const extension = fileName.slice(dot + 1).toLowerCase();
  return (PARTNER_LOGO_EXTENSIONS as readonly string[]).includes(extension)
    ? (extension as PartnerLogoExtension)
    : null;
}

export const PARTNERS_ERROR_CODES = {
  /** 404 */
  NOT_FOUND: 'PARTNERS_NOT_FOUND',
  /** 400 (413 si le corps dépasse la limite) */
  VALIDATION_ERROR: 'PARTNERS_VALIDATION_ERROR',
  /** 413 */
  LOGO_TOO_LARGE: 'PARTNERS_LOGO_TOO_LARGE',
  /** 400 */
  LOGO_TYPE_REJECTED: 'PARTNERS_LOGO_TYPE_REJECTED',
  /** 400 */
  LOGO_CONTENT_REJECTED: 'PARTNERS_LOGO_CONTENT_REJECTED',
  /** 409 */
  LIMIT_REACHED: 'PARTNERS_LIMIT_REACHED',
  /** 502, R2 or D1 */
  STORAGE_UNAVAILABLE: 'PARTNERS_STORAGE_UNAVAILABLE',
} as const;
export type PartnersErrorCode =
  (typeof PARTNERS_ERROR_CODES)[keyof typeof PARTNERS_ERROR_CODES];
