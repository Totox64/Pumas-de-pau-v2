import { describe, expect, it } from 'vitest';
import {
  FOLLOW_URL_MAX_LENGTH,
  LINK_USER_ID_MAX_LENGTH,
  nameKey,
  normalizeNamePart,
  parseFollowChampionship,
  parseLinkSiteRow,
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

describe('parseFollowChampionship', () => {
  it('lit l’adresse collée', () => {
    expect(
      parseFollowChampionship({ url: 'https://ffbs.wbsc.org/fr/events/x' }),
    ).toEqual({ url: 'https://ffbs.wbsc.org/fr/events/x' });
    expect(
      parseFollowChampionship({ url: 'u'.repeat(FOLLOW_URL_MAX_LENGTH) }),
    ).not.toBeNull();
  });

  it.each([
    null,
    'https://ffbs.wbsc.org',
    [],
    {},
    { url: 42 },
    { url: '' },
    { url: 'u'.repeat(2049) },
  ])('refuse %j', (body) => expect(parseFollowChampionship(body)).toBeNull());

  it('borne l’adresse à 2048 caractères', () =>
    expect(FOLLOW_URL_MAX_LENGTH).toBe(2048));
});

describe('parseLinkSiteRow', () => {
  it('lit le compte à relier', () => {
    expect(parseLinkSiteRow({ userId: 'u-1' })).toEqual({ userId: 'u-1' });
    expect(
      parseLinkSiteRow({ userId: 'u'.repeat(LINK_USER_ID_MAX_LENGTH) }),
    ).not.toBeNull();
  });

  it.each([
    null,
    'u-1',
    [],
    {},
    { userId: 7 },
    { userId: '' },
    { userId: 'u'.repeat(65) },
  ])('refuse %j', (body) => expect(parseLinkSiteRow(body)).toBeNull());

  it('borne l’identifiant à 64 caractères', () =>
    expect(LINK_USER_ID_MAX_LENGTH).toBe(64));
});
