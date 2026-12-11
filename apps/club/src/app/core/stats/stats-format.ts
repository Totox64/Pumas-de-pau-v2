import {
  STAT_FAMILIES,
  STAT_FAMILY_LABELS,
  clubNow,
  type StatFamilyTables,
} from '@pumas/shared-contracts';
import type { TabItem } from '../../shared/tabs/tab-bar';

/** « Données du 11/12 à 14:05 », the copy date in club time. */
export function dataAsOfLabel(iso: string): string {
  const local = clubNow(new Date(iso));
  return `Données du ${local.slice(8, 10)}/${local.slice(5, 7)} à ${local.slice(11, 16)}`;
}

/** `YYYY-MM-DD` → `DD/MM`. */
export function dayMonth(isoDate: string): string {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
}

/** One tab per family present, in the contract order. */
export function familyTabs(tables: StatFamilyTables<unknown>): TabItem[] {
  return STAT_FAMILIES.filter((family) => tables[family] !== undefined).map(
    (family) => ({ key: family, label: STAT_FAMILY_LABELS[family] }),
  );
}
