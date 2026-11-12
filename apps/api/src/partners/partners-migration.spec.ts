import { readFileSync } from 'node:fs';

/** Migration 0016 creates `partners` and seeds the six current partners (DT-058). */
const MIGRATION = readFileSync(
  new URL('../../../../migrations/0016_partners.sql', import.meta.url),
  'utf8',
);

const NAMES = [
  'Ville de Pau',
  'Département des Pyrénées-Atlantiques',
  'Office municipal des sports de Pau',
  'Pharmacie Lafayette',
  'Totem',
  'Lisa Richard, ostéopathe',
];
const LOGOS = [
  'ville-de-pau.png',
  'departement-64.svg',
  'oms-pau.jpg',
  'pharmacie-lafayette.png',
  'totem.png',
  'lisa-richard-osteopathe.png',
];
const URLS = [
  'https://www.pau.fr/accueil',
  'https://www.le64.fr/',
  'https://omspau.jimdofree.com/',
  'https://www.pharmacielafayette.com/enseigne/pharmacies/pau',
  'https://www.totem-vision.com',
  'https://www.doctolib.fr/osteopathe/gan/lisa-richard-gan',
];

describe('migration 0016 ↔ table des partenaires', () => {
  it('contraint le groupe à partners ou special', () => {
    expect(MIGRATION).toContain("CHECK (group_key IN ('partners', 'special'))");
  });

  it('reprend les six noms dans l’ordre', () => {
    const indexes = NAMES.map((name) => MIGRATION.indexOf(`'${name}'`));
    expect(indexes.every((i) => i >= 0)).toBe(true);
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
  });

  it('reprend les six fichiers de logo et les six liens', () => {
    for (const logo of LOGOS) expect(MIGRATION).toContain(`'${logo}'`);
    for (const url of URLS) expect(MIGRATION).toContain(`'${url}'`);
  });
});
