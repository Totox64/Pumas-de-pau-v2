import type { StatFamilyTables } from '@pumas/shared-contracts';
import { dataAsOfLabel, dayMonth, familyTabs } from './stats-format';

describe('stats-format', () => {
  it('dataAsOfLabel affiche la date de la copie en heure du club', () => {
    expect(dataAsOfLabel('2026-12-11T13:05:00Z')).toBe(
      'Données du 11/12 à 14:05',
    );
    expect(dataAsOfLabel('2026-07-01T13:05:00Z')).toBe(
      'Données du 01/07 à 15:05',
    );
  });

  it('dayMonth garde le jour et le mois d’une date ISO', () => {
    expect(dayMonth('2026-04-19')).toBe('19/04');
  });

  it('familyTabs liste les familles présentes dans l’ordre du contrat', () => {
    const table = { columns: [], rows: [], totals: null };
    const tables: StatFamilyTables<unknown> = {
      fielding: table,
      batting: table,
    };
    expect(familyTabs(tables)).toEqual([
      { key: 'batting', label: 'Frappe' },
      { key: 'fielding', label: 'Défense' },
    ]);
    expect(familyTabs({})).toEqual([]);
  });
});
