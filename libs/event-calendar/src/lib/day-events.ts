import { dateOf } from '@pumas/shared-contracts';

/** Above this many items, a day shows one fewer followed by "+N". */
const DAY_OVERFLOW_THRESHOLD = 3;

/** Items keyed by start date, input order kept: an item stays on its start day. */
export function groupByDate<T>(
  items: readonly T[],
  startsAtOf: (item: T) => string,
): ReadonlyMap<string, readonly T[]> {
  const byDate = new Map<string, T[]>();
  for (const item of items) {
    const date = dateOf(startsAtOf(item));
    const bucket = byDate.get(date);
    if (bucket) bucket.push(item);
    else byDate.set(date, [item]);
  }
  return byDate;
}

/** What a day cell shows of its items, and how many go into "+N". */
export function visibleInDay<T>(items: readonly T[]): {
  shown: readonly T[];
  more: number;
} {
  if (items.length <= DAY_OVERFLOW_THRESHOLD) {
    return { shown: items, more: 0 };
  }
  const shownCount = DAY_OVERFLOW_THRESHOLD - 1;
  return {
    shown: items.slice(0, shownCount),
    more: items.length - shownCount,
  };
}
