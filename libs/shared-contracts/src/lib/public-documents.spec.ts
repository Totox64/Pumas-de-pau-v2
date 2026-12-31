import {
  DOCUMENT_ERROR_KINDS,
  documentErrorKind,
  documentExtensionOf,
  documentMeta,
  formatFileSize,
  hasControlCharacter,
  normalizeDocumentLabel,
} from './public-documents';
import { PARTNERSHIP_ERROR_CODES } from './partnership';
import { REGISTRATION_ERROR_CODES } from './registration';

describe('public documents', () => {
  it('normalizeDocumentLabel retire les espaces de bord et refuse les noms hostiles', () => {
    expect(normalizeDocumentLabel('  Charte du club  ')).toBe('Charte du club');
    expect(normalizeDocumentLabel('Fiche n°1 100% #2')).toBe(
      'Fiche n°1 100% #2',
    );
    for (const bad of [
      '',
      '   ',
      'a/b',
      'a\\b',
      '.cache',
      'a\u0000b',
      'x'.repeat(101),
    ])
      expect(normalizeDocumentLabel(bad)).toBeNull();
    expect(normalizeDocumentLabel('x'.repeat(100))).toHaveLength(100);
  });

  it('hasControlCharacter repère les caractères sous 0x20 et DEL', () => {
    for (const bad of [
      'a\tb',
      'a\nb',
      'a\rb',
      'a\u0000b',
      'a\u001fb',
      'a\u007fb',
    ])
      expect(hasControlCharacter(bad)).toBe(true);
    for (const ok of ['', 'Charte du club', 'Fiche n°1 « été »', 'a\u00a0b'])
      expect(hasControlCharacter(ok)).toBe(false);
  });

  it('documentExtensionOf lit l’extension en minuscules', () => {
    expect(documentExtensionOf('Bulletin.PDF')).toBe('pdf');
    expect(documentExtensionOf('a.b.docx')).toBe('docx');
    for (const bad of ['notes.txt', 'pdf', '.pdf', 'a.'])
      expect(documentExtensionOf(bad)).toBeNull();
  });

  it('documentErrorKind retire le préfixe du domaine', () => {
    expect(documentErrorKind('REGISTRATION_DOCUMENT_NAME_TAKEN')).toBe(
      'DOCUMENT_NAME_TAKEN',
    );
    expect(documentErrorKind('PARTNERSHIP_STORAGE_UNAVAILABLE')).toBe(
      'STORAGE_UNAVAILABLE',
    );
    expect(documentErrorKind('REGISTRATION_NOT_CONFIGURED')).toBeNull();
    expect(documentErrorKind(undefined)).toBeNull();
  });

  it('chaque code de document des deux domaines a un documentErrorKind non nul', () => {
    for (const codes of [REGISTRATION_ERROR_CODES, PARTNERSHIP_ERROR_CODES]) {
      const record: Record<string, string> = codes;
      for (const kind of DOCUMENT_ERROR_KINDS) {
        expect(record[kind]).toBeDefined();
        expect(documentErrorKind(record[kind])).toBe(kind);
      }
    }
  });

  it.each([
    [1, '1 ko'],
    [289_000, '289 ko'],
    [1_500_000, '1,5 Mo'],
  ])('formatFileSize : %i octets donnent « %s »', (bytes, size) => {
    expect(formatFileSize(bytes)).toBe(size);
  });

  it('documentMeta : type en capitales, taille en ko puis Mo', () => {
    const doc = (extension: 'pdf' | 'zip', sizeBytes: number) => ({
      fileName: 'x',
      label: 'x',
      extension,
      sizeBytes,
    });
    expect(documentMeta(doc('pdf', 289_346))).toBe('PDF · 289 ko');
    expect(documentMeta(doc('pdf', 12))).toBe('PDF · 1 ko');
    expect(documentMeta(doc('zip', 1_528_043))).toBe('ZIP · 1,5 Mo');
  });

  it('documentMeta : les bornes de 1 ko et 1 Mo n’affichent jamais 1000 ko', () => {
    const doc = (sizeBytes: number) => ({
      fileName: 'x',
      label: 'x',
      extension: 'pdf' as const,
      sizeBytes,
    });
    expect(documentMeta(doc(0))).toBe('PDF · 1 ko');
    expect(documentMeta(doc(999_499))).toBe('PDF · 999 ko');
    expect(documentMeta(doc(999_999))).toBe('PDF · 1,0 Mo');
    expect(documentMeta(doc(1_000_000))).toBe('PDF · 1,0 Mo');
  });
});
