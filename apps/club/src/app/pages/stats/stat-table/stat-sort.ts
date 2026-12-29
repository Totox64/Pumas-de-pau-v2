export type SortDir = 'asc' | 'desc';
export type SortKind = 'text' | 'number';

export interface StatSort {
  readonly column: number;
  readonly dir: SortDir;
}

const DIRECTIONS: Record<SortKind, readonly [SortDir, SortDir]> = {
  number: ['desc', 'asc'],
  text: ['asc', 'desc'],
};

/** Header click: first direction, opposite one, then the original order. */
export function nextSort(
  current: StatSort | null,
  column: number,
  kind: SortKind,
): StatSort | null {
  const [first, second] = DIRECTIONS[kind];
  if (current?.column !== column) return { column, dir: first };
  return current.dir === first ? { column, dir: second } : null;
}

const collator = new Intl.Collator('fr', { sensitivity: 'base' });

function isMissing(key: readonly string[], kind: SortKind): boolean {
  const value = key[0]?.trim() ?? '';
  if (value === '' || value === '-') return true;
  return kind === 'number' && Number.isNaN(Number(value));
}

function compareKeys(
  a: readonly string[],
  b: readonly string[],
  kind: SortKind,
): number {
  if (kind === 'number') return Number(a[0]) - Number(b[0]);
  for (let i = 0; i < a.length; i++) {
    const result = collator.compare(a[i], b[i] ?? '');
    if (result !== 0) return result;
  }
  return 0;
}

/**
 * Sorted copy of the rows, compared by the key `keyOf` gives (part by part).
 * Rows without a value go last in both directions; ties keep their order.
 */
export function sortRows<T>(
  rows: readonly T[],
  keyOf: (row: T) => readonly string[],
  kind: SortKind,
  dir: SortDir,
): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = keyOf(left);
    const b = keyOf(right);
    const missingA = isMissing(a, kind);
    const missingB = isMissing(b, kind);
    if (missingA || missingB) return Number(missingA) - Number(missingB);
    return sign * compareKeys(a, b, kind);
  });
}
