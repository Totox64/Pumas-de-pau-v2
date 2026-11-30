import type { Bindings } from '../bindings';

/**
 * Total ticket storage allowed, in bytes: the positive integer held by
 * `EXPENSE_TICKETS_MAX_BYTES`, else `0` (an absent or unreadable limit never
 * lets a ticket in).
 */
export function ticketStorageLimit(
  env: Pick<Bindings, 'EXPENSE_TICKETS_MAX_BYTES'>,
): number {
  const raw = env.EXPENSE_TICKETS_MAX_BYTES?.trim() ?? '';
  if (!/^\d+$/.test(raw)) return 0;
  const limit = Number(raw);
  return Number.isSafeInteger(limit) ? limit : 0;
}
