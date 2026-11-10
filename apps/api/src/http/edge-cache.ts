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
