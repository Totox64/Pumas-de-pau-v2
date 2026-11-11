import { DEFAULT_PARTNER_GROUPS } from './partners.data';

describe('partenaires', () => {
  it('les groupes sont Nos partenaires puis Les mentions spéciales', () => {
    expect(DEFAULT_PARTNER_GROUPS.map((g) => g.title)).toEqual([
      'Nos partenaires',
      'Les mentions spéciales',
    ]);
  });

  it('les six partenaires sont dans l’ordre d’affichage', () => {
    expect(
      DEFAULT_PARTNER_GROUPS.flatMap((g) => g.partners.map((p) => p.name)),
    ).toEqual([
      'Ville de Pau',
      'Département des Pyrénées-Atlantiques',
      'Office municipal des sports de Pau',
      'Pharmacie Lafayette',
      'Totem',
      'Lisa Richard, ostéopathe',
    ]);
  });

  it('chaque partenaire a un lien https, un logo du site et une taille entière positive', () => {
    for (const p of DEFAULT_PARTNER_GROUPS.flatMap((g) => g.partners)) {
      expect(p.url, p.name).toMatch(/^https:\/\//);
      expect(p.logo, p.name).toMatch(/^\/brand\/partners\//);
      expect(Number.isInteger(p.width) && p.width > 0, p.name).toBe(true);
      expect(Number.isInteger(p.height) && p.height > 0, p.name).toBe(true);
    }
  });
});
