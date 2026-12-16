import type {
  ExpenseReportResponse,
  ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const NOT_FOUND = {
  error: {
    code: 'EXPENSE_REPORT_NOT_FOUND',
    message: 'Note de frais introuvable.',
  },
};

describe('GET /api/expense-reports (lecture par périmètre)', () => {
  let h: SqliteHarness;

  const list = async (user: string, query = '') => {
    await h.loginAs(user);
    return h.request(`/api/expense-reports${query}`);
  };
  const detail = async (user: string, id: string) => {
    await h.loginAs(user);
    return h.request(`/api/expense-reports/${id}`);
  };
  const ids = async (res: Response) =>
    ((await res.json()) as ExpenseReportsResponse).reports.map((r) => r.id);

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.team('t3', 'Seniors');
    h.seed.account({ id: 'coach1', roles: ['coach'], coached: ['t1', 't2'] });
    h.seed.account({ id: 'coach3', roles: ['coach'], coached: ['t3'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({
      id: 'both',
      roles: ['coach', 'bureau-admin'],
      coached: ['t3'],
    });
    h.seed.account({ id: 'ex-coach', roles: [], coached: ['t1'] });
    h.seed.account({ id: 'player', roles: ['joueur'] });
    h.seed.event({
      id: 'm1',
      teamId: 't1',
      type: 'match',
      startsAt: '2026-11-22T14:00',
      location: 'Stade de Bayonne',
    });
    h.seed.expenseReport({
      id: 'r1',
      teamId: 't1',
      place: 'Bayonne',
      tripDate: '2026-11-22',
      eventId: 'm1',
      createdAt: '2026-11-23T08:00:00.000Z',
      lines: [
        { type: 'toll', otherLabel: null, amountCents: 4820, comment: null },
        { type: 'rental', otherLabel: null, amountCents: 5900, comment: null },
        { type: 'fuel', otherLabel: null, amountCents: 3200, comment: null },
        { type: 'hotel', otherLabel: null, amountCents: 2900, comment: null },
        {
          type: 'other',
          otherLabel: 'Goûter',
          amountCents: 810,
          comment: 'Goûter des joueurs',
        },
      ],
    });
    h.seed.ticket({
      id: 'k1',
      reportId: 'r1',
      fileName: 'peage.jpg',
      sizeBytes: 1000,
    });
    h.seed.ticket({
      id: 'k2',
      reportId: 'r1',
      fileName: 'facture.pdf',
      format: 'pdf',
      sizeBytes: 2500,
    });
    h.seed.expenseReport({
      id: 'r2',
      teamId: 't2',
      tripDate: '2026-11-15',
    });
    h.seed.expenseReport({
      id: 'r3',
      teamId: 't3',
      tripDate: '2026-11-16',
      paid: { on: '2026-11-20', by: 'admin', byName: 'Admin Test' },
      exportedOn: '2026-11-21',
    });
    h.seed.expenseReport({
      id: 'r4',
      teamId: 't1',
      tripDate: '2026-11-22',
      createdAt: '2026-11-23T09:00:00.000Z',
    });
  });

  it('un coach liste les notes de ses équipes, de la plus récente à la plus ancienne', async () => {
    const res = await list('coach1', '?scope=coach');
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExpenseReportsResponse;
    expect(body.reports.map((r) => r.id)).toEqual(['r4', 'r1', 'r2']);
    expect(body.teams).toEqual([
      { id: 't2', name: 'U12' },
      { id: 't1', name: 'U15' },
    ]);
    expect(body.storage).toBeNull();
    expect(body.ticketStorageFull).toBe(false);
    const r1 = body.reports.find((r) => r.id === 'r1');
    expect(r1).toMatchObject({
      teamName: 'U15',
      match: {
        id: 'm1',
        startsAt: '2026-11-22T14:00',
        location: 'Stade de Bayonne',
      },
      totalCents: 17630,
      state: 'unpaid',
      ticketCount: 2,
    });
    expect(r1).not.toHaveProperty('lines');
  });

  it('sans paramètre, la portée est coach', async () => {
    expect(await ids(await list('coach1'))).toEqual(['r4', 'r1', 'r2']);
  });

  it('le bureau liste toutes les notes, toutes les équipes et le stockage', async () => {
    const res = await list('admin', '?scope=bureau');
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExpenseReportsResponse;
    expect(body.reports).toHaveLength(4);
    expect(body.teams.map((t) => t.id).sort()).toEqual(['t1', 't2', 't3']);
    expect(body.storage).toEqual({ usedBytes: 3500, limitBytes: 1000000000 });
    const r3 = body.reports.find((r) => r.id === 'r3');
    expect(r3).toMatchObject({
      state: 'paid',
      paidOn: '2026-11-20',
      exportedOn: '2026-11-21',
    });
  });

  it('un compte coach et bureau garde la portée demandée', async () => {
    const coach = await list('both', '?scope=coach');
    expect(await ids(coach.clone())).toEqual(['r3']);
    expect(((await coach.json()) as ExpenseReportsResponse).storage).toBeNull();
    const bureau = await list('both', '?scope=bureau');
    expect((await ids(bureau)).length).toBe(4);
  });

  it('scope=bureau sans le rôle bureau-admin : 403', async () => {
    expect((await list('coach1', '?scope=bureau')).status).toBe(403);
  });

  it('scope=coach sans le rôle coach : 403', async () => {
    expect((await list('admin', '?scope=coach')).status).toBe(403);
  });

  it('scope inconnu : 400 VALIDATION_ERROR', async () => {
    const res = await list('coach1', '?scope=tous');
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('un coach sans équipe coachée reçoit des listes vides', async () => {
    h.seed.account({ id: 'idle-coach', roles: ['coach'] });
    const res = await list('idle-coach', '?scope=coach');
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExpenseReportsResponse;
    expect(body.reports).toEqual([]);
    expect(body.teams).toEqual([]);
  });

  it('ni coach ni bureau : 403', async () => {
    expect((await list('player')).status).toBe(403);
    expect((await list('ex-coach')).status).toBe(403);
    expect((await detail('player', 'r1')).status).toBe(403);
  });

  it('anonyme : 401', async () => {
    expect((await h.request('/api/expense-reports')).status).toBe(401);
    expect((await h.request('/api/expense-reports/r1')).status).toBe(401);
  });

  it('le détail porte dépenses et tickets', async () => {
    const res = await detail('coach1', 'r1');
    expect(res.status).toBe(200);
    const { report } = (await res.json()) as ExpenseReportResponse;
    expect(report.lines.map((l) => l.type)).toEqual([
      'toll',
      'rental',
      'fuel',
      'hotel',
      'other',
    ]);
    expect(report.lines[4]).toEqual({
      type: 'other',
      otherLabel: 'Goûter',
      amountCents: 810,
      comment: 'Goûter des joueurs',
    });
    expect(report.tickets).toEqual([
      { id: 'k1', fileName: 'peage.jpg', format: 'jpg', sizeBytes: 1000 },
      { id: 'k2', fileName: 'facture.pdf', format: 'pdf', sizeBytes: 2500 },
    ]);
  });

  it('un coach d’une autre équipe reçoit 404, comme pour une note inconnue', async () => {
    for (const id of ['r1', 'inconnue']) {
      const res = await detail('coach3', id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(NOT_FOUND);
    }
  });

  it('un coach retiré de l’équipe ne voit plus ses notes', async () => {
    h.db
      .prepare(
        `DELETE FROM user_teams WHERE user_id = 'coach1' AND team_id = 't1'`,
      )
      .run();
    expect(await ids(await list('coach1'))).toEqual(['r2']);
    expect((await detail('coach1', 'r1')).status).toBe(404);
  });

  it('le stockage plein est signalé à tous', async () => {
    h.setVar('EXPENSE_TICKETS_MAX_BYTES', '1');
    const body = (await (
      await list('coach1')
    ).json()) as ExpenseReportsResponse;
    expect(body.ticketStorageFull).toBe(true);
    expect(body.storage).toBeNull();
  });

  it('toute réponse est no-store', async () => {
    expect((await list('coach1')).headers.get('cache-control')).toBe(
      'no-store',
    );
    expect((await list('player')).headers.get('cache-control')).toBe(
      'no-store',
    );
    expect((await detail('coach3', 'r1')).headers.get('cache-control')).toBe(
      'no-store',
    );
  });

  describe('notes Club', () => {
    beforeEach(() => {
      h.seed.account({ id: 'coachless', roles: ['coach'] });
      h.seed.expenseReport({
        id: 'club1',
        teamId: null,
        purpose: 'Formation arbitre N1',
        tripDate: '2026-11-18',
        createdBy: 'coach1',
      });
      h.seed.expenseReport({
        id: 'club2',
        teamId: null,
        tripDate: '2026-11-17',
        createdBy: 'admin',
      });
      h.seed.expenseReport({
        id: 'clubOrphan',
        teamId: null,
        tripDate: '2026-11-14',
        createdBy: null,
      });
      h.seed.expenseReport({
        id: 'clubLess',
        teamId: null,
        tripDate: '2026-11-10',
        createdBy: 'coachless',
      });
    });

    it('le coach reçoit ses notes d’équipe et ses notes Club, mêlées par date décroissante', async () => {
      const res = await list('coach1');
      expect(await ids(res)).toEqual(['r4', 'r1', 'club1', 'r2']);
    });

    it('un autre coach ne reçoit aucune note Club', async () => {
      expect(await ids(await list('coach3'))).toEqual(['r3']);
    });

    it('un coach sans équipe reçoit les notes Club qu’il a déposées', async () => {
      const body = (await (
        await list('coachless')
      ).json()) as ExpenseReportsResponse;
      expect(body.reports.map((r) => r.id)).toEqual(['clubLess']);
      expect(body.teams).toEqual([]);
    });

    it('le bureau reçoit toutes les notes Club, sans équipe ni lieu, avec motif et déposant', async () => {
      const body = (await (
        await list('admin', '?scope=bureau')
      ).json()) as ExpenseReportsResponse;
      const clubs = body.reports.filter((r) => r.teamId === null);
      expect(clubs.map((r) => r.id)).toEqual([
        'club1',
        'club2',
        'clubOrphan',
        'clubLess',
      ]);
      expect(clubs[0]).toMatchObject({
        teamName: null,
        place: null,
        purpose: 'Formation arbitre N1',
        createdById: 'coach1',
      });
      expect(clubs[2]).toMatchObject({
        teamId: null,
        teamName: null,
        place: null,
        createdById: null,
      });
      expect(clubs[2].purpose).toBeTruthy();
    });

    it('le détail d’une note Club : 200 pour son déposant et le bureau, 404 pour un autre coach', async () => {
      expect((await detail('coach1', 'club1')).status).toBe(200);
      expect((await detail('admin', 'club1')).status).toBe(200);
      const res = await detail('coach3', 'club1');
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(NOT_FOUND);
    });

    it('le détail d’une note Club d’un autre dépôt est introuvable pour le coach', async () => {
      expect((await detail('coach1', 'club2')).status).toBe(404);
    });

    it('une note Club sans déposant n’est visible que du bureau', async () => {
      expect((await detail('coach1', 'clubOrphan')).status).toBe(404);
      expect((await detail('coach3', 'clubOrphan')).status).toBe(404);
      const res = await detail('admin', 'clubOrphan');
      expect(res.status).toBe(200);
      expect(
        ((await res.json()) as ExpenseReportResponse).report,
      ).toMatchObject({ teamId: null, createdById: null });
    });
  });
});
