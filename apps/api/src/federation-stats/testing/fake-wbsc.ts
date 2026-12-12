import { readFileSync } from 'node:fs';
import { vi } from 'vitest';

type Route = string | Response | (() => Response | Promise<Response>);

/** Test-only: reads `fixtures/<name>` (never imported by the Worker). */
export function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
}

/**
 * Stubs `fetch`: routes are keyed by URL `pathname + search`; an unknown URL
 * answers 404. A string route answers 200 with that body. `calls` lists every
 * requested URL; call `restore()` to unstub.
 */
export function fakeWbsc(routes: Record<string, Route>): {
  calls: URL[];
  restore(): void;
} {
  const calls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    async (input: string | URL | Request): Promise<Response> => {
      const url = new URL(
        typeof input === 'string' || input instanceof URL ? input : input.url,
      );
      calls.push(url);
      const route = routes[url.pathname + url.search];
      if (route === undefined) return new Response('', { status: 404 });
      if (typeof route === 'string') return new Response(route);
      if (route instanceof Response) return route.clone();
      return route();
    },
  );
  return { calls, restore: () => vi.unstubAllGlobals() };
}
