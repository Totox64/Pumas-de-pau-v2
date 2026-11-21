import type { Role } from '@pumas/shared-contracts';

/** UI labels of the roles (DT-032) — single source on the web side. */
export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  coach: 'Coach',
  officiel: 'Officiel',
  'officiel-admin': 'Admin officiels',
  'bureau-admin': 'Bureau',
  joueur: 'Joueur',
};

/**
 * Display order of the role badges (shell). Presentation convention only:
 * roles stay independent, without hierarchy (DT-032).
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

/** Labels of the held roles, in display order. */
export function orderedRoleLabels(roles: readonly Role[]): string[] {
  return ROLE_DISPLAY_ORDER.filter((role) => roles.includes(role)).map(
    roleLabel,
  );
}
