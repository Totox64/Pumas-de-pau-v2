import type {
  AccountDto,
  OfficialAccountDto,
  Role,
} from '@pumas/shared-contracts';

export type AccountFilter = 'tous' | Role | 'sans-role';
export type SortKey =
  'lastName' | 'firstName' | 'birthDate' | 'age' | 'licenceNumber';
export type SortDir = 'asc' | 'desc';

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function matchesSearch(a: AccountDto, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return [a.lastName, a.firstName, a.email].some((v) => fold(v).includes(q));
}

export function matchesFilter(a: AccountDto, filter: AccountFilter): boolean {
  switch (filter) {
    case 'tous':
      return true;
    case 'sans-role':
      return a.roles.length === 0;
    default:
      return a.roles.includes(filter);
  }
}

export function sortAccounts(
  list: readonly AccountDto[],
  key: SortKey,
  dir: SortDir,
): AccountDto[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...list].sort((x, y) => {
    const vx = x[key];
    const vy = y[key];
    if (vx === null && vy === null) return 0;
    if (vx === null) return 1;
    if (vy === null) return -1;
    const cmp =
      typeof vx === 'number' && typeof vy === 'number'
        ? vx - vy
        : String(vx).localeCompare(String(vy), 'fr');
    return cmp * sign || x.lastName.localeCompare(y.lastName, 'fr');
  });
}

export function countSansRole(list: readonly AccountDto[]): number {
  return list.filter((a) => a.roles.length === 0).length;
}

export type OfficialSortKey = 'lastName' | 'firstName';

/** Recherche du périmètre officiel-admin (`OfficialAccountDto`, sans naissance ni licence). */
export function matchesOfficialSearch(
  a: OfficialAccountDto,
  query: string,
): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return [a.lastName, a.firstName, a.email].some((v) => fold(v).includes(q));
}

export function sortOfficials(
  list: readonly OfficialAccountDto[],
  key: OfficialSortKey,
  dir: SortDir,
): OfficialAccountDto[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...list].sort(
    (x, y) =>
      x[key].localeCompare(y[key], 'fr') * sign ||
      x.lastName.localeCompare(y.lastName, 'fr') ||
      x.firstName.localeCompare(y.firstName, 'fr'),
  );
}
