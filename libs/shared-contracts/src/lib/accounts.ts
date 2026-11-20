import { ROLES, type AccountDto, type Role } from './auth';
import { MINOR_AGE_THRESHOLD } from './birth-date';

/**
 * Accounts list filter: "tous" (all), a role, "sans-role" (no role), or
 * "mot-de-passe-oublie" (pending password reset request).
 * Shared: the web app reads and offers these filters, the API uses them for
 * notification links (DF-009).
 */
export type AccountFilter = 'tous' | Role | 'sans-role' | 'mot-de-passe-oublie';

/**
 * Values accepted by the filter chip (and by `?filtre=` on `/comptes`), in
 * display order. The web app derives its chips from this list; the API relies
 * on these values for notification links (DF-009).
 */
export const ACCOUNT_FILTERS: readonly AccountFilter[] = [
  'tous',
  ...ROLES,
  'sans-role',
  'mot-de-passe-oublie',
];

/**
 * Pure guard for a value coming from the URL: unknown → `false`. Used by the
 * web app to read `?filtre=`; the links produced by the API (DF-009) satisfy
 * it.
 */
export function isAccountFilter(value: unknown): value is AccountFilter {
  return (
    typeof value === 'string' &&
    (ACCOUNT_FILTERS as readonly string[]).includes(value)
  );
}

/**
 * Name of the URL parameter read by `/comptes`. The web app reads it, the API
 * writes it into notification links (DF-009).
 */
export const ACCOUNT_FILTER_QUERY_PARAM = 'filtre';

/**
 * Link to the accounts list preselected on a filter: `/comptes` for "tous",
 * `/comptes?filtre=<filter>` otherwise. Used by the API for notification
 * links (DF-009).
 */
export function accountsUrl(filter: AccountFilter): string {
  return filter === 'tous'
    ? '/comptes'
    : `/comptes?${ACCOUNT_FILTER_QUERY_PARAM}=${filter}`;
}

/**
 * A minor with no parent: the accounts page flags it (DF-021). Adults and
 * linked minors are not.
 */
export function isUnlinkedMinor(
  account: Pick<AccountDto, 'age' | 'parentIds'>,
): boolean {
  return account.age < MINOR_AGE_THRESHOLD && account.parentIds.length === 0;
}
