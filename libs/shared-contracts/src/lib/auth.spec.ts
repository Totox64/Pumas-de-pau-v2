import {
  CIRCLES,
  ASSIGNABLE_CIRCLES,
  CIRCLE_RANK,
  isCircle,
  isAssignableCircle,
  hasCircle,
  AUTH_ERROR_CODES,
} from './auth';

describe('contrat des 4 cercles', () => {
  it('expose les 4 cercles de DF-001 dans l’ordre hiérarchique', () => {
    expect(CIRCLES).toEqual([
      'public',
      'membre-joueur',
      'coach-staff',
      'bureau-admin',
    ]);
  });

  it('n’autorise l’attribution que des 3 cercles connectés (jamais public)', () => {
    expect(ASSIGNABLE_CIRCLES).toEqual([
      'membre-joueur',
      'coach-staff',
      'bureau-admin',
    ]);
    expect(isAssignableCircle('public')).toBe(false);
    expect(isAssignableCircle('coach-staff')).toBe(true);
    expect(isAssignableCircle('root')).toBe(false);
  });

  it('classe les cercles par rang croissant de privilège', () => {
    expect(CIRCLE_RANK['public']).toBe(0);
    expect(CIRCLE_RANK['membre-joueur']).toBe(1);
    expect(CIRCLE_RANK['coach-staff']).toBe(2);
    expect(CIRCLE_RANK['bureau-admin']).toBe(3);
  });

  it('reconnaît un cercle valide', () => {
    expect(isCircle('bureau-admin')).toBe(true);
    expect(isCircle('inconnu')).toBe(false);
  });

  describe('hasCircle (un cercle supérieur satisfait une exigence inférieure)', () => {
    it('accorde l’accès quand le rang de l’utilisateur atteint le minimum requis', () => {
      expect(hasCircle('bureau-admin', 'coach-staff')).toBe(true);
      expect(hasCircle('coach-staff', 'coach-staff')).toBe(true);
    });

    it('refuse quand le rang de l’utilisateur est en dessous du minimum requis', () => {
      expect(hasCircle('coach-staff', 'bureau-admin')).toBe(false);
      expect(hasCircle('public', 'membre-joueur')).toBe(false);
    });
  });

  it('expose des codes d’erreur d’auth stables pour le front', () => {
    expect(AUTH_ERROR_CODES.INVALID_CREDENTIALS).toBe('INVALID_CREDENTIALS');
    expect(AUTH_ERROR_CODES.EMAIL_ALREADY_USED).toBe('EMAIL_ALREADY_USED');
    expect(AUTH_ERROR_CODES.UNAUTHENTICATED).toBe('UNAUTHENTICATED');
    expect(AUTH_ERROR_CODES.FORBIDDEN).toBe('FORBIDDEN');
    expect(AUTH_ERROR_CODES.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
    expect(AUTH_ERROR_CODES.USER_NOT_FOUND).toBe('USER_NOT_FOUND');
    expect(AUTH_ERROR_CODES.INVALID_ROLE).toBe('INVALID_ROLE');
  });
});
