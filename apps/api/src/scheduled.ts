import { adultBirthDateCutoff } from '@pumas/shared-contracts';
import type { Bindings } from './bindings';
import { FamilyRepository } from './family/family-repository';
import { drainOutbox } from './push/send';

/**
 * Cron Trigger handler (`[triggers]` in wrangler.toml, every minute): drains
 * one batch of the push outbox and purges rows past the horizon. Once an hour
 * (minute 0 of `scheduledTime`) it also deletes the parent links of accounts that
 * came of age with access, so they never outlive the 18th birthday by more
 * than an hour.
 * Awaited, not `waitUntil`ed: the runtime waits for the returned promise.
 * Never rejects: `drainOutbox` never does, and the purge is caught here so
 * that neither task prevents the other. Same handler for every env; the only
 * cron string is `* * * * *`, so `controller.cron` is not inspected.
 */
export async function scheduled(
  controller: ScheduledController,
  env: Bindings,
): Promise<void> {
  const at = new Date(controller.scheduledTime);
  const purge =
    at.getUTCMinutes() === 0
      ? purgeIneffectiveLinks(env, at)
      : Promise.resolve();
  await Promise.all([
    drainOutbox(env, { purge: true }).catch(logFailure),
    purge,
  ]);
}

async function purgeIneffectiveLinks(env: Bindings, at: Date): Promise<void> {
  try {
    await new FamilyRepository(env.DB).purgeIneffectiveLinks(
      adultBirthDateCutoff(at),
    );
  } catch (err) {
    logFailure(err);
  }
}

function logFailure(err: unknown): void {
  console.error('scheduled task failed', err);
}
