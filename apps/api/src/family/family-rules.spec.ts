import { yearsAgo } from '../testing/family-seed';
import { isEffectiveLink } from './family-rules';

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
