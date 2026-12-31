/** Shared by the features that keep private files in R2. */

/** R2 refuses a bulk delete above this many keys. */
const DELETE_BATCH = 1000;

/**
 * Deletes objects whose rows are gone, are about to go, or were never stored.
 * A failure is logged with `label` and the keys, never raised: `false` tells
 * the caller that objects may remain.
 */
export async function deletePrivateObjects(
  bucket: R2Bucket,
  keys: readonly string[],
  label: string,
): Promise<boolean> {
  for (let start = 0; start < keys.length; start += DELETE_BATCH) {
    try {
      await bucket.delete(keys.slice(start, start + DELETE_BATCH));
    } catch (cause) {
      console.error(`${label} : objets R2 orphelins`, keys.slice(start), cause);
      return false;
    }
  }
  return true;
}

/**
 * A storage limit in bytes read from a variable: a positive integer, else `0`
 * (an absent or unreadable limit never lets a file in).
 */
export function byteLimit(raw: string | undefined): number {
  const text = raw?.trim() ?? '';
  if (!/^\d+$/.test(text)) return 0;
  const limit = Number(text);
  return Number.isSafeInteger(limit) ? limit : 0;
}
