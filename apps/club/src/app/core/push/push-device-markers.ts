/** Device-level markers (localStorage) driving the push activation at login
 * and startup. */
export const AUTO_PROMPT_OFFERED_KEY = 'notifications.proposition-auto';
export const MANUALLY_DISABLED_KEY = 'notifications.desactive-manuellement';

function readMarker(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false; // Storage unavailable (private mode, blocked): no marker.
  }
}

function writeMarker(key: string, value: boolean): void {
  try {
    if (value) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {
    // Storage unavailable: the marker is best effort.
  }
}

/** The automatic permission prompt was already offered on this device. */
export function wasAutoPromptOffered(): boolean {
  return readMarker(AUTO_PROMPT_OFFERED_KEY);
}

export function markAutoPromptOffered(): void {
  writeMarker(AUTO_PROMPT_OFFERED_KEY, true);
}

/** The user disabled notifications on purpose on this device. */
export function isManuallyDisabled(): boolean {
  return readMarker(MANUALLY_DISABLED_KEY);
}

/** true → setItem(KEY, '1') ; false → removeItem(KEY). */
export function setManuallyDisabled(disabled: boolean): void {
  writeMarker(MANUALLY_DISABLED_KEY, disabled);
}
