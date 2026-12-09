import { yearsAgo } from '../testing/family-seed';
import { isEffectiveLink, parentsByChild } from './family-rules';

describe('isEffectiveLink (lien effectif)', () => {
  it('est vrai pour un mineur avec accès', () => {
    expect(isEffectiveLink({ birthDate: yearsAgo(13), email: 'a@x.fr' })).toBe(
      true,
    );
  });

  it('est vrai pour un mineur sans accès', () => {
    expect(isEffectiveLink({ birthDate: yearsAgo(13), email: null })).toBe(
      true,
    );
  });

  it('est vrai pour un majeur sans accès', () => {
    expect(isEffectiveLink({ birthDate: yearsAgo(30), email: null })).toBe(
      true,
    );
  });

  it('est faux pour un majeur avec accès', () => {
    expect(isEffectiveLink({ birthDate: yearsAgo(30), email: 'a@x.fr' })).toBe(
      false,
    );
  });

  it('traite un enfant né il y a exactement 18 ans comme majeur', () => {
    expect(isEffectiveLink({ birthDate: yearsAgo(18), email: 'a@x.fr' })).toBe(
      false,
    );
  });

  it('traite un enfant à un jour de ses 18 ans comme mineur', () => {
    expect(
      isEffectiveLink({ birthDate: yearsAgo(18, 1), email: 'a@x.fr' }),
    ).toBe(true);
  });
});

describe('parentsByChild', () => {
  const users = new Map(['p1', 'p2', 'p3'].map((id) => [id, { id }] as const));

  it('regroupe les parents de chaque enfant dans l’ordre des liens', () => {
    const map = parentsByChild(
      [
        { childId: 'a', parentId: 'p2' },
        { childId: 'b', parentId: 'p3' },
        { childId: 'a', parentId: 'p1' },
      ],
      users,
    );
    expect(map.get('a')).toEqual([{ id: 'p2' }, { id: 'p1' }]);
    expect(map.get('b')).toEqual([{ id: 'p3' }]);
  });

  it('ignore un parent introuvable et ne crée aucune entrée sans lien', () => {
    const map = parentsByChild([{ childId: 'a', parentId: 'unknown' }], users);
    expect(map.get('a')).toBeUndefined();
    expect(map.size).toBe(0);
  });
});
