import type {
  DiplomaCode,
  DiplomaValidity,
  OverviewDiplomaDto,
  OverviewPersonDto,
} from '@pumas/shared-contracts';

/**
 * Filters of the Officials table, applied per person × diploma row: under an
 * active filter, a person left without any matching row is hidden.
 * `null` / empty = no filter.
 */
export interface OfficialsFilters {
  readonly validity: DiplomaValidity | null;
  /** `false` keeps inactive rows only, not the rows without activity (`null`). */
  readonly active: boolean | null;
  /** Any of the selected diplomas. */
  readonly diplomas: readonly DiplomaCode[];
}

export const NO_FILTERS: OfficialsFilters = {
  validity: null,
  active: null,
  diplomas: [],
};

export const VALIDITY_FILTER_ORDER: readonly DiplomaValidity[] = [
  'valid',
  'invalid',
  'missing-date',
];

export function hasActiveFilters(filters: OfficialsFilters): boolean {
  return (
    filters.validity !== null ||
    filters.active !== null ||
    filters.diplomas.length > 0
  );
}

function matches(d: OverviewDiplomaDto, filters: OfficialsFilters): boolean {
  return (
    (filters.validity === null || d.validity === filters.validity) &&
    (filters.active === null || d.active === filters.active) &&
    (filters.diplomas.length === 0 || filters.diplomas.includes(d.code))
  );
}

/**
 * A person of the filtered table: `person` stays the served record, whole
 * (dialogs and person-level tags read it), `diplomas` the rows to display.
 */
export interface FilteredPerson {
  readonly person: OverviewPersonDto;
  readonly diplomas: readonly OverviewDiplomaDto[];
}

/**
 * People with their matching diploma rows, in served order. Without any
 * filter everyone is kept, an official without a diploma included; under a
 * filter, people left without a row are dropped.
 */
export function filterPeople(
  people: readonly OverviewPersonDto[],
  filters: OfficialsFilters,
): readonly FilteredPerson[] {
  const filtered = hasActiveFilters(filters);
  return people
    .map((person) => ({
      person,
      diplomas: person.diplomas.filter((d) => matches(d, filters)),
    }))
    .filter((row) => !filtered || row.diplomas.length > 0);
}
