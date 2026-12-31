import type {
  KanbanTicketDetailDto,
  KanbanTicketResponse,
} from '@pumas/shared-contracts';
import type { FakeKVNamespace } from '../testing/fake-bindings';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

describe('API Kanban — commentaires, SQL réel', () => {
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
    h.seed.account({ id: 'bruno', ...bureau });
    h.seed.account({ id: 'coach', roles: ['coach'] });
    h.seed.kanbanTicket({ id: 't1' });
    h.seed.kanbanTicket({ id: 't2' });
    h.seed.kanbanComment({
      id: 'c1',
      ticketId: 't1',
      authorId: 'anne',
      body: 'Premier',
    });
    await h.loginAs('anne');
  });

  afterEach(() => h.db.close());

  const send = (method: string, path: string, body?: unknown) =>
    h.request(`/api/kanban/tickets/${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  async function ticketOf(res: Response): Promise<KanbanTicketDetailDto> {
    return ((await res.json()) as KanbanTicketResponse).ticket;
  }

  const codeOf = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;

  const comments = () =>
    h.db.prepare('SELECT id, body FROM kanban_comments ORDER BY id').all();

  const routes: [string, string, unknown?][] = [
    ['POST', 't1/comments', { body: 'X' }],
    ['PUT', 't1/comments/c1', { body: 'X' }],
    ['DELETE', 't1/comments/c1'],
  ];

  it.each(routes)('%s %s : 401 sans session', async (method, path, body) => {
    const sessions = h.env.SESSIONS as unknown as FakeKVNamespace;
    for (const key of sessions.keys()) await sessions.delete(key);
    const answer = await send(method, path, body);
    expect(answer.status).toBe(401);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(comments()).toEqual([{ id: 'c1', body: 'Premier' }]);
  });

  it.each(routes)('%s %s : 403 sans le rôle', async (method, path, body) => {
    await h.loginAs('coach');
    expect((await send(method, path, body)).status).toBe(403);
    expect(comments()).toEqual([{ id: 'c1', body: 'Premier' }]);
  });

  it('ajoute un commentaire avec son auteur et sa date', async () => {
    const before = new Date().toISOString();
    const answer = await send('POST', 't1/comments', {
      body: '  Deux\r\nlignes ',
    });

    expect(answer.status).toBe(201);
    const ticket = await ticketOf(answer);
    expect(ticket.commentCount).toBe(2);
    expect(ticket.comments[1]).toMatchObject({
      authorId: 'anne',
      authorName: 'Anne Lacaze',
      body: 'Deux\nlignes',
    });
    expect(ticket.comments[1].createdAt >= before).toBe(true);
  });

  it.each([{ body: '' }, { body: '   \n ' }, {}, { body: 'a'.repeat(2001) }])(
    'refuse l’envoi et la modification d’un commentaire invalide (%#)',
    async (input) => {
      for (const [method, path] of [
        ['POST', 't1/comments'],
        ['PUT', 't1/comments/c1'],
      ]) {
        const answer = await send(method, path, input);
        expect(answer.status).toBe(400);
        expect(await codeOf(answer)).toBe('VALIDATION_ERROR');
      }
      expect(comments()).toEqual([{ id: 'c1', body: 'Premier' }]);
    },
  );

  it('laisse l’auteur modifier son commentaire', async () => {
    const answer = await send('PUT', 't1/comments/c1', { body: 'Corrigé' });

    expect(answer.status).toBe(200);
    expect((await ticketOf(answer)).comments).toMatchObject([
      { id: 'c1', body: 'Corrigé', createdAt: '2026-05-01T10:00:00.000Z' },
    ]);
  });

  it('laisse l’auteur supprimer son commentaire', async () => {
    const answer = await send('DELETE', 't1/comments/c1');

    expect(answer.status).toBe(200);
    expect((await ticketOf(answer)).comments).toEqual([]);
  });

  it.each([
    ['PUT', { body: 'Autre' }],
    ['DELETE', undefined],
  ])('%s par un autre membre : 403, texte inchangé', async (method, body) => {
    await h.loginAs('bruno');
    const answer = await send(method, 't1/comments/c1', body);

    expect(answer.status).toBe(403);
    expect(await codeOf(answer)).toBe('KANBAN_COMMENT_FORBIDDEN');
    expect(comments()).toEqual([{ id: 'c1', body: 'Premier' }]);
  });

  it('refuse aussi à tous de toucher au commentaire d’un compte supprimé', async () => {
    h.db.exec(`UPDATE kanban_comments SET author_id = NULL WHERE id = 'c1'`);

    expect((await send('DELETE', 't1/comments/c1')).status).toBe(403);
    expect(comments()).toEqual([{ id: 'c1', body: 'Premier' }]);
  });

  it('404 si le ticket n’existe pas', async () => {
    const answer = await send('POST', 'absent/comments', { body: 'X' });

    expect(answer.status).toBe(404);
    expect(await codeOf(answer)).toBe('KANBAN_TICKET_NOT_FOUND');
  });

  it.each([
    ['PUT', 't1/comments/absent'],
    ['DELETE', 't1/comments/absent'],
    // A comment only exists under its own ticket.
    ['PUT', 't2/comments/c1'],
    ['DELETE', 't2/comments/c1'],
  ])('%s %s : 404, commentaire introuvable', async (method, path) => {
    const body = method === 'PUT' ? { body: 'X' } : undefined;
    const answer = await send(method, path, body);

    expect(answer.status).toBe(404);
    expect(await codeOf(answer)).toBe('KANBAN_COMMENT_NOT_FOUND');
    expect(comments()).toEqual([{ id: 'c1', body: 'Premier' }]);
  });
});
