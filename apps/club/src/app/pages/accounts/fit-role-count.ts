/**
 * Widths measured on screen for one line of role chips (accounts page). The
 * component only measures (jsdom has no layout); `fitRoleCount` decides.
 */
export interface RoleFitWidths {
  /** Widths of the role chips, in display order. */
  readonly chips: readonly number[];
  /** Width of the "+N" chip. */
  readonly more: number;
  /** Width available for the whole line. */
  readonly available: number;
  /** Gap between two chips. */
  readonly gap: number;
}

/**
 * Number of role chips shown on a single line:
 * - all of them when they fit together, without the "+N" chip;
 * - otherwise the largest number, in order, that fits **with** the "+N"
 *   chip summarizing the others;
 * - never fewer than one: the first role is always shown, even when it does
 *   not fit with the "+N" chip (0 only when there is no role).
 */
export function fitRoleCount({
  chips,
  more,
  available,
  gap,
}: RoleFitWidths): number {
  const lineWidth = (count: number) =>
    chips.slice(0, count).reduce((sum, width) => sum + width, 0) +
    gap * Math.max(count - 1, 0);
  if (lineWidth(chips.length) <= available) return chips.length;
  for (let count = chips.length - 1; count > 1; count--) {
    if (lineWidth(count) + gap + more <= available) return count;
  }
  return 1;
}
