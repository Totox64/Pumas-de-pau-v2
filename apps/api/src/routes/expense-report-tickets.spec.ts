import type {
  ExpenseReportResponse,
  ExpenseTicketResponse,
} from '@pumas/shared-contracts';
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const PDF = new TextEncoder().encode('%PDF-1.4 ticket');
const FULL_MESSAGE = 'Stockage des tickets plein : prévenez le bureau.';
const PAY_R1 = `UPDATE expense_reports SET paid_on = '2026-05-02', paid_by_name = 'Bureau'
               WHERE id = 'r1'`;

describe('notes de frais : tickets privés et plafond de stockage', () => {
  let h: SqliteHarness;

  const upload = async (
    user: string,
    file: File | null,
    reportId = 'r1',
    raw?: BodyInit,
  ) => {
    await h.loginAs(user);
    const body = new FormData();
    if (file) body.append('file', file);
    return h.request(`/api/expense-reports/${reportId}/tickets`, {
      method: 'POST',
      body: raw ?? body,
    });
  };
  const jpg = (name = 'IMG_2041.jpg', bytes: Uint8Array = JPEG) =>
    new File([bytes as BlobPart], name);
  const send = async (user: string, method: string, path: string) => {
    await h.loginAs(user);
    return h.request(`/api/expense-reports${path}`, { method });
  };
  const code = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;
  const count = () =>
    (
      h.db
        .prepare('SELECT COUNT(*) AS n FROM expense_report_tickets')
        .get() as {
        n: number;
      }
    ).n;

  /** Runs `sql` just before the repository's `method`: a concurrent write. */
  const racing = (
    method: 'addTicket' | 'removeTicket' | 'delete',
    sql: string,
  ) => {
    const proto = ExpenseReportRepository.prototype as unknown as Record<
      string,
      (...args: unknown[]) => Promise<unknown>
    >;
    const original = proto[method];
    vi.spyOn(proto, method).mockImplementation(function (
      this: unknown,
      ...args: unknown[]
    ) {
      h.db.exec(sql);
      return original.apply(this, args);
    });
  };
  const logged = () => vi.mocked(console.error).mock.calls.flat();

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.account({ id: 'coach1', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'coach2', roles: ['coach'], coached: ['t2'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({ id: 'player', roles: ['joueur'] });
    h.seed.expenseReport({ id: 'r1', teamId: 't1', createdBy: 'coach1' });
    h.seed.expenseReport({ id: 'r2', teamId: 't2', createdBy: 'coach2' });
    h.seed.expenseReport({ id: 'club1', teamId: null, createdBy: 'coach1' });
    h.setVar('EXPENSE_TICKETS_MAX_BYTES', '1000000000');
    // Storage failures are logged by the routes; keep the output clean.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  describe('accès aux routes de tickets', () => {
    it.each([
      ['POST', '/r1/tickets'],
      ['GET', '/r1/tickets/k1'],
      ['DELETE', '/r1/tickets/k1'],
    ])(
      '%s %s : un rôle étranger reçoit 403, no-store',
      async (method, path) => {
        const res = await send('player', method, path);
        expect(res.status).toBe(403);
        expect(res.headers.get('cache-control')).toBe('no-store');
      },
    );

    it('anonyme : 401 en no-store', async () => {
      const res = await h.request('/api/expense-reports/r1/tickets/k1');
      expect(res.status).toBe(401);
      expect(res.headers.get('cache-control')).toBe('no-store');
    });
  });

  describe('note Club', () => {
    it('son déposant ajoute, lit et retire un ticket', async () => {
      const up = await upload('coach1', jpg(), 'club1');
      expect(up.status).toBe(201);
      const { ticket } = (await up.json()) as ExpenseTicketResponse;
      const read = await send('coach1', 'GET', `/club1/tickets/${ticket.id}`);
      expect(read.status).toBe(200);
      const del = await send('coach1', 'DELETE', `/club1/tickets/${ticket.id}`);
      expect(del.status).toBe(204);
    });

    it('un autre coach reçoit 404 pour ajouter, lire et retirer', async () => {
      const up = await upload('coach1', jpg(), 'club1');
      expect(up.status).toBe(201);
      const { ticket } = (await up.json()) as ExpenseTicketResponse;
      const res = [
        await upload('coach2', jpg(), 'club1'),
        await send('coach2', 'GET', `/club1/tickets/${ticket.id}`),
        await send('coach2', 'DELETE', `/club1/tickets/${ticket.id}`),
      ];
      expect(res.map((r) => r.status)).toEqual([404, 404, 404]);
      expect(await code(res[0])).toBe('EXPENSE_REPORT_NOT_FOUND');
    });
  });

  describe('POST /:id/tickets', () => {
    it('un coach ajoute une photo à une note de son équipe', async () => {
      const res = await upload('coach1', jpg());
      expect(res.status).toBe(201);
      const { ticket } = (await res.json()) as ExpenseTicketResponse;
      expect(ticket).toEqual({
        id: expect.any(String),
        fileName: 'IMG_2041.jpg',
        format: 'jpg',
        sizeBytes: JPEG.length,
      });
      expect(h.media.keys()).toEqual([`expense-tickets/${ticket.id}.jpg`]);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const detail = await send('coach1', 'GET', '/r1');
      const { report } = (await detail.json()) as ExpenseReportResponse;
      expect(report.tickets).toEqual([ticket]);
    });

    it('un PDF et un .jpeg sont admis', async () => {
      const pdf = await upload('coach1', jpg('reçu.pdf', PDF));
      const jpeg = await upload('coach1', jpg('photo.JPEG'));
      expect(((await pdf.json()) as ExpenseTicketResponse).ticket.format).toBe(
        'pdf',
      );
      expect(((await jpeg.json()) as ExpenseTicketResponse).ticket.format).toBe(
        'jpg',
      );
    });

    it('le nom affiché est nettoyé', async () => {
      const res = await upload('coach1', jpg('../../x/reçu été.jpg'));
      const { ticket } = (await res.json()) as ExpenseTicketResponse;
      expect(ticket.fileName).toBe('reçu été.jpg');
      expect(h.media.keys()).toEqual([`expense-tickets/${ticket.id}.jpg`]);
    });

    it.each(['scan.heic', 'dessin.svg'])(
      'extension refusée : 400 EXPENSE_TICKET_TYPE_REJECTED (%s)',
      async (name) => {
        const res = await upload('coach1', jpg(name));
        expect(res.status).toBe(400);
        expect(await code(res)).toBe('EXPENSE_TICKET_TYPE_REJECTED');
        expect(h.media.keys()).toEqual([]);
        expect(count()).toBe(0);
      },
    );

    it('contenu qui ne correspond pas : 400 EXPENSE_TICKET_CONTENT_REJECTED', async () => {
      const res = await upload('coach1', jpg('faux.pdf', PNG));
      expect(res.status).toBe(400);
      expect(await code(res)).toBe('EXPENSE_TICKET_CONTENT_REJECTED');
      expect(h.media.keys()).toEqual([]);
    });

    it('plus de 5 Mo : 413 EXPENSE_TICKET_TOO_LARGE', async () => {
      const big = new Uint8Array(5_000_001);
      big.set(JPEG);
      const res = await upload('coach1', jpg('gros.jpg', big));
      expect(res.status).toBe(413);
      expect(await code(res)).toBe('EXPENSE_TICKET_TOO_LARGE');
      expect(h.media.keys()).toEqual([]);
    });

    it('corps sans longueur annoncée mais trop gros : 413', async () => {
      const big = new Uint8Array(5_100_000);
      const res = await upload('coach1', null, 'r1', big);
      expect(res.status).toBe(413);
      expect(h.media.keys()).toEqual([]);
    });

    it('onzième ticket : 409 EXPENSE_TICKET_LIMIT_REACHED', async () => {
      for (let i = 0; i < 10; i++) {
        h.seed.ticket({ id: `k${i}`, reportId: 'r1' });
      }
      const before = h.media.keys();
      const res = await upload('coach1', jpg());
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('EXPENSE_TICKET_LIMIT_REACHED');
      expect(h.media.keys()).toEqual(before);
      expect(count()).toBe(10);
    });

    it('dixième ticket ajouté entre les contrôles et l’écriture : 409 EXPENSE_TICKET_LIMIT_REACHED, objet retiré', async () => {
      for (let i = 0; i < 9; i++) {
        h.seed.ticket({ id: `k${i}`, reportId: 'r1' });
      }
      const before = h.media.keys();
      racing(
        'addTicket',
        `INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes)
         VALUES ('k9', 'r1', 'x.jpg', 'jpg', 10)`,
      );
      const res = await upload('coach1', jpg());
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('EXPENSE_TICKET_LIMIT_REACHED');
      expect(h.media.keys()).toEqual(before);
      expect(count()).toBe(10);
    });

    it('note payée entre les contrôles et l’écriture : 409 EXPENSE_REPORT_PAID, objet retiré', async () => {
      racing('addTicket', PAY_R1);
      const res = await upload('coach1', jpg());
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('EXPENSE_REPORT_PAID');
      expect(h.media.keys()).toEqual([]);
      expect(count()).toBe(0);
    });

    it('note supprimée entre les contrôles et l’écriture : 404, objet retiré', async () => {
      racing('addTicket', `DELETE FROM expense_reports WHERE id = 'r1'`);
      const res = await upload('coach1', jpg());
      expect(res.status).toBe(404);
      expect(await code(res)).toBe('EXPENSE_REPORT_NOT_FOUND');
      expect(h.media.keys()).toEqual([]);
    });

    it('note payée : 409 EXPENSE_REPORT_PAID', async () => {
      h.seed.expenseReport({
        id: 'r3',
        teamId: 't1',
        paid: { on: '2026-05-02', by: 'admin', byName: 'Bureau' },
      });
      const res = await upload('coach1', jpg(), 'r3');
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('EXPENSE_REPORT_PAID');
      expect(h.media.keys()).toEqual([]);
    });

    it('champ file absent : 400', async () => {
      const res = await upload('coach1', null);
      expect(res.status).toBe(400);
      expect(h.media.keys()).toEqual([]);
    });

    it('coach hors périmètre : 404', async () => {
      const res = await upload('coach2', jpg());
      expect(res.status).toBe(404);
      expect(await code(res)).toBe('EXPENSE_REPORT_NOT_FOUND');
      expect(h.media.keys()).toEqual([]);
    });

    it('anonyme : 401', async () => {
      const res = await h.request('/api/expense-reports/r1/tickets', {
        method: 'POST',
        body: new FormData(),
      });
      expect(res.status).toBe(401);
    });

    describe('plafond de stockage', () => {
      beforeEach(() => {
        h.seed.ticket({ id: 'old', reportId: 'r2', sizeBytes: 1000 });
      });

      it('refuse l’ajout qui ferait dépasser le plafond : 409 STORAGE_FULL', async () => {
        h.setVar('EXPENSE_TICKETS_MAX_BYTES', String(1000 + JPEG.length - 1));
        const res = await upload('coach1', jpg());
        expect(res.status).toBe(409);
        const { error } = (await res.json()) as {
          error: { code: string; message: string };
        };
        expect(error).toMatchObject({
          code: 'STORAGE_FULL',
          message: FULL_MESSAGE,
        });
        expect(h.media.keys()).toEqual(['expense-tickets/old.jpg']);
      });

      it('accepte l’ajout qui atteint exactement le plafond', async () => {
        h.setVar('EXPENSE_TICKETS_MAX_BYTES', String(1000 + JPEG.length));
        expect((await upload('coach1', jpg())).status).toBe(201);
      });

      it.each([undefined, 'abc', '-5'])(
        'plafond absent ou illisible (%s) : tout ajout est refusé',
        async (value) => {
          h.setVar('EXPENSE_TICKETS_MAX_BYTES', value);
          const res = await upload('coach1', jpg());
          expect(res.status).toBe(409);
          expect(await code(res)).toBe('STORAGE_FULL');
        },
      );

      it('la note reste enregistrable sans ticket quand le stockage est plein', async () => {
        h.setVar('EXPENSE_TICKETS_MAX_BYTES', '0');
        await h.loginAs('coach1');
        const res = await h.request('/api/expense-reports', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            teamId: 't1',
            place: 'Bayonne',
            tripDate: '2026-05-01',
            eventId: null,
            payeeUserId: 'coach1',
            lines: [
              {
                type: 'fuel',
                otherLabel: null,
                amountCents: 1000,
                comment: null,
              },
            ],
          }),
        });
        expect(res.status).toBe(201);
      });
    });

    it('R2 en panne à l’écriture : 502 STORAGE_UNAVAILABLE, aucune ligne en base', async () => {
      h.media.failingPut = true;
      const res = await upload('coach1', jpg());
      expect(res.status).toBe(502);
      expect(await code(res)).toBe('STORAGE_UNAVAILABLE');
      expect(count()).toBe(0);
    });

    it('si l’écriture en base échoue, l’objet est retiré', async () => {
      h.db.exec(
        `CREATE TRIGGER no_tickets BEFORE INSERT ON expense_report_tickets
         BEGIN SELECT RAISE(ABORT, 'boom'); END`,
      );
      const res = await upload('coach1', jpg());
      expect(res.status).toBe(502);
      expect(h.media.keys()).toEqual([]);
    });
  });

  describe('GET /:id/tickets/:ticketId', () => {
    beforeEach(() => {
      h.seed.ticket({
        id: 'k1',
        reportId: 'r1',
        fileName: 'reçu été.jpg',
        format: 'jpg',
        bytes: JPEG,
      });
      h.seed.ticket({ id: 'k2', reportId: 'r2' });
    });

    it('un coach de l’équipe ouvre le ticket', async () => {
      const res = await send('coach1', 'GET', '/r1/tickets/k1');
      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG);
      expect(res.headers.get('content-type')).toBe('image/jpeg');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('content-disposition')).toBe(
        `inline; filename="re_u _t_.jpg"; filename*=UTF-8''re%C3%A7u%20%C3%A9t%C3%A9.jpg`,
      );
    });

    it('le bureau aussi', async () => {
      expect((await send('admin', 'GET', '/r1/tickets/k1')).status).toBe(200);
    });

    it('coach d’une autre équipe, ticket d’une autre note, ticket inconnu : 404', async () => {
      expect((await send('coach2', 'GET', '/r1/tickets/k1')).status).toBe(404);
      const other = await send('coach1', 'GET', '/r1/tickets/k2');
      expect(other.status).toBe(404);
      expect(await code(other)).toBe('EXPENSE_TICKET_NOT_FOUND');
      expect((await send('coach1', 'GET', '/r1/tickets/nope')).status).toBe(
        404,
      );
    });

    it('anonyme : 401', async () => {
      const res = await h.request('/api/expense-reports/r1/tickets/k1');
      expect(res.status).toBe(401);
    });

    it('objet absent du bucket : 404 EXPENSE_TICKET_NOT_FOUND', async () => {
      await h.media.delete('expense-tickets/k1.jpg');
      const res = await send('coach1', 'GET', '/r1/tickets/k1');
      expect(res.status).toBe(404);
      expect(await code(res)).toBe('EXPENSE_TICKET_NOT_FOUND');
    });

    it('R2 en panne : 502', async () => {
      h.media.failing = true;
      const res = await send('coach1', 'GET', '/r1/tickets/k1');
      expect(res.status).toBe(502);
      expect(await code(res)).toBe('STORAGE_UNAVAILABLE');
    });

    it('aucune route publique ne lit le préfixe', async () => {
      const docs = await h.request(
        '/api/public/registration/documents/..%2Fexpense-tickets%2Fk1.pdf',
      );
      const logos = await h.request(
        '/api/public/partners/logos/..%2Fexpense-tickets%2Fk1.jpg',
      );
      expect(docs.status).toBe(404);
      expect(logos.status).toBe(404);
      expect(
        h.media.requestedKeys.filter((k) => k.startsWith('expense-tickets/')),
      ).toEqual([]);
    });
  });

  describe('DELETE /:id/tickets/:ticketId', () => {
    beforeEach(() => {
      h.seed.ticket({ id: 'k1', reportId: 'r1' });
    });

    it('retire le ticket et son objet', async () => {
      const res = await send('coach1', 'DELETE', '/r1/tickets/k1');
      expect(res.status).toBe(204);
      expect(count()).toBe(0);
      expect(h.media.keys()).toEqual([]);
    });

    it('note payée : 409', async () => {
      h.seed.expenseReport({
        id: 'r3',
        teamId: 't1',
        paid: { on: '2026-05-02', by: 'admin', byName: 'Bureau' },
      });
      h.seed.ticket({ id: 'k3', reportId: 'r3' });
      const res = await send('coach1', 'DELETE', '/r3/tickets/k3');
      expect(res.status).toBe(409);
      expect(count()).toBe(2);
    });

    it('note payée entre la lecture et la suppression : 409, ticket et objet restent', async () => {
      racing('removeTicket', PAY_R1);
      const res = await send('coach1', 'DELETE', '/r1/tickets/k1');
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('EXPENSE_REPORT_PAID');
      expect(count()).toBe(1);
      expect(h.media.keys()).toEqual(['expense-tickets/k1.jpg']);
    });

    it('ticket retiré entre la lecture et la suppression : 404 EXPENSE_TICKET_NOT_FOUND', async () => {
      racing(
        'removeTicket',
        `DELETE FROM expense_report_tickets WHERE id = 'k1'`,
      );
      const res = await send('coach1', 'DELETE', '/r1/tickets/k1');
      expect(res.status).toBe(404);
      expect(await code(res)).toBe('EXPENSE_TICKET_NOT_FOUND');
    });

    it('R2 en panne : 204, la ligne part, la clé orpheline est journalisée', async () => {
      h.media.failingDelete = true;
      const res = await send('coach1', 'DELETE', '/r1/tickets/k1');
      expect(res.status).toBe(204);
      expect(count()).toBe(0);
      expect(logged()).toContainEqual(['expense-tickets/k1.jpg']);
    });

    it('hors périmètre : 404', async () => {
      expect((await send('coach2', 'DELETE', '/r1/tickets/k1')).status).toBe(
        404,
      );
      expect(count()).toBe(1);
    });

    it('ticket inconnu : 404 EXPENSE_TICKET_NOT_FOUND', async () => {
      const res = await send('coach1', 'DELETE', '/r1/tickets/nope');
      expect(res.status).toBe(404);
      expect(await code(res)).toBe('EXPENSE_TICKET_NOT_FOUND');
    });
  });

  describe('suppression d’une note', () => {
    beforeEach(() => {
      h.seed.ticket({ id: 'k1', reportId: 'r1' });
      h.seed.ticket({ id: 'k2', reportId: 'r1', format: 'pdf' });
    });

    it('supprimer une note supprime ses objets R2', async () => {
      const res = await send('coach1', 'DELETE', '/r1');
      expect(res.status).toBe(204);
      expect(h.media.keys()).toEqual([]);
      expect(count()).toBe(0);
    });

    it('R2 en panne : 204, la note part, les clés orphelines sont journalisées', async () => {
      h.media.failingDelete = true;
      const res = await send('coach1', 'DELETE', '/r1');
      expect(res.status).toBe(204);
      expect(count()).toBe(0);
      expect((await send('coach1', 'GET', '/r1')).status).toBe(404);
      expect(logged()).toContainEqual([
        'expense-tickets/k1.jpg',
        'expense-tickets/k2.pdf',
      ]);
    });

    it('un ticket ajouté entre la lecture et la suppression part aussi de R2', async () => {
      racing(
        'delete',
        `INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes)
         VALUES ('k3', 'r1', 'x.png', 'png', 10)`,
      );
      await h.media.put('expense-tickets/k3.png', new Uint8Array([1]));
      const res = await send('coach1', 'DELETE', '/r1');
      expect(res.status).toBe(204);
      expect(h.media.keys()).toEqual([]);
    });

    it('note payée entre la lecture et la suppression : 409, ses objets R2 restent', async () => {
      racing('delete', PAY_R1);
      const res = await send('coach1', 'DELETE', '/r1');
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('EXPENSE_REPORT_PAID');
      expect(count()).toBe(2);
      expect(h.media.keys()).toEqual([
        'expense-tickets/k1.jpg',
        'expense-tickets/k2.pdf',
      ]);
    });
  });
});
