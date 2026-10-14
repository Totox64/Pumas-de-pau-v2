/**
 * Anti-burst window in KV, shared by the push emitters (self-test, new
 * account, pending match `match-a-valider`). Neutral module of the push
 * foundation: it knows no emitter.
 *
 * Returns `true` if a send is allowed now (and timestamps the reservation
 * under `key`), `false` otherwise. Never rejects.
 *
 * - **Approximate** window: the read then the write are not atomic and KV is
 *   eventually consistent (about 60 s between points of presence); two
 *   near-simultaneous calls may both pass.
 * - **Deny by default** on any KV failure or unreadable value. In
 *   particular, KV refuses more than one write per second on the same key:
 *   a write failure most often means another call just timestamped the key.
 *   An unreadable value clears up at expiry.
 * - TTL of the timestamp: never below the interval it guards, and at least
 *   60 s (the minimum KV accepts).
 * - Logs never contain the key (it may carry an account id, DT-006): only
 *   `logLabel` and the cause.
 */
export async function reserveKvSlot(
  cache: KVNamespace,
  key: string,
  intervalMs: number,
  logLabel: string,
): Promise<boolean> {
  const now = Date.now();
  let raw: string | null;
  try {
    raw = await cache.get(key);
  } catch (cause) {
    console.error(`${logLabel}: horodatage KV illisible`, cause);
    return false;
  }
  if (raw !== null) {
    const last = Number(raw);
    if (!Number.isFinite(last) || last <= 0) {
      console.error(`${logLabel}: horodatage KV invalide`);
      return false;
    }
    if (now - last < intervalMs) return false;
  }
  try {
    await cache.put(key, String(now), {
      expirationTtl: Math.max(60, Math.ceil(intervalMs / 1000)),
    });
  } catch (cause) {
    console.error(`${logLabel}: horodatage KV non écrit`, cause);
    return false;
  }
  return true;
}
