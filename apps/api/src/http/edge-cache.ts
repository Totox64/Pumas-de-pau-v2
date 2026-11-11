/** Subset of the Workers `Cache` the relays use. */
export type EdgeCacheStore = Pick<Cache, 'match' | 'put'>;

/** Where an outcome is cached; `null` when no cache is available. */
export interface EdgeCache {
  readonly store: EdgeCacheStore;
  readonly key: string;
}

/**
 * The Workers edge cache (`caches.default`), keyed under the request's
 * origin. Absent outside the Workers runtime (unit tests); inactive on
 * `*.workers.dev` hostnames, where every call then reaches the source.
 */
export function openEdgeCache(
  requestUrl: string,
  keyOf: (origin: string) => string,
): EdgeCache | null {
  if (typeof caches === 'undefined') return null;
  // The Node typings loaded for the tooling shadow the Workers declaration
  // of `caches.default`; the Workers runtime always provides it.
  const workerCaches = caches as CacheStorage & { readonly default: Cache };
  return {
    store: workerCaches.default,
    key: keyOf(new URL(requestUrl).origin),
  };
}

/**
 * Reads a cached value; best effort: a miss, an unreadable store or an entry
 * `parse` refuses (returns `null`) all count as absent.
 */
export async function readEdgeCache<T>(
  cache: EdgeCache,
  parse: (raw: string) => T | null,
  label: string,
): Promise<T | null> {
  try {
    const hit = await cache.store.match(cache.key);
    if (hit === undefined) return null;
    const value = parse(await hit.text());
    if (value === null) console.error(`${label}: cache invalide, ignoré`);
    return value;
  } catch (cause) {
    console.error(`${label}: cache illisible`, cause);
    return null;
  }
}

/** Stores `value` as JSON for `ttlSeconds`; best effort, never throws. */
export async function writeEdgeCache(
  cache: EdgeCache,
  value: unknown,
  ttlSeconds: number,
  label: string,
): Promise<void> {
  try {
    await cache.store.put(
      cache.key,
      new Response(JSON.stringify(value), {
        headers: {
          'content-type': 'application/json',
          'cache-control': `max-age=${ttlSeconds}`,
        },
      }),
    );
  } catch (cause) {
    console.error(`${label}: cache non écrit`, cause);
  }
}
