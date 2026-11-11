import {
  documentMeta,
  frameHeight,
  isPageChange,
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

  it('salesEndPhrase annonce la veille pour une fin à minuit pile (heure du club)', () => {
    expect(salesEndPhrase('2027-01-31T23:00:00Z')).toBe(
      "Inscriptions ouvertes jusqu'au dimanche 31 janvier 2027",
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

  it('isPageChange reconnaît le message de changement de page du widget', () => {
    expect(isPageChange({ scrollToTop: true })).toBe(true);
    expect(isPageChange('{"scrollToTop":true}')).toBe(true);
    for (const other of [
      { scrollToTop: false },
      { scrollToTop: 'true' },
      { height: 900 },
      null,
      'abc',
      42,
    ]) {
      expect(isPageChange(other)).toBe(false);
    }
  });
});
