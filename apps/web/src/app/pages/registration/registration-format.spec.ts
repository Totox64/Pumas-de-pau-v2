import {
  documentHref,
  documentMeta,
  frameHeight,
  salesEndPhrase,
} from './registration-format';

describe('formats de la page Inscription', () => {
  it('salesEndPhrase formate à l’heure du club', () => {
    expect(salesEndPhrase('2027-01-31T22:00:00Z')).toBe(
      "Inscriptions ouvertes jusqu'au dimanche 31 janvier 2027",
    );
    expect(salesEndPhrase('2027-01-31T23:30:00Z')).toBe(
      "Inscriptions ouvertes jusqu'au lundi 1er février 2027",
    );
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

  it('documentHref encode le nom de fichier', () => {
    expect(documentHref("Fiche d'adhésion 100% #2.pdf")).toBe(
      "/api/public/registration/documents/Fiche%20d'adh%C3%A9sion%20100%25%20%232.pdf",
    );
  });

  it('frameHeight ignore les hauteurs inutilisables et plafonne les valeurs démesurées', () => {
    expect(frameHeight({ height: 912.4 })).toBe(913);
    expect(frameHeight('{"height":900}')).toBe(900);
    expect(frameHeight({ height: 1e9 })).toBe(20_000);
    for (const bad of [
      { height: 0 },
      { height: -5 },
      { height: NaN },
      { height: 'abc' },
      null,
      'abc',
      42,
      {},
    ]) {
      expect(frameHeight(bad)).toBeNull();
    }
  });
});
