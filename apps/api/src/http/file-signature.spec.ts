import { describe, expect, it } from 'vitest';
import {
  matchesSignature,
  signatureBytesFor,
  type SignedExtension,
} from './file-signature';

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);
const BOM = [0xef, 0xbb, 0xbf];

describe('matchesSignature', () => {
  it.each([
    ['pdf', text('%PDF-1.7'), text('PK')],
    ['zip', bytes(0x50, 0x4b, 3, 4, 9), bytes(0x50, 0x4b, 5, 6)],
    ['docx', bytes(0x50, 0x4b, 3, 4), text('%PDF-')],
    ['odt', bytes(0x50, 0x4b, 3, 4), text('%PDF-')],
    [
      'png',
      bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1),
      bytes(0x89, 0x50, 0x4e, 0x47),
    ],
    ['jpg', bytes(0xff, 0xd8, 0xff, 0xe0), bytes(0xff, 0xd8, 0x00)],
    ['jpeg', bytes(0xff, 0xd8, 0xff), text('GIF89a')],
    [
      'webp',
      text('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '),
      text('RIFF\u0000\u0000\u0000\u0000WAVEfmt '),
    ],
    ['svg', text('<svg xmlns="x"></svg>'), text('<html></html>')],
  ] as const)('%s : signature valide et invalide', (ext, good, bad) => {
    expect(matchesSignature(ext, good)).toBe(true);
    expect(matchesSignature(ext, bad)).toBe(false);
  });

  it.each(['xlsx', 'ods'] as const)('%s : archive ZIP attendue', (ext) => {
    expect(matchesSignature(ext, bytes(0x50, 0x4b, 3, 4))).toBe(true);
    expect(matchesSignature(ext, text('%PDF-'))).toBe(false);
  });

  it('csv : aucune signature, tout contenu est admis', () => {
    expect(matchesSignature('csv', text('a;b\n1;2'))).toBe(true);
  });

  it('accepte un SVG précédé d’un BOM, d’une déclaration, d’un commentaire et d’un doctype', () => {
    const svg = new Uint8Array([
      ...BOM,
      ...text(
        '  <?xml version="1.0"?>\n<!-- c -->\n<!DOCTYPE svg PUBLIC "a" "b">\n<svg/>',
      ),
    ]);
    expect(matchesSignature('svg', svg)).toBe(true);
  });

  it('refuse une page HTML contenant un SVG et un doctype html', () => {
    expect(matchesSignature('svg', text('<html><svg></svg></html>'))).toBe(
      false,
    );
    expect(matchesSignature('svg', text('<!DOCTYPE html><svg></svg>'))).toBe(
      false,
    );
    expect(matchesSignature('svg', text('<svgfoo>'))).toBe(false);
  });

  it('accepte un doctype svg avec sous-ensemble interne', () => {
    expect(
      matchesSignature(
        'svg',
        text('<!DOCTYPE svg [ <!ENTITY a "b"> <!ENTITY c "d"> ]>\n<svg/>'),
      ),
    ).toBe(true);
  });

  it('refuse vite un doctype svg aux crochets répétés non fermé', () => {
    const started = performance.now();
    const hostile = text('<!DOCTYPE svg ' + '[]'.repeat(26));
    expect(matchesSignature('svg', hostile)).toBe(false);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it('n’inspecte que le début du fichier', () => {
    const late = text(' '.repeat(10_000) + '<svg/>');
    expect(matchesSignature('svg', late)).toBe(false);
  });

  it('refuse un tableau vide pour toute extension', () => {
    for (const ext of ['pdf', 'zip', 'png', 'jpg', 'webp', 'svg'] as const) {
      expect(matchesSignature(ext, new Uint8Array())).toBe(false);
    }
  });
});

/** One valid file per extension: a new extension must add its own. */
const VALID_FILES: Readonly<Record<SignedExtension, Uint8Array>> = {
  pdf: text('%PDF-1.7\n%âãÏÓ\n1 0 obj'),
  zip: text('PK\u0003\u0004\u0014\u0000\u0000\u0000\u0008\u0000abcdef'),
  docx: text('PK\u0003\u0004\u0014\u0000\u0006\u0000\u0008\u0000abcdef'),
  odt: text('PK\u0003\u0004\u000a\u0000\u0000\u0000\u0000\u0000abcdef'),
  png: new Uint8Array([
    ...bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    ...text('\u0000\u0000\u0000\u000dIHDR'),
  ]),
  jpg: new Uint8Array([
    ...bytes(0xff, 0xd8, 0xff, 0xe0),
    ...text('..JFIF..abcd'),
  ]),
  jpeg: new Uint8Array([
    ...bytes(0xff, 0xd8, 0xff, 0xe1),
    ...text('..Exif..abcd'),
  ]),
  webp: text('RIFF\u0024\u0000\u0000\u0000WEBPVP8 \u0018\u0000\u0000\u0000'),
  xlsx: text('PK\u0003\u0004\u0014\u0000\u0006\u0000\u0008\u0000abcdef'),
  ods: text('PK\u0003\u0004\u0014\u0000\u0000\u0008\u0000\u0000abcdef'),
  csv: text('nom;montant\nbuts;120\n'),
  // The root element starts just before the end of the inspected window.
  svg: text(
    `<?xml version="1.0"?>\n<!--${'x'.repeat(8_100)}-->\n<svg xmlns="x">${'<g/>'.repeat(50)}</svg>`,
  ),
};

describe('signatureBytesFor', () => {
  it.each(Object.entries(VALID_FILES) as [SignedExtension, Uint8Array][])(
    '%s : les premiers octets annoncés suffisent au contrôle',
    (ext, file) => {
      expect(file.length).toBeGreaterThan(signatureBytesFor(ext));
      expect(
        matchesSignature(ext, file.subarray(0, signatureBytesFor(ext))),
      ).toBe(true);
    },
  );
});
