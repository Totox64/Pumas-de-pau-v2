/**
 * HelloAsso web hosts the club's public pages may frame or link (DT-054).
 * Shared by the API (which validates what HelloAsso sends) and the web app
 * (which validates what the API relays before framing or linking it).
 */

export const HELLOASSO_HOSTS = ['www.helloasso.com', 'helloasso.com'] as const;
export const HELLOASSO_SANDBOX_HOSTS = ['www.helloasso-sandbox.com'] as const;

/**
 * `https` URL on a known HelloAsso host, without port nor credentials; the
 * sandbox host only when asked.
 */
export function isHelloAssoUrl(
  raw: unknown,
  options?: { readonly sandbox?: boolean },
): raw is string {
  if (typeof raw !== 'string') return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.port !== '' || url.username !== '' || url.password !== '') {
    return false;
  }
  const hosts: readonly string[] = options?.sandbox
    ? [...HELLOASSO_HOSTS, ...HELLOASSO_SANDBOX_HOSTS]
    : HELLOASSO_HOSTS;
  return hosts.includes(url.hostname);
}
