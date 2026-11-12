import type {
  PartnerLogoExtension,
  PublicDocumentExtension,
} from '@pumas/shared-contracts';

export type SignedExtension = PublicDocumentExtension | PartnerLogoExtension;

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function startsWith(
  bytes: Uint8Array,
  prefix: readonly number[],
  offset = 0,
): boolean {
  return (
    bytes.length >= offset + prefix.length &&
    prefix.every((value, index) => bytes[offset + index] === value)
  );
}

const BOM = String.fromCharCode(0xfeff);

/** Only an `svg` doctype (internal subset allowed) counts, never `html`. */
const SVG_PROLOGUE =
  /^\s*(?:<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg\b(?:[^>[]|\[[\s\S]*?\])*>)/i;

/** Leading BOM, whitespace, XML declaration, comments and svg doctype removed. */
function stripSvgPrologue(input: string): string {
  let text = input.startsWith(BOM) ? input.slice(1) : input;
  for (
    let match = SVG_PROLOGUE.exec(text);
    match;
    match = SVG_PROLOGUE.exec(text)
  ) {
    text = text.slice(match[0].length);
  }
  return text.trimStart();
}

function isSvg(bytes: Uint8Array): boolean {
  let text: string;
  try {
    // `ignoreBOM: true` keeps the BOM in the output; it is stripped above.
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return false;
  }
  return /^<svg[\s>/]/.test(stripSvgPrologue(text));
}

/** True when the first bytes fit the extension. svg: UTF-8 text whose root element is <svg>. */
export function matchesSignature(
  extension: SignedExtension,
  bytes: Uint8Array,
): boolean {
  switch (extension) {
    case 'pdf':
      return startsWith(bytes, PDF);
    case 'zip':
    case 'docx':
    case 'odt':
      return startsWith(bytes, ZIP);
    case 'png':
      return startsWith(bytes, PNG);
    case 'jpg':
    case 'jpeg':
      return startsWith(bytes, JPEG);
    case 'webp':
      return startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8);
    case 'svg':
      return isSvg(bytes);
  }
}
