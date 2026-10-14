import type { Router, UrlTree } from '@angular/router';

/** Query param carrying the page to come back to after login. */
export const RETURN_QUERY_PARAM = 'retour';

/**
 * Redirect to `/login` for an unauthenticated visit of `url`:
 * `/login?retour=<url>`, or plain `/login` for `/` (already the default
 * return value).
 */
export function loginRedirect(router: Router, url: string): UrlTree {
  return router.createUrlTree(
    ['/login'],
    url === '/' ? {} : { queryParams: { [RETURN_QUERY_PARAM]: url } },
  );
}

// Control characters (C0, DEL, C1, U+2028/U+2029) are exactly what is refused.
// eslint-disable-next-line no-control-regex -- see above
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/**
 * Validates the `retour` query param used to come back to the requested page
 * after login. Anti open-redirect and anti-loop: returns `value` only when it
 * is a safe internal path, `'/'` otherwise. A safe path starts with a single
 * `/` (no `//`, no `/\`, on the raw and the decoded value), has no control
 * character (C0, DEL, C1, U+2028/U+2029), and does not target `/login` or
 * `/register` (which would loop), checked on the decoded path with `?`, `/`,
 * `#` and `;` as boundaries, and has no parenthesis in its path (router
 * outlet syntax could otherwise resolve to `/login`). A
 * malformed encoding is refused. The Angular router never leaves the origin,
 * but anything that is not an internal path is refused anyway (defense in
 * depth; UX only, DT-006).
 */
export function safeReturnPath(value: string | null): string {
  if (!value || !value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.startsWith('/\\')) return '/';
  if (CONTROL_CHARS.test(value)) return '/';
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return '/';
  }
  if (decoded.startsWith('//') || decoded.startsWith('/\\')) return '/';
  if (CONTROL_CHARS.test(decoded)) return '/';
  if (/^\/(login|register)(?:$|[?/#;])/.test(decoded)) return '/';
  // Router outlet syntax (`/(login)`, `/x(aux:login)`) would let the router
  // resolve to `/login` behind the check above: no parenthesis in the path.
  // The path is cut on the raw value, like the router does: an encoded `?`
  // or `#` (`%3F`, `%23`) does not end it.
  const rawPath = value.split(/[?#]/, 1)[0];
  if (/[()]/.test(rawPath) || /[()]/.test(decodeURIComponent(rawPath))) {
    return '/';
  }
  return value;
}
