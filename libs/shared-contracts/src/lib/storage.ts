/**
 * Storage usage of a private file space against its limit, and its display
 * rules: shared by the expense report tickets (DT-068) and the Kanban files.
 */

export const STORAGE_ALERT_RATIO = 0.8;

export type StorageLevel = 'normal' | 'alert' | 'full';

export interface StorageDto {
  readonly usedBytes: number;
  readonly limitBytes: number;
}

export function storageLevel(
  usedBytes: number,
  limitBytes: number,
): StorageLevel {
  if (limitBytes <= 0 || usedBytes >= limitBytes) return 'full';
  return usedBytes > limitBytes * STORAGE_ALERT_RATIO ? 'alert' : 'normal';
}

/** `1,2 Go` / `8 Go` (1 Go = 10^9 bytes), or whole `Mo` below 1 Go. */
export function formatStorage(bytes: number): string {
  if (bytes >= 1e9) {
    const tenths = Math.round(bytes / 1e8) / 10;
    return `${String(tenths).replace('.', ',')} Go`;
  }
  return `${Math.round(bytes / 1e6)} Mo`;
}
