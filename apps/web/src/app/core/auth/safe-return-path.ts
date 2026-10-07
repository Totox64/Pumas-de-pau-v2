/**
 * Validates the `retour` query param used to come back to the requested page
 * after login. Anti open-redirect and anti-loop: returns `value` only when it
 * is a safe internal path, `'/'` otherwise. A safe path starts with a single
 * `/` (no `//`, no `/\`), has no control character, and does not target
 * `/login` or `/register` (which would loop). The Angular router never leaves
 * the origin, but anything that is not an internal path is refused anyway
 * (defense in depth; UX only, DT-006).
 */
export function safeReturnPath(value: string | null): string {
  if (!value || !value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.startsWith('/\\')) return '/';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return '/';
  if (/^\/(login|register)(?:$|[?/])/.test(value)) return '/';
  return value;
}
