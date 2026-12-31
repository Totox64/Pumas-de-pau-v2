import type { Bindings } from '../bindings';
import { deleteKanbanObjects, kanbanFileKey } from './kanban-files';
import { KanbanRepository } from './kanban-repository';

/** Files deleted per pass; the next hour takes the rest. */
const BATCH = 500;

/**
 * Deletes the files of the tickets that have stayed `done` for one month
 * (Cron, hourly); the tickets, assignees and comments stay. R2 first: when it
 * fails, the rows are kept and the next pass tries again.
 */
export async function purgeKanbanFiles(env: Bindings, at: Date): Promise<void> {
  const repo = new KanbanRepository(env.DB);
  const files = await repo.listExpiredFiles(at.toISOString(), BATCH);
  if (files.length === 0) return;
  if (!(await deleteKanbanObjects(env.MEDIA, files.map(kanbanFileKey)))) return;
  await repo.removeFiles(files.map((f) => f.id));
}
