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
 * A click on the already selected "all" chip deselects it in Material; put
 * the selection back, so "Tous" stays selected (and announced as such)
 * whenever no filter is active.
 */
export function keepAllChipSelected(
  event: MatChipListboxChange,
  current: unknown,
): void {
  if (event.value === undefined && current === null) {
    event.source.value = ALL_CHIP;
  }
}
