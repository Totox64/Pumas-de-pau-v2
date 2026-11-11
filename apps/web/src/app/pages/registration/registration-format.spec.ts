import { salesEndPhrase } from './registration-format';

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
});
