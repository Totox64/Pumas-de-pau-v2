import type { OverviewPersonDto } from '@pumas/shared-contracts';
import {
  NO_FILTERS,
  filterPeople,
  hasActiveFilters,
} from './officials-filters';

const PEOPLE = [
  {
    id: 'a',
    lastName: 'Martin',
    firstName: 'Léa',
    diplomas: [
      { code: 'AF1', active: true, validity: 'valid' },
      { code: 'SF1', active: false, validity: 'invalid' },
    ],
  },
  {
    id: 'b',
    lastName: 'Durand',
    firstName: 'Paul',
    diplomas: [
      { code: 'EF1', active: null, validity: 'missing-date' },
      { code: 'AF1', active: false, validity: 'valid' },
    ],
  },
] as unknown as readonly OverviewPersonDto[];

const codes = (rows: ReturnType<typeof filterPeople>) =>
  rows.map((r) => `${r.person.id}:${r.diplomas.map((d) => d.code).join(',')}`);

const NO_DIPLOMA: OverviewPersonDto = {
  id: 'c',
  lastName: 'Lasserre',
  firstName: 'Marc',
  isOfficial: true,
  diplomas: [],
};

describe('filterPeople', () => {
  it('sans filtre, garde une personne sans diplôme ; masquée sous filtre', () => {
    expect(codes(filterPeople([...PEOPLE, NO_DIPLOMA], NO_FILTERS))).toEqual([
      'a:AF1,SF1',
      'b:EF1,AF1',
      'c:',
    ]);
    expect(
      codes(
        filterPeople([...PEOPLE, NO_DIPLOMA], { ...NO_FILTERS, active: false }),
      ),
    ).toEqual(['a:SF1', 'b:AF1']);
  });

  it('sans filtre : toutes les lignes, chaque personne servie intacte', () => {
    const rows = filterPeople(PEOPLE, NO_FILTERS);
    expect(codes(rows)).toEqual(['a:AF1,SF1', 'b:EF1,AF1']);
    expect(rows[0].person).toBe(PEOPLE[0]);
  });

  it('filtré : la personne reste la donnée servie complète', () => {
    const [row] = filterPeople(PEOPLE, { ...NO_FILTERS, validity: 'invalid' });
    expect(row.person).toBe(PEOPLE[0]);
    expect(row.person.diplomas).toHaveLength(2);
  });

  it('validité : ne garde que les lignes du statut, retire les personnes vides', () => {
    expect(
      codes(filterPeople(PEOPLE, { ...NO_FILTERS, validity: 'invalid' })),
    ).toEqual(['a:SF1']);
    expect(
      codes(filterPeople(PEOPLE, { ...NO_FILTERS, validity: 'missing-date' })),
    ).toEqual(['b:EF1']);
  });

  it('actif : Inactif exclut les diplômes sans poste (actif non applicable)', () => {
    expect(
      codes(filterPeople(PEOPLE, { ...NO_FILTERS, active: true })),
    ).toEqual(['a:AF1']);
    expect(
      codes(filterPeople(PEOPLE, { ...NO_FILTERS, active: false })),
    ).toEqual(['a:SF1', 'b:AF1']);
  });

  it('diplômes : sélection multiple, en OU', () => {
    expect(
      codes(filterPeople(PEOPLE, { ...NO_FILTERS, diplomas: ['SF1', 'EF1'] })),
    ).toEqual(['a:SF1', 'b:EF1']);
  });

  it('filtres combinés en ET', () => {
    expect(
      codes(
        filterPeople(PEOPLE, {
          validity: 'valid',
          active: false,
          diplomas: ['AF1'],
        }),
      ),
    ).toEqual(['b:AF1']);
  });
});

describe('hasActiveFilters', () => {
  it('faux sans filtre, vrai dès un critère', () => {
    expect(hasActiveFilters(NO_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...NO_FILTERS, active: false })).toBe(true);
    expect(hasActiveFilters({ ...NO_FILTERS, diplomas: ['AI'] })).toBe(true);
  });
});
