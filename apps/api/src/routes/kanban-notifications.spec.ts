import { vi } from 'vitest';
import type { KanbanStatus } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import type { PushNotification } from '../push/send';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

// `sendPush` enqueues then drains; only the enqueue is wanted here, so that
// the rows stay in the outbox for the assertions.
vi.mock('../push/send', async (importOriginal) => {
  const { enqueueDeliveries } = await import('../push/outbox');
  return {
    ...(await importOriginal<typeof import('../push/send')>()),
    sendPush: async (
      env: Bindings,
      userIds: readonly string[],
      notification: PushNotification,
    ) => {
      await enqueueDeliveries(env.DB, userIds, notification, new Date());
    },
  };
});

const TICKET = '6f1c1a52-2b57-4c8e-9d0a-1f6f3f3b7a10';
const URL = `/bureau-admin/kanban?ticket=${TICKET}`;

const COMMENT = {
  type: 'kanban-commentaire',
  title: 'Nouveau commentaire',
  body: 'Un de vos tickets a reçu un commentaire',
  url: URL,
};
const STATUS = {
  type: 'kanban-etat',
  title: 'Changement d’état',
  body: 'Un de vos tickets a changé d’état',
  url: URL,
};

describe('notifications du Kanban, SQL réel', () => {
  let h: SqliteHarness;

  beforeEach(async () => {
    h = await sqliteHarness();
    for (const [id, firstName] of [
      ['anne', 'Anne'],
      ['bruno', 'Bruno'],
      ['chloe', 'Chloé'],
      ['david', 'David'],
    ]) {
      h.seed.account({
        id,
        firstName,
        lastName: 'Lacaze',
        roles: ['bureau-admin'],
      });
      h.seed.subscription(id);
    }
    h.seed.kanbanTicket({
      id: TICKET,
      title: 'Appeler David Lacaze',
      assignees: ['anne', 'bruno', 'chloe'],
    });
    await h.loginAs('anne');
  });

  afterEach(() => h.db.close());

  const send = (method: string, path: string, body?: unknown) =>
    h.request(`/api/kanban/tickets${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const comment = () =>
    send('POST', `/${TICKET}/comments`, { body: 'Vu avec David' });
  const move = (status: KanbanStatus) =>
    send('PUT', `/${TICKET}/status`, { status });

  async function sent() {
    await h.flush();
    return h
      .outbox()
      .map(({ userId, notification }) => ({ userId, ...notification }))
      .sort((a, b) => a.userId.localeCompare(b.userId));
  }

  const to = (notification: object, ...userIds: string[]) =>
    userIds.map((userId) => ({ userId, ...notification }));

  it('un commentaire notifie les personnes assignées sauf son auteur', async () => {
    expect((await comment()).status).toBe(201);

    expect(await sent()).toEqual(to(COMMENT, 'bruno', 'chloe'));
  });

  it('un changement de colonne notifie les personnes assignées sauf son auteur', async () => {
    expect((await move('doing')).status).toBe(200);

    expect(await sent()).toEqual(to(STATUS, 'bruno', 'chloe'));
  });

  it('les textes ne contiennent ni nom, ni titre, ni le mot « colonne »', async () => {
    await comment();
    await move('doing');

    for (const { title, body } of await sent()) {
      expect(`${title} ${body}`).not.toMatch(
        /colonne|Anne|Bruno|Chloé|David|Lacaze|Appeler|Vu avec/i,
      );
    }
  });

  it('un auteur non assigné laisse toutes les personnes assignées notifiées', async () => {
    await h.loginAs('david');
    await comment();

    expect(await sent()).toEqual(to(COMMENT, 'anne', 'bruno', 'chloe'));
  });

  it('rien quand la seule personne assignée est celle qui agit', async () => {
    h.db.exec(`DELETE FROM kanban_ticket_assignees WHERE user_id <> 'anne'`);

    await comment();
    await move('doing');

    expect(await sent()).toEqual([]);
  });

  it('rien quand la colonne est la même', async () => {
    expect((await move('todo')).status).toBe(200);

    expect(await sent()).toEqual([]);
  });

  it('rien pour une personne assignée qui a perdu le rôle', async () => {
    h.db.exec(`DELETE FROM user_roles WHERE user_id = 'chloe'`);

    await move('doing');

    expect(await sent()).toEqual(to(STATUS, 'bruno'));
  });

  it('rien quand l’écriture est refusée', async () => {
    expect(
      (await send('POST', `/${TICKET}/comments`, { body: '' })).status,
    ).toBe(400);
    expect(
      (await send('PUT', '/absent/status', { status: 'done' })).status,
    ).toBe(404);

    expect(await sent()).toEqual([]);
  });

  it('rien à la création, suivie d’envois de fichiers', async () => {
    const created = await send('POST', '', {
      title: 'Nouveau',
      assigneeIds: ['bruno'],
    });
    const { ticket } = (await created.json()) as { ticket: { id: string } };
    const form = new FormData();
    form.set('file', new File(['%PDF-1'], 'a.pdf'));
    const uploaded = await h.request(`/api/kanban/tickets/${ticket.id}/files`, {
      method: 'POST',
      body: form,
    });

    expect(uploaded.status).toBe(201);
    expect(await sent()).toEqual([]);
  });

  it('rien à la modification, à l’assignation, au retrait de fichier ni à la suppression', async () => {
    h.seed.kanbanFile({ id: 'f1', ticketId: TICKET });
    h.seed.kanbanComment({ id: 'c1', ticketId: TICKET, authorId: 'anne' });

    const answers = [
      await send('PUT', `/${TICKET}`, { title: 'Autre', description: 'D' }),
      await send('PUT', `/${TICKET}/assignees/david`),
      await send('DELETE', `/${TICKET}/assignees/chloe`),
      await send('PUT', `/${TICKET}/comments/c1`, { body: 'Corrigé' }),
      await send('DELETE', `/${TICKET}/comments/c1`),
      await send('DELETE', `/${TICKET}/files/f1`),
      await send('DELETE', `/${TICKET}`),
    ];

    expect(answers.map((a) => a.status)).toEqual([
      200, 200, 200, 200, 200, 200, 204,
    ]);
    expect(await sent()).toEqual([]);
  });
});
