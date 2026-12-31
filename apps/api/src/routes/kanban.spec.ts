import { KANBAN_STATUSES } from '@pumas/shared-contracts';
import type {
  KanbanBoardResponse,
  KanbanStatus,
  KanbanTicketDetailDto,
  KanbanTicketResponse,
} from '@pumas/shared-contracts';
import type { FakeKVNamespace } from '../testing/fake-bindings';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const OLD = '2026-01-01T10:00:00.000Z';

describe('API Kanban — tickets, SQL réel', () => {
  let h: SqliteHarness;

  beforeEach(async () => {
    h = await sqliteHarness();
    const bureau = { roles: ['bureau-admin' as const] };
    h.seed.account({
      id: 'anne',
      firstName: 'Anne',
      lastName: 'Lacaze',
      ...bureau,
    });
    h.seed.account({
      id: 'bruno',
      firstName: 'Bruno',
      lastName: 'Dupouy',
      ...bureau,
    });
    h.seed.account({ id: 'coach', roles: ['coach', 'officiel-admin'] });
    await h.loginAs('anne');
  });

  afterEach(() => h.db.close());

  const send = (method: string, path: string, body?: unknown) =>
    h.request(`/api/kanban${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const board = async () =>
    (await (await send('GET', '')).json()) as KanbanBoardResponse;

  async function ticketOf(res: Response): Promise<KanbanTicketDetailDto> {
    return ((await res.json()) as KanbanTicketResponse).ticket;
  }

  const read = async (id: string) =>
    ticketOf(await send('GET', `/tickets/${id}`));

  const codeOf = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;

  const row = (id: string) =>
    h.db.prepare('SELECT * FROM kanban_tickets WHERE id = ?').get(id);

  describe('accès', () => {
    const routes: [string, string, unknown?][] = [
      ['GET', ''],
      ['POST', '/tickets', { title: 'X' }],
      ['GET', '/tickets/t1'],
      ['PUT', '/tickets/t1', { title: 'X', description: '' }],
      ['DELETE', '/tickets/t1'],
      ['PUT', '/tickets/t1/status', { status: 'done' }],
      ['PUT', '/tickets/t1/assignees/bruno'],
      ['DELETE', '/tickets/t1/assignees/bruno'],
    ];

    beforeEach(() => h.seed.kanbanTicket({ id: 't1', assignees: ['bruno'] }));

    it.each(routes)('%s %s : 401 sans session', async (method, path, body) => {
      const sessions = h.env.SESSIONS as unknown as FakeKVNamespace;
      for (const key of sessions.keys()) await sessions.delete(key);
      const answer = await send(method, path, body);
      expect(answer.status).toBe(401);
      expect(answer.headers.get('cache-control')).toBe('no-store');
    });

    it.each(routes)('%s %s : 403 sans le rôle', async (method, path, body) => {
      await h.loginAs('coach');
      const answer = await send(method, path, body);
      expect(answer.status).toBe(403);
      expect(Object.keys((await answer.json()) as object)).toEqual(['error']);
      expect(row('t1')).toMatchObject({ title: 'Ticket', status: 'todo' });
    });
  });

  describe('tableau', () => {
    it('est vide, avec les seuls membres du bureau', async () => {
      const res = await send('GET', '');
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({
        tickets: [],
        members: [
          { userId: 'bruno', firstName: 'Bruno', lastName: 'Dupouy' },
          { userId: 'anne', firstName: 'Anne', lastName: 'Lacaze' },
        ],
        storage: { usedBytes: 0, limitBytes: 1_000_000_000 },
      });
    });

    it('donne assignés et compteurs, sans description', async () => {
      h.seed.kanbanTicket({
        id: 't1',
        title: 'Buts',
        description: 'Long texte',
        assignees: ['anne', 'bruno'],
      });
      h.seed.kanbanComment({ id: 'c1', ticketId: 't1', authorId: 'anne' });
      h.seed.kanbanComment({ id: 'c2', ticketId: 't1', authorId: 'bruno' });
      h.seed.kanbanFile({ id: 'f1', ticketId: 't1' });
      expect((await board()).tickets).toEqual([
        {
          id: 't1',
          title: 'Buts',
          status: 'todo',
          assignees: [
            { userId: 'bruno', firstName: 'Bruno', lastName: 'Dupouy' },
            { userId: 'anne', firstName: 'Anne', lastName: 'Lacaze' },
          ],
          commentCount: 2,
          fileCount: 1,
          createdAt: '2026-05-01T10:00:00.000Z',
          movedAt: '2026-05-01T10:00:00.000Z',
        },
      ]);
    });

    it('compte l’espace des seuls fichiers du Kanban', async () => {
      h.seed.kanbanTicket({ id: 't1' });
      h.seed.kanbanTicket({ id: 't2' });
      h.seed.kanbanFile({ id: 'f1', ticketId: 't1', sizeBytes: 100 });
      h.seed.kanbanFile({ id: 'f2', ticketId: 't2', sizeBytes: 23 });
      h.seed.expenseReport({ id: 'r1', teamId: null });
      h.seed.ticket({ id: 'k1', reportId: 'r1', sizeBytes: 5000 });
      expect((await board()).storage.usedBytes).toBe(123);
      await send('DELETE', '/tickets/t1');
      expect((await board()).storage.usedBytes).toBe(23);
    });

    it('donne un plafond de 0 si la variable est absente', async () => {
      h.setVar('KANBAN_FILES_MAX_BYTES', undefined);
      expect((await board()).storage.limitBytes).toBe(0);
    });
  });

  it('vérifie les assignés d’une création par une seule requête', async () => {
    const prepare = vi.spyOn(h.env.DB, 'prepare');
    const res = await send('POST', '/tickets', {
      title: 'X',
      assigneeIds: Array.from({ length: 80 }, (_, i) => `inconnu-${i}`),
    });
    expect(res.status).toBe(400);
    expect(await codeOf(res)).toBe('KANBAN_ASSIGNEE_REJECTED');
    const roleChecks = prepare.mock.calls.filter(
      ([sql]) => sql.includes('user_roles') && sql.includes('json_each'),
    );
    expect(roleChecks).toHaveLength(1);
  });

  describe('lecture d’un ticket', () => {
    it('donne description, auteur, commentaires du plus ancien au plus récent et fichiers', async () => {
      h.seed.kanbanTicket({ id: 't1', description: 'D', createdBy: 'bruno' });
      h.seed.kanbanComment({
        id: 'c2',
        ticketId: 't1',
        authorId: 'anne',
        body: 'second',
        createdAt: '2026-05-03T10:00:00.000Z',
      });
      h.seed.kanbanComment({
        id: 'c1',
        ticketId: 't1',
        authorId: null,
        body: 'premier',
        createdAt: '2026-05-02T10:00:00.000Z',
      });
      h.seed.kanbanFile({ id: 'f1', ticketId: 't1', sizeBytes: 12 });
      expect(await read('t1')).toMatchObject({
        description: 'D',
        createdByName: 'Bruno Dupouy',
        commentCount: 2,
        fileCount: 1,
        comments: [
          { id: 'c1', authorId: null, authorName: null, body: 'premier' },
          {
            id: 'c2',
            authorId: 'anne',
            authorName: 'Anne Lacaze',
            body: 'second',
            createdAt: '2026-05-03T10:00:00.000Z',
          },
        ],
        files: [
          { id: 'f1', fileName: 'fichier.pdf', format: 'pdf', sizeBytes: 12 },
        ],
      });
    });

    it('rend un auteur supprimé à null', async () => {
      h.seed.kanbanTicket({ id: 't1' });
      expect((await read('t1')).createdByName).toBeNull();
    });

    it('404 pour un ticket inconnu', async () => {
      const res = await send('GET', '/tickets/nope');
      expect(res.status).toBe(404);
      expect(await codeOf(res)).toBe('KANBAN_TICKET_NOT_FOUND');
    });
  });

  describe('création', () => {
    it('range le ticket dans « À faire », avec son auteur', async () => {
      const res = await send('POST', '/tickets', { title: ' Buts ' });
      expect(res.status).toBe(201);
      const ticket = await ticketOf(res);
      expect(ticket).toMatchObject({
        title: 'Buts',
        description: '',
        status: 'todo',
        createdByName: 'Anne Lacaze',
        assignees: [],
      });
      expect(ticket.movedAt).toBe(ticket.createdAt);
      expect((await board()).tickets).toHaveLength(1);
    });

    it('enregistre la description et les assignés, soi compris', async () => {
      const ticket = await ticketOf(
        await send('POST', '/tickets', {
          title: 'Buts',
          description: 'a\nb',
          assigneeIds: ['anne', 'bruno'],
        }),
      );
      expect(ticket.description).toBe('a\nb');
      expect(ticket.assignees.map((a) => a.userId)).toEqual(['bruno', 'anne']);
    });

    it('refuse un titre vide', async () => {
      const res = await send('POST', '/tickets', { title: '  ' });
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('VALIDATION_ERROR');
      expect((await board()).tickets).toEqual([]);
    });

    it.each(['coach', 'nope'])(
      'refuse un assigné hors du bureau (%s)',
      async (id) => {
        const res = await send('POST', '/tickets', {
          title: 'Buts',
          assigneeIds: ['bruno', id],
        });
        expect(res.status).toBe(400);
        expect(await codeOf(res)).toBe('KANBAN_ASSIGNEE_REJECTED');
        expect((await board()).tickets).toEqual([]);
      },
    );
  });

  describe('modification', () => {
    beforeEach(() => h.seed.kanbanTicket({ id: 't1', createdBy: 'bruno' }));

    it('est ouverte à un autre que l’auteur, sans déplacer le ticket', async () => {
      const res = await send('PUT', '/tickets/t1', {
        title: 'Neuf',
        description: 'D',
      });
      expect(res.status).toBe(200);
      expect(await ticketOf(res)).toMatchObject({
        title: 'Neuf',
        description: 'D',
        movedAt: '2026-05-01T10:00:00.000Z',
      });
    });

    it('refuse un titre vide, sans rien changer', async () => {
      const res = await send('PUT', '/tickets/t1', {
        title: '',
        description: '',
      });
      expect(res.status).toBe(400);
      expect(row('t1')).toMatchObject({ title: 'Ticket' });
    });

    it('404 pour un ticket inconnu', async () => {
      const res = await send('PUT', '/tickets/nope', {
        title: 'a',
        description: '',
      });
      expect(res.status).toBe(404);
    });
  });

  describe('changement de colonne', () => {
    const transitions = KANBAN_STATUSES.flatMap((from) =>
      KANBAN_STATUSES.filter((to) => to !== from).map(
        (to): [KanbanStatus, KanbanStatus] => [from, to],
      ),
    );

    it.each(transitions)('de %s à %s', async (from, to) => {
      h.seed.kanbanTicket({ id: 't1', status: from, movedAt: OLD });
      const res = await send('PUT', '/tickets/t1/status', { status: to });
      expect(res.status).toBe(200);
      const ticket = await ticketOf(res);
      expect(ticket.status).toBe(to);
      expect(ticket.movedAt > OLD).toBe(true);
    });

    it('met le ticket déplacé en tête', async () => {
      h.seed.kanbanTicket({ id: 'ancien', movedAt: OLD });
      h.seed.kanbanTicket({ id: 'recent' });
      expect((await board()).tickets.map((t) => t.id)).toEqual([
        'recent',
        'ancien',
      ]);
      await send('PUT', '/tickets/ancien/status', { status: 'doing' });
      expect((await board()).tickets.map((t) => t.id)).toEqual([
        'ancien',
        'recent',
      ]);
    });

    it('vers la même colonne : 200, date inchangée', async () => {
      h.seed.kanbanTicket({ id: 't1', status: 'done', movedAt: OLD });
      const res = await send('PUT', '/tickets/t1/status', { status: 'done' });
      expect(res.status).toBe(200);
      expect((await ticketOf(res)).movedAt).toBe(OLD);
    });

    it('refuse une colonne inconnue et un ticket inconnu', async () => {
      h.seed.kanbanTicket({ id: 't1' });
      expect(
        (await send('PUT', '/tickets/t1/status', { status: 'x' })).status,
      ).toBe(400);
      expect(
        (await send('PUT', '/tickets/nope/status', { status: 'done' })).status,
      ).toBe(404);
    });
  });

  describe('assignation', () => {
    beforeEach(() => h.seed.kanbanTicket({ id: 't1' }));

    const ids = (t: KanbanTicketDetailDto) => t.assignees.map((a) => a.userId);

    it('ajoute et retire une personne à la fois, sans erreur si répété', async () => {
      await send('PUT', '/tickets/t1/assignees/anne');
      const added = await send('PUT', '/tickets/t1/assignees/bruno');
      expect(ids(await ticketOf(added))).toEqual(['bruno', 'anne']);
      const again = await send('PUT', '/tickets/t1/assignees/bruno');
      expect(again.status).toBe(200);
      const removed = await send('DELETE', '/tickets/t1/assignees/anne');
      expect(ids(await ticketOf(removed))).toEqual(['bruno']);
      expect((await send('DELETE', '/tickets/t1/assignees/anne')).status).toBe(
        200,
      );
    });

    it.each(['coach', 'nope'])(
      'refuse un compte hors bureau (%s)',
      async (id) => {
        const res = await send('PUT', `/tickets/t1/assignees/${id}`);
        expect(res.status).toBe(400);
        expect(await codeOf(res)).toBe('KANBAN_ASSIGNEE_REJECTED');
        expect((await read('t1')).assignees).toEqual([]);
      },
    );

    it('404 pour un ticket inconnu', async () => {
      expect((await send('PUT', '/tickets/nope/assignees/anne')).status).toBe(
        404,
      );
      expect(
        (await send('DELETE', '/tickets/nope/assignees/anne')).status,
      ).toBe(404);
    });

    it('ne montre plus une personne qui a perdu le rôle', async () => {
      await send('PUT', '/tickets/t1/assignees/bruno');
      h.db.exec(`DELETE FROM user_roles WHERE user_id = 'bruno'`);
      expect((await read('t1')).assignees).toEqual([]);
      const { tickets, members } = await board();
      expect(tickets[0]?.assignees).toEqual([]);
      expect(members.map((m) => m.userId)).toEqual(['anne']);
    });
  });

  describe('suppression', () => {
    it('efface le ticket, ses assignés, commentaires, fichiers et objets R2', async () => {
      h.seed.kanbanTicket({ id: 't1', assignees: ['bruno'] });
      h.seed.kanbanTicket({ id: 't2' });
      h.seed.kanbanComment({ id: 'c1', ticketId: 't1', authorId: 'bruno' });
      h.seed.kanbanFile({ id: 'f1', ticketId: 't1' });
      h.seed.kanbanFile({ id: 'f2', ticketId: 't2' });
      const res = await send('DELETE', '/tickets/t1');
      expect(res.status).toBe(204);
      expect(row('t1')).toBeUndefined();
      for (const table of ['kanban_ticket_assignees', 'kanban_comments']) {
        expect(h.db.prepare(`SELECT * FROM ${table}`).all()).toEqual([]);
      }
      expect(h.db.prepare('SELECT id FROM kanban_files').all()).toEqual([
        { id: 'f2' },
      ]);
      expect(h.media.keys()).toEqual(['kanban-files/f2.pdf']);
    });

    it('404 pour un ticket inconnu', async () => {
      expect((await send('DELETE', '/tickets/nope')).status).toBe(404);
    });
  });
});
