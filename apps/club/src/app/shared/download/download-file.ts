/** Delay before releasing the blob URL: some browsers still read the blob
 * after `click()`. */
const REVOKE_DELAY_MS = 10_000;

/**
 * Saves a file built in the browser: a temporary link to the blob, clicked,
 * its URL released later.
 */
export function downloadFile(
  document: Document,
  fileName: string,
  blob: Blob,
): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
