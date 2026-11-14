import { vi } from 'vitest';

/**
 * Test helper: waits for the snack-bar to render, then returns the button
 * with the given label (text or `aria-label`). Never imported by app code.
 */
export function snackButton(name: string): Promise<HTMLButtonElement> {
  return vi.waitFor(() => {
    const found = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        'mat-snack-bar-container button',
      ),
    ).find(
      (candidate) =>
        candidate.textContent?.trim() === name ||
        candidate.getAttribute('aria-label') === name,
    );
    if (!found) throw new Error(`Button not found: ${name}`);
    return found;
  });
}
