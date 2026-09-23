import { ROLES } from '@pumas/shared-contracts';
import {
  ROLE_DISPLAY_ORDER,
  ROLE_LABELS,
  orderedRoleLabels,
  roleLabel,
} from './role-label';

describe('role-label', () => {
  it('libelle chaque rôle', () => {
    expect(roleLabel('joueur')).toBe('Joueur');
    expect(roleLabel('coach')).toBe('Coach');
    expect(roleLabel('officiel')).toBe('Officiel');
    expect(roleLabel('officiel-admin')).toBe('Admin officiels');
    expect(roleLabel('bureau-admin')).toBe('Bureau');
  });

  it('couvre exactement les rôles du contrat partagé', () => {
    expect(Object.keys(ROLE_LABELS).sort()).toEqual([...ROLES].sort());
    expect([...ROLE_DISPLAY_ORDER].sort()).toEqual([...ROLES].sort());
  });

  it('ordonne les libellés Bureau · Admin officiels · Coach · Officiel · Joueur quel que soit l’ordre reçu', () => {
    expect(
      orderedRoleLabels([
        'joueur',
        'officiel',
        'coach',
        'officiel-admin',
        'bureau-admin',
      ]),
    ).toEqual(['Bureau', 'Admin officiels', 'Coach', 'Officiel', 'Joueur']);
  });

  it('ne renvoie que les rôles portés, et rien sans rôle', () => {
    expect(orderedRoleLabels(['coach'])).toEqual(['Coach']);
    expect(orderedRoleLabels([])).toEqual([]);
  });
});
