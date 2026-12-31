import type { ExpenseTicketFormat } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { byteLimit, deletePrivateObjects } from '../http/private-files';

/** R2 prefix of the tickets; only the `/api/expense-reports*` routes read it. */
export const EXPENSE_TICKETS_PREFIX = 'expense-tickets/';

/** R2 key of a ticket: its id and format only, never the uploaded name. */
export function ticketKey(t: {
  id: string;
  format: ExpenseTicketFormat;
}): string {
  return `${EXPENSE_TICKETS_PREFIX}${t.id}.${t.format}`;
}

/**
 * Deletes ticket objects whose rows are gone or were never stored. A failure
 * leaves orphans that only take bucket space, outside the storage limit: it
 * is logged with their keys, never raised.
 */
export async function deleteTicketObjects(
  bucket: R2Bucket,
  keys: readonly string[],
): Promise<void> {
  await deletePrivateObjects(bucket, keys, 'Notes de frais');
}

const CONTENT_TYPES: Readonly<Record<ExpenseTicketFormat, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

export function ticketContentType(format: ExpenseTicketFormat): string {
  return CONTENT_TYPES[format];
}

/**
 * Total ticket storage allowed, in bytes: the positive integer held by
 * `EXPENSE_TICKETS_MAX_BYTES`, else `0` (an absent or unreadable limit never
 * lets a ticket in).
 */
export function ticketStorageLimit(
  env: Pick<Bindings, 'EXPENSE_TICKETS_MAX_BYTES'>,
): number {
  return byteLimit(env.EXPENSE_TICKETS_MAX_BYTES);
}
