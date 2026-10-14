import type { MatChipListboxChange } from '@angular/material/chips';

/**
 * Value of the "Tous" / "Toutes" chip of a single-choice filter listbox.
 * `mat-chip-listbox` treats a `null` value as "nothing selected", so the
 * "no filter" chip needs a real value to show as selected.
 */
export const ALL_CHIP = 'all';

/**
 * Filter value carried by a listbox `change` event: the "all" chip and a
 * deselected chip (`undefined`) both mean "no filter".
 */
export function fromChip<T>(value: T | typeof ALL_CHIP | undefined): T | null {
  return value === undefined || value === ALL_CHIP ? null : (value as T);
}

/**
 * A click on the already selected chip of a single-choice listbox deselects
 * it in Material; put `selected` back, for a listbox that must always keep a
 * chip selected (e.g. a sort key). Returns `true` when the selection was put
 * back (the event then carries no change).
 */
export function keepChipSelected(
  event: MatChipListboxChange,
  selected: unknown,
): boolean {
  if (event.value !== undefined) return false;
  event.source.value = selected;
  return true;
}

/**
 * `keepChipSelected` for the "all" chip of a filter: "Tous" stays selected
 * (and announced as such) whenever no filter is active, while deselecting an
 * active filter still returns to "no filter". `allValue` is the value of the
 * screen's "all" chip: `ALL_CHIP` when the state codes "no filter" as `null`
 * (paired with `fromChip`), or a contract value such as the accounts filter
 * `'tous'`.
 */
export function keepAllChipSelected(
  event: MatChipListboxChange,
  allActive: boolean,
  allValue: unknown = ALL_CHIP,
): boolean {
  return allActive && keepChipSelected(event, allValue);
}
