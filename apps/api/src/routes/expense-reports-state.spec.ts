import { vi } from 'vitest';
import type {
  ExpenseLineDto,
  ExpenseReportResponse,
} from '@pumas/shared-contracts';
import { addDays, clubToday } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import type { PushNotification } from '../push/send';
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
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

const today = clubToday();
const line = (amountCents: number): ExpenseLineDto => ({
  type: 'fuel',
  otherLabel: null,
  amountCents,
  comment: null,
});
const normalized = (text: string) => text.replace(/\s/g, ' ');

describe('notes de frais : état payé, export, notifications', () => {
  let h: SqliteHarness;

  const send = async (
    user: string,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    await h.loginAs(user);
    return h.request(`/api/expense-reports${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };
  const input = {
    teamId: 't1',
    place: 'Stade municipal, Oloron-Sainte-Marie',
    tripDate: addDays(today, -3),
    eventId: null,
    payeeUserId: 'coach1',
    lines: [line(17000), line(630)],
  };
  const report = async (res: Response) =>
    ((await res.json()) as ExpenseReportResponse).report;
  const outbox = async () => {
    await h.flush();
    return h.outbox().map((o) => ({
      userId: o.userId,
      type: o.notification.type,
      title: o.notification.title,
      body: normalized(o.notification.body),
      url: o.notification.url,
    }));
  };

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.account({
      id: 'coach1',
      firstName: 'Anne',
      lastName: 'Etcheverry',
      roles: ['coach'],
      coached: ['t1'],
    });
    h.seed.account({
      id: 'admin',
      firstName: 'Bureau',
      lastName: 'Admin',
      roles: ['bureau-admin'],
    });
    h.seed.account({
      id: 'both',
      firstName: 'Claire',
      lastName: 'Duhalde',
      roles: ['coach', 'bureau-admin'],
      coached: ['t1'],
    });
    for (const id of ['coach1', 'admin', 'both']) h.seed.subscription(id);
    h.seed.expenseReport({
      id: 'r1',
      teamId: 't1',
      place: 'Stade municipal, Oloron-Sainte-Marie',
      payeeUserId: 'coach1',
      payeeName: 'Anne Etcheverry',
      createdBy: 'coach1',
      createdByName: 'Anne Etcheverry',
      lines: [{ amountCents: 17000 }, { amountCents: 630 }],
    });
    h.db
      .prepare(`UPDATE expense_reports SET total_cents = 17630 WHERE id = 'r1'`)
      .run();
  });

  describe('notification de dépôt', () => {
    it('déposer une note notifie tout le bureau sauf le déposant', async () => {
      expect((await send('both', 'POST', '', input)).status).toBe(201);
      expect(await outbox()).toEqual([
        {
          userId: 'admin',
          type: 'note-de-frais-deposee',
          title: 'Nouvelle note de frais',
          body: 'U15 · Stade municipal, Oloron-Sainte-Marie · 176,30 €',
          url: '/bureau-admin/notes-de-frais',
        },
      ]);
    });

    it('déposer une note Club notifie le bureau avec Club et le motif', async () => {
      const res = await send('coach1', 'POST', '', {
        ...input,
        teamId: null,
        place: null,
        purpose: 'Formation arbitre N1',
      });
      expect(res.status).toBe(201);
      const sent = await outbox();
      expect(sent.map((o) => o.userId).sort()).toEqual(['admin', 'both']);
      for (const o of sent) {
        expect(o.body).toBe('Club · Formation arbitre N1 · 176,30 €');
      }
    });

    it('le texte ne cite aucun nom', async () => {
      await send('both', 'POST', '', input);
      await send('admin', 'PUT', '/r1/state', { state: 'paid' });
      const sent = await outbox();
      expect(sent.map((o) => o.type)).toEqual([
        'note-de-frais-deposee',
        'note-de-frais-payee',
      ]);
      for (const o of sent) {
        for (const name of ['Anne', 'Etcheverry', 'Claire', 'Duhalde']) {
          expect(o.title).not.toContain(name);
          expect(o.body).not.toContain(name);
        }
      }
    });

    it('modifier ou supprimer une note ne notifie personne', async () => {
      expect((await send('coach1', 'PUT', '/r1', input)).status).toBe(200);
      expect((await send('coach1', 'DELETE', '/r1')).status).toBe(204);
      expect(await outbox()).toEqual([]);
    });
  });

  describe('PUT /:id/state', () => {
    const setState = (user: string, state: unknown, id = 'r1') =>
      send(user, 'PUT', `/${id}/state`, { state });

    it('le bureau marque payée : date du jour, auteur, nom recopié', async () => {
      const res = await setState('admin', 'paid');
      expect(res.status).toBe(200);
      expect(await report(res)).toMatchObject({
        state: 'paid',
        paidOn: today,
        paidByName: 'Bureau Admin',
      });
      const row = h.db
        .prepare('SELECT paid_by FROM expense_reports WHERE id = ?')
        .get('r1') as { paid_by: string };
      expect(row.paid_by).toBe('admin');
      expect(await outbox()).toEqual([
        {
          userId: 'coach1',
          type: 'note-de-frais-payee',
          title: 'Note de frais payée',
          body: 'U15 · Stade municipal, Oloron-Sainte-Marie · 176,30 €',
          url: undefined,
        },
      ]);
      expect('url' in h.outbox()[0].notification).toBe(false);
    });

    it('pas de notification quand le payeur est le déposant, ni quand le compte du déposant n’existe plus', async () => {
      h.seed.expenseReport({
        id: 'r2',
        teamId: 't1',
        createdBy: 'admin',
        createdByName: 'Bureau Admin',
      });
      h.seed.expenseReport({ id: 'r3', teamId: 't1', createdBy: null });
      await setState('admin', 'paid', 'r2');
      await setState('admin', 'paid', 'r3');
      expect(await outbox()).toEqual([]);
    });

    it('payer une note Club notifie son déposant avec Club et le motif', async () => {
      h.seed.expenseReport({
        id: 'club1',
        teamId: null,
        purpose: 'Formation arbitre N1',
        createdBy: 'coach1',
      });
      await setState('admin', 'paid', 'club1');
      expect(await outbox()).toEqual([
        expect.objectContaining({
          userId: 'coach1',
          type: 'note-de-frais-payee',
          body: 'Club · Formation arbitre N1 · 10,00 €',
        }),
      ]);
    });

    it('payer une note Club sans déposant ne notifie personne', async () => {
      h.seed.expenseReport({
        id: 'clubOrphan',
        teamId: null,
        createdBy: null,
      });
      await setState('admin', 'paid', 'clubOrphan');
      expect(await outbox()).toEqual([]);
    });

    it('marquer payée une note déjà payée ne change rien et ne notifie pas', async () => {
      h.seed.expenseReport({
        id: 'r4',
        teamId: 't1',
        createdBy: 'coach1',
        paid: { on: '2026-05-02', by: 'both', byName: 'Claire Duhalde' },
      });
      const res = await setState('admin', 'paid', 'r4');
      expect(res.status).toBe(200);
      expect(await report(res)).toMatchObject({
        paidOn: '2026-05-02',
        paidByName: 'Claire Duhalde',
      });
      expect(await outbox()).toEqual([]);
    });

    it('repasser à non payé efface date et auteur, sans notification', async () => {
      await setState('admin', 'paid');
      await h.flush();
      h.db.prepare('DELETE FROM push_outbox').run();
      const res = await setState('admin', 'unpaid');
      expect(await report(res)).toMatchObject({
        state: 'unpaid',
        paidOn: null,
        paidByName: null,
      });
      expect(await outbox()).toEqual([]);
    });

    it('un nouveau passage à payé notifie de nouveau', async () => {
      await setState('admin', 'paid');
      await setState('admin', 'unpaid');
      await setState('admin', 'paid');
      expect(
        (await outbox()).filter((o) => o.type === 'note-de-frais-payee'),
      ).toHaveLength(2);
    });

    it('deux passages à payé rapprochés : un seul payeur, une seule notification', async () => {
      const repo = new ExpenseReportRepository(h.env.DB);
      const first = { on: today, by: 'admin', byName: 'Bureau Admin' };
      expect(await repo.setPaid('r1', first)).toBe(true);
      expect(
        await repo.setPaid('r1', { on: today, by: 'both', byName: 'Claire' }),
      ).toBe(false);
      const row = h.db
        .prepare('SELECT paid_by FROM expense_reports WHERE id = ?')
        .get('r1') as { paid_by: string };
      expect(row.paid_by).toBe('admin');
      expect(await repo.setPaid('r1', null)).toBe(true);
    });

    it('un coach ne change pas l’état : 403', async () => {
      const res = await setState('coach1', 'paid');
      expect(res.status).toBe(403);
      expect(
        ((await res.json()) as { error: { code: string } }).error.code,
      ).toBe('FORBIDDEN');
      expect(await outbox()).toEqual([]);
    });

    it('état inconnu : 400', async () => {
      const res = await setState('admin', 'archived');
      expect(res.status).toBe(400);
    });

    it('note inconnue : 404', async () => {
      const res = await setState('admin', 'paid', 'nope');
      expect(res.status).toBe(404);
    });
  });

  describe('PUT /:id/exported', () => {
    it('exported enregistre la date du jour', async () => {
      const first = await send('admin', 'PUT', '/r1/exported');
      expect(first.status).toBe(200);
      expect((await report(first)).exportedOn).toBe(today);
      const again = await send('admin', 'PUT', '/r1/exported');
      expect((await report(again)).exportedOn).toBe(today);
    });

    it('coach : 403', async () => {
      const res = await send('coach1', 'PUT', '/r1/exported');
      expect(res.status).toBe(403);
    });
  });
});
