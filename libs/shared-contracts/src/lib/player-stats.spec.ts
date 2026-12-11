import { describe, expect, it } from 'vitest';
import {
  nameKey,
  normalizeNamePart,
  STAT_FAMILIES,
  STAT_FAMILY_LABELS,
} from './player-stats';

describe('normalizeNamePart', () => {
  it('ignore casse, accents, tirets et espaces', () => {
    expect(normalizeNamePart('  Éloi-Jean ')).toBe('eloijean');
    expect(normalizeNamePart('ETXEBERRÍA')).toBe('etxeberria');
    expect(normalizeNamePart("D'Artagnan")).toBe("d'artagnan");
  });
});

describe('nameKey', () => {
  it('compose la clé nom puis prénom', () => {
    expect(nameKey('Peio', 'Lasserre')).toBe('lasserre|peio');
    expect(nameKey('Mikel', 'Etche Berry')).toBe(
      nameKey('mikel', 'Etche-berry'),
    );
  });
});

describe('STAT_FAMILIES', () => {
  it('expose les familles dans l’ordre Frappe, Lancer, Défense', () => {
    expect(STAT_FAMILIES.map((f) => STAT_FAMILY_LABELS[f])).toEqual([
      'Frappe',
      'Lancer',
      'Défense',
    ]);
  });
});
