import { ROLES, type Role } from './auth';

/**
 * Filtre de la liste des comptes : « tous », un rôle, ou « sans-role ».
 * Partagé : le web lit et propose ces filtres, l'API s'en sert pour les liens
 * de notification (DF-009).
 */
export type AccountFilter = 'tous' | Role | 'sans-role';

/**
 * Valeurs acceptées par le chip de filtre (et par `?filtre=` sur `/comptes`),
 * dans l'ordre d'affichage. Le web dérive ses chips de cette liste ; l'API
 * s'appuie sur ces valeurs pour les liens de notification (DF-009).
 */
export const ACCOUNT_FILTERS: readonly AccountFilter[] = [
  'tous',
  ...ROLES,
  'sans-role',
];

/**
 * Garde pure pour une valeur venue de l'URL : inconnue → `false`. Utilisée par
 * le web pour lire `?filtre=` ; les liens produits par l'API (DF-009) y
 * satisfont.
 */
export function isAccountFilter(value: unknown): value is AccountFilter {
  return (
    typeof value === 'string' &&
    (ACCOUNT_FILTERS as readonly string[]).includes(value)
  );
}

/**
 * Nom du paramètre d'URL lu par `/comptes`. Le web le lit, l'API l'écrit dans
 * les liens de notification (DF-009).
 */
export const ACCOUNT_FILTER_QUERY_PARAM = 'filtre';

/**
 * Lien vers la liste des comptes présélectionnée sur un filtre : `/comptes`
 * pour « tous », `/comptes?filtre=<filtre>` sinon. Utilisé par l'API pour les
 * liens de notification (DF-009).
 */
export function accountsUrl(filter: AccountFilter): string {
  return filter === 'tous'
    ? '/comptes'
    : `/comptes?${ACCOUNT_FILTER_QUERY_PARAM}=${filter}`;
}
