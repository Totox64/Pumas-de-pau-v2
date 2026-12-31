import { vi } from 'vitest';
import type { KanbanBoardResponse } from '@pumas/shared-contracts';
import { scheduled } from '../scheduled';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { purgeKanbanFiles } from './kanban-purge';

/** Ticket `old` entered « Terminé » then: its files are due on 10 April. */
const DONE_AT = '2026-03-10T09:30:00.000Z';
const BEFORE = new Date('2026-04-10T09:29:59.999Z');
const DUE = new Date('2026-04-10T09:30:00.000Z');

describe('purge des fichiers du Kanban, SQL réel', () => {
  let h: SqliteHarness;

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.account({ id: 'anne', roles: ['bureau-admin'] });
    h.seed.kanbanTicket({
      id: 'old',
      title: 'Buts',
      description: 'Détail',
      status: 'done',
      movedAt: DONE_AT,
      assignees: ['anne'],
    });
    h.seed.kanbanComment({ id: 'c1', ticketId: 'old', authorId: 'anne' });
    h.seed.kanbanFile({ id: 'f1', ticketId: 'old', sizeBytes: 100 });
  });

  afterEach(() => {
    h.db.close();
    vi.restoreAllMocks();
  });

  const files = () =>
    h.db
      .prepare('SELECT id FROM kanban_files ORDER BY id')
      .all()
      .map((r) => r['id']);

  const used = async () => {
    await h.loginAs('anne');
    const res = await h.request('/api/kanban');
    return ((await res.json()) as KanbanBoardResponse).storage.usedBytes;
  };

  it('ne supprime rien juste avant l’échéance', async () => {
    await purgeKanbanFiles(h.env, BEFORE);

    expect(files()).toEqual(['f1']);
    expect(h.media.keys()).toEqual(['kanban-files/f1.pdf']);
  });

  it('supprime l’objet puis la ligne à l’échéance et rend la place', async () => {
    h.seed.kanbanTicket({ id: 'other', status: 'doing' });
    h.seed.kanbanFile({ id: 'f2', ticketId: 'other', sizeBytes: 7 });
    expect(await used()).toBe(107);

    await purgeKanbanFiles(h.env, DUE);

    expect(files()).toEqual(['f2']);
    expect(h.media.keys()).toEqual(['kanban-files/f2.pdf']);
    expect(await used()).toBe(7);
  });

  it('garde le ticket, ses personnes assignées et ses commentaires', async () => {
    await purgeKanbanFiles(h.env, DUE);

    expect(
      h.db.prepare(`SELECT * FROM kanban_tickets WHERE id = 'old'`).get(),
    ).toMatchObject({ title: 'Buts', description: 'Détail', status: 'done' });
    expect(
      h.db.prepare('SELECT user_id FROM kanban_ticket_assignees').all(),
    ).toEqual([{ user_id: 'anne' }]);
    expect(h.db.prepare('SELECT id FROM kanban_comments').all()).toEqual([
      { id: 'c1' },
    ]);
  });

  it.each(['todo', 'doing', 'blocked'] as const)(
    'ne purge jamais la colonne « %s », quelle que soit l’ancienneté',
    async (status) => {
      h.db.prepare('UPDATE kanban_tickets SET status = ?').run(status);

      await purgeKanbanFiles(h.env, new Date('2030-01-01T00:00:00.000Z'));

      expect(files()).toEqual(['f1']);
    },
  );

  it('repart de zéro après une sortie puis un retour en « Terminé »', async () => {
    await h.loginAs('anne');
    const move = (status: string) =>
      h.request('/api/kanban/tickets/old/status', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
    await move('doing');
    await move('done');

    await purgeKanbanFiles(h.env, DUE);
    expect(files()).toEqual(['f1']);

    const inTwoMonths = new Date(Date.now() + 62 * 24 * 60 * 60_000);
    await purgeKanbanFiles(h.env, inTwoMonths);
    expect(files()).toEqual([]);
  });

  it('ne supprime pas trop tôt un ticket terminé un 31 janvier', async () => {
    h.db.exec(
      `UPDATE kanban_tickets SET moved_at = '2026-01-31T12:00:00.000Z'`,
    );

    // February has no 31st: the month ends on 3 March.
    await purgeKanbanFiles(h.env, new Date('2026-03-03T11:59:59.999Z'));
    expect(files()).toEqual(['f1']);

    await purgeKanbanFiles(h.env, new Date('2026-03-03T12:00:00.000Z'));
    expect(files()).toEqual([]);
  });

  it('garde les lignes quand R2 échoue et reprend à la passe suivante', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    h.media.failingDelete = true;

    await purgeKanbanFiles(h.env, DUE);
    expect(files()).toEqual(['f1']);
    expect(log).toHaveBeenCalled();

    h.media.failingDelete = false;
    await purgeKanbanFiles(h.env, DUE);
    expect(files()).toEqual([]);
    expect(h.media.keys()).toEqual([]);
  });

  it('supprime au plus 500 fichiers par passe', async () => {
    for (let i = 0; i < 500; i++) {
      h.seed.kanbanFile({ id: `bulk-${i}`, ticketId: 'old' });
    }

    await purgeKanbanFiles(h.env, DUE);
    expect(files()).toHaveLength(1);

    await purgeKanbanFiles(h.env, DUE);
    expect(files()).toHaveLength(0);
    expect(h.media.keys()).toEqual([]);
  });

  it.each([
    ['à la minute 0', '2026-05-01T12:00:00.000Z', []],
    ['aux autres minutes', '2026-05-01T12:07:00.000Z', ['f1']],
  ])('passe par le Cron %s', async (_name, at, left) => {
    await scheduled(
      { scheduledTime: Date.parse(at) } as ScheduledController,
      h.env,
    );

    expect(files()).toEqual(left);
  });
});
