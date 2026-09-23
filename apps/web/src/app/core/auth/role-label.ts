import type { Role } from '@pumas/shared-contracts';

/** Libellés d'interface des rôles (DT-032) — source unique côté web. */
export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  joueur: 'Joueur',
  coach: 'Coach',
  officiel: 'Officiel',
  'officiel-admin': 'Admin officiels',
  'bureau-admin': 'Bureau',
};

/**
 * Ordre d'affichage des badges de rôle (shell). Convention de présentation
 * uniquement : les rôles restent indépendants, sans hiérarchie (DT-032).
 */
export const ROLE_DISPLAY_ORDER: readonly Role[] = [
  'bureau-admin',
  'officiel-admin',
  'coach',
  'officiel',
  'joueur',
];

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role];
}

/** Libellés des rôles portés, dans l'ordre d'affichage. */
export function orderedRoleLabels(roles: readonly Role[]): string[] {
  return ROLE_DISPLAY_ORDER.filter((role) => roles.includes(role)).map(
    roleLabel,
  );
}
