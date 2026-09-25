import { AUTH_ERROR_CODES, ROLES, hasRole, isRole } from './auth';

describe('rôles cumulables (DF-001 révisée)', () => {
  it('expose exactement cinq rôles attribuables', () => {
    expect(ROLES).toEqual([
      'joueur',
      'coach',
      'officiel',
      'officiel-admin',
      'bureau-admin',
    ]);
  });

  it('isRole reconnaît un rôle et rejette le reste', () => {
    expect(isRole('coach')).toBe(true);
    expect(isRole('bureau-admin')).toBe(true);
    expect(isRole('coach-staff')).toBe(false);
    expect(isRole('public')).toBe(false);
    expect(isRole(42)).toBe(false);
  });

  it('hasRole est une appartenance simple, sans hiérarchie', () => {
    expect(hasRole(['bureau-admin'], 'bureau-admin')).toBe(true);
    expect(hasRole(['bureau-admin'], 'coach')).toBe(false);
    expect(hasRole(['coach', 'joueur'], 'coach')).toBe(true);
    expect(hasRole([], 'joueur')).toBe(false);
  });

  it('publie les codes d’erreur des comptes', () => {
    expect(AUTH_ERROR_CODES.LICENCE_ALREADY_USED).toBe('LICENCE_ALREADY_USED');
    expect(AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN).toBe(
      'SELF_DEMOTION_FORBIDDEN',
    );
    expect(AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN).toBe('LAST_ADMIN_FORBIDDEN');
    expect(AUTH_ERROR_CODES.NOT_FOUND).toBe('NOT_FOUND');
    expect(AUTH_ERROR_CODES).not.toHaveProperty('INVALID_ROLE');
  });
});
