import { adultBirthDateCutoff } from '@pumas/shared-contracts';
import { runAttendancePass } from './attendance/attendance-schedule';
import type { Bindings } from './bindings';
import { runOpeningPass } from './evenements/officials-opening';
import { SNAPSHOT_MAX_AGE_MS } from './federation-stats/stats-reader';
import { StatsRepository } from './federation-stats/stats-repository';
import { purgeKanbanFiles } from './kanban/kanban-purge';
import { FamilyRepository } from './family/family-repository';
import { drainOutbox } from './push/send';

/**
 * Cron Trigger handler (`[triggers]` in wrangler.toml, every minute): runs
 * the attendance pass (DT-064), then opens one due match to the officials,
 * then drains one batch of the push outbox, so that a convocation or a « Match
 * à pourvoir » leaves within the same minute, and purges rows past the
 * horizon. Once an hour
 * (minute 0 of `scheduledTime`) it also deletes the parent links of accounts that
 * came of age with access, so they never outlive the 18th birthday by more
 * than an hour, purges the copies of the federation site's answers
 * older than 30 days (DT-073), and deletes the files of the Kanban tickets
 * done for a month.
 * Awaited, not `waitUntil`ed: the runtime waits for the returned promise.
 * Never rejects: every task is caught here, so that none prevents another (a
 * failed pass still lets the other, the drain and the hourly purge run). Same handler for every env; the only
 * cron string is `* * * * *`, so `controller.cron` is not inspected.
 */
export async function scheduled(
  controller: ScheduledController,
  env: Bindings,
): Promise<void> {
  const at = new Date(controller.scheduledTime);
  const purge =
    at.getUTCMinutes() === 0
      ? Promise.all([
          purgeIneffectiveLinks(env, at),
          purgeStatsSnapshots(env, at),
          purgeKanbanFiles(env, at).catch(logFailure),
        ])
      : Promise.resolve();
  const passThenDrain = runAttendancePass(env, { now: at })
    .catch(logFailure)
    .then(() => runOpeningPass(env, { now: at }))
    .catch(logFailure)
    .then(() => drainOutbox(env, { purge: true }))
    .catch(logFailure);
  await Promise.all([passThenDrain, purge]);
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

async function purgeStatsSnapshots(env: Bindings, at: Date): Promise<void> {
  try {
    await new StatsRepository(env.DB).purgeSnapshots(
      new Date(at.getTime() - SNAPSHOT_MAX_AGE_MS).toISOString(),
    );
  } catch (err) {
    logFailure(err);
  }
}

function logFailure(err: unknown): void {
  console.error('scheduled task failed', err);
}
