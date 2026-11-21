import { salesEndLabel } from './sales-end';

describe('salesEndLabel', () => {
  it('annonce la fin des ventes en toutes lettres, sans heure', () => {
    expect(salesEndLabel('2026-11-29T22:59:00.000Z')).toBe(
      "Commandes ouvertes jusqu'au dimanche 29 novembre 2026",
    );
  });

  it('prend la date du club, pas la date UTC', () => {
    expect(salesEndLabel('2026-11-29T23:30:00.000Z')).toBe(
      "Commandes ouvertes jusqu'au lundi 30 novembre 2026",
    );
  });

  it('annonce la veille pour une fin à minuit pile, heure du club', () => {
    expect(salesEndLabel('2026-11-30T00:00:00+01:00')).toBe(
      "Commandes ouvertes jusqu'au dimanche 29 novembre 2026",
    );
  });

  it('écrit « 1er » le premier du mois', () => {
    expect(salesEndLabel('2026-12-01T18:00:00+01:00')).toBe(
      "Commandes ouvertes jusqu'au mardi 1er décembre 2026",
    );
  });

  it('ne dit rien sans date de fin des ventes', () => {
    expect(salesEndLabel(undefined)).toBeNull();
  });

  it('ne dit rien pour une date illisible', () => {
    expect(salesEndLabel('bientôt')).toBeNull();
  });
});
