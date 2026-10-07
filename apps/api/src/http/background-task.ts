import type { Context } from 'hono';
import type { AppEnv } from '../bindings';

/**
 * Schedules a best-effort task outside the response path. On Workers the
 * ExecutionContext always exists: the task goes through `waitUntil`. Without
 * a context (Hono's `executionCtx` getter throws: other runtime, tests), the
 * promise simply runs without being awaited, so that an already-secured
 * response (e.g. account creation) never turns into a 500.
 *
 * Callers only pass promises that never reject; the `.catch` is just a
 * safety belt (logs no personal data).
 */
export function runInBackground(
  c: Context<AppEnv>,
  task: Promise<unknown>,
): void {
  const guarded = task.catch((cause) => {
    console.error('tâche différée en échec', cause);
  });
  let ctx: Context<AppEnv>['executionCtx'] | undefined;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = undefined;
  }
  ctx?.waitUntil(guarded);
}
