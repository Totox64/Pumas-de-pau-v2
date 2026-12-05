import {
  partnerLogoExtensionOf,
  type PartnerLogoExtension,
} from '@pumas/shared-contracts';
import { matchesSignature } from '../http/file-signature';

/** A partner logo as received, read in full (2 MB at most). */
export interface UploadedFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** R2 prefix of the partner logos; nothing is read or written elsewhere. */
export const PARTNER_LOGOS_PREFIX = 'partners/';

/** Applied to every response that serves a logo (an SVG may hold scripts). */
export const LOGO_CONTENT_SECURITY_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; sandbox";

const CONTENT_TYPES: Readonly<Record<PartnerLogoExtension, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

export function logoContentType(extension: PartnerLogoExtension): string {
  return CONTENT_TYPES[extension];
}

export type StoreLogoResult =
  | { readonly kind: 'ok'; readonly fileName: string }
  | { readonly kind: 'type-rejected' | 'content-rejected' };

const hasSeparator = (fileName: string): boolean =>
  fileName.includes('/') || fileName.includes('\\');

/** Stores under `partners/<random uuid>.<extension>`; throws when R2 fails. */
export async function storeLogo(
  bucket: R2Bucket,
  file: UploadedFile,
): Promise<StoreLogoResult> {
  const extension = partnerLogoExtensionOf(file.name);
  if (extension === null) return { kind: 'type-rejected' };
  if (!matchesSignature(extension, file.bytes)) {
    return { kind: 'content-rejected' };
  }
  const fileName = `${crypto.randomUUID()}.${extension}`;
  await bucket.put(`${PARTNER_LOGOS_PREFIX}${fileName}`, file.bytes);
  return { kind: 'ok', fileName };
}

/** null when the name holds a separator, has no admitted extension, or the object is missing. */
export async function openLogo(
  bucket: R2Bucket,
  fileName: string,
): Promise<{ object: R2ObjectBody; extension: PartnerLogoExtension } | null> {
  if (hasSeparator(fileName)) return null;
  const extension = partnerLogoExtensionOf(fileName);
  if (extension === null) return null;
  const object = await bucket.get(`${PARTNER_LOGOS_PREFIX}${fileName}`);
  return object === null ? null : { object, extension };
}

/** Best effort: logs and swallows an R2 failure. */
export async function deleteLogo(
  bucket: R2Bucket,
  fileName: string,
): Promise<void> {
  if (hasSeparator(fileName)) return;
  try {
    await bucket.delete(`${PARTNER_LOGOS_PREFIX}${fileName}`);
  } catch (cause) {
    console.error('Partenaires: suppression du logo en échec', cause);
  }
}
