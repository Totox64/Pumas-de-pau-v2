import type { Bindings } from './bindings';
import { drainOutbox } from './push/send';

/**
 * Cron Trigger handler (`[triggers]` in wrangler.toml, every minute): drains
 * one batch of the push outbox and purges rows past the horizon. Awaited,
 * not `waitUntil`ed: the runtime waits for the returned promise. Never
 * rejects (`drainOutbox` contract). Same handler for every env; the only
 * cron string is `* * * * *`, so `controller.cron` is not inspected.
 */
export async function scheduled(
  _controller: ScheduledController,
  env: Bindings,
  _ctx: ExecutionContext,
): Promise<void> {
  await drainOutbox(env, { purge: true });
}
