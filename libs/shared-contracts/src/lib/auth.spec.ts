import {
  AUTH_ERROR_CODES,
  MIN_PASSWORD_LENGTH,
  ROLES,
  hasRole,
  isRole,
  validEmail,
} from './auth';

describe('validEmail et mot de passe', () => {
  it('validEmail trim + minuscules, refuse sans @', () => {
    expect(validEmail(' Foo@X.fr ')).toBe('foo@x.fr');
    expect(validEmail('foo')).toBeNull();
    expect(validEmail('  ')).toBeNull();
    expect(validEmail(42)).toBeNull();
  });

  it('expose la longueur minimale du mot de passe et les nouveaux codes', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD).toBe(
      'INVALID_CURRENT_PASSWORD',
    );
    expect(AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN).toBe(
      'MINOR_TO_ADULT_FORBIDDEN',
    );
  });
});

describe('rôles cumulables (DF-001 révisée)', () => {
  it('expose exactement six rôles attribuables', () => {
    expect(ROLES).toEqual([
      'coach',
      'officiel',
      'officiel-admin',
      'bureau-admin',
      'joueur',
      'parent',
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
    expect(hasRole(['coach', 'officiel'], 'coach')).toBe(true);
    expect(hasRole([], 'coach')).toBe(false);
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
