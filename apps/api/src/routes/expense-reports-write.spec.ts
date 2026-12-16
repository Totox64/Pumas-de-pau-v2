import type {
  ExpenseFormOptionsResponse,
  ExpenseLineDto,
  ExpenseReportResponse,
} from '@pumas/shared-contracts';
import { addDays, clubToday } from '@pumas/shared-contracts';
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const today = clubToday();
const at = (offset: number, time = '14:00') =>
  `${addDays(today, offset)}T${time}`;
const line = (over: Partial<ExpenseLineDto> = {}): ExpenseLineDto => ({
  type: 'fuel',
  otherLabel: null,
  amountCents: 1000,
  comment: null,
  ...over,
});

describe('notes de frais : formulaire, dépôt, modification, suppression', () => {
  let h: SqliteHarness;

  const get = async (user: string, path: string) => {
    await h.loginAs(user);
    return h.request(`/api/expense-reports${path}`);
  };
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
  const input = (over: Record<string, unknown> = {}) => ({
    teamId: 't1',
    place: 'Bayonne',
    purpose: null,
    tripDate: addDays(today, -3),
    eventId: null,
    payeeUserId: 'coach1',
    lines: [line()],
    ...over,
  });
  const code = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;
  const count = (sql: string) => (h.db.prepare(sql).get() as { n: number }).n;

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.account({
      id: 'coach1',
      firstName: 'Anne',
      lastName: 'Etcheverry',
      roles: ['coach'],
      coached: ['t1'],
    });
    h.seed.account({
      id: 'coach1b',
      firstName: 'Marc',
      lastName: 'Darrigrand',
      roles: ['coach', 'joueur'],
      coached: ['t1'],
      played: ['t1'],
    });
    h.seed.account({ id: 'coach2', roles: ['coach'], coached: ['t2'] });
    h.seed.account({
      id: 'admin',
      firstName: 'Bureau',
      lastName: 'Admin',
      roles: ['bureau-admin'],
    });
    h.seed.account({
      id: 'both',
      roles: ['coach', 'bureau-admin'],
      coached: ['t2'],
    });
    h.seed.account({
      id: 'p-adult',
      firstName: 'Luc',
      lastName: 'Bernard',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'p-minor',
      birthDate: '2015-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({
      id: 'par1',
      firstName: 'Pierre',
      lastName: 'Haurie',
    });
    h.seed.account({
      id: 'par2',
      firstName: 'Julie',
      lastName: 'Lassalle',
    });
    h.seed.link('p-minor', 'par1');
    h.seed.link('p-minor', 'par2');
    h.seed.link('p-minor', 'p-adult');
    h.seed.account({
      id: 'p-noaccess',
      lastName: 'Camus',
      email: null,
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'par3', firstName: 'Zoé', lastName: 'Zabal' });
    h.seed.link('p-noaccess', 'par3');
    h.seed.account({
      id: 'p-grown',
      lastName: 'Dupont',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'par4' });
    h.seed.link('p-grown', 'par4');
    h.seed.account({
      id: 'minor-coach',
      birthDate: '2012-01-01',
      roles: ['coach'],
      coached: ['t1'],
    });
    h.seed.account({ id: 'par-other', roles: [] });
    h.seed.account({
      id: 'p-other-minor',
      birthDate: '2015-01-01',
      roles: ['joueur'],
      played: ['t2'],
    });
    h.seed.link('p-other-minor', 'par-other');

    h.seed.event({
      id: 'm-recent',
      teamId: 't1',
      type: 'match',
      startsAt: at(-3),
      location: 'Stade de Bayonne',
    });
    h.seed.event({
      id: 'm-91',
      teamId: 't1',
      type: 'match',
      startsAt: at(-91),
    });
    h.seed.event({
      id: 'm-93',
      teamId: 't1',
      type: 'match',
      startsAt: at(-93),
    });
    h.seed.event({
      id: 'm-next',
      teamId: 't1',
      type: 'match',
      startsAt: at(2),
    });
    h.seed.event({
      id: 'training',
      teamId: 't1',
      type: 'entrainement',
      startsAt: at(-1),
    });
    h.seed.event({ id: 'm-t2', teamId: 't2', type: 'match', startsAt: at(-2) });
  });

  describe('GET /form-options', () => {
    const options = async (user: string, query = '?teamId=t1') => {
      const res = await get(user, `/form-options${query}`);
      return {
        res,
        body: (await res.clone().json()) as ExpenseFormOptionsResponse,
      };
    };

    it('un coach reçoit les matchs de l’équipe sur 92 jours, du plus récent au plus ancien', async () => {
      const { res, body } = await options('coach1');
      expect(res.status).toBe(200);
      expect(body.matches.map((m) => m.id)).toEqual(['m-recent', 'm-91']);
      expect(body.matches[0]).toEqual({
        id: 'm-recent',
        startsAt: at(-3),
        location: 'Stade de Bayonne',
      });
    });

    it('un coach reçoit l’entourage de l’équipe, groupé, sans mineur', async () => {
      const { body } = await options('coach1');
      expect(body.payees.map((p) => [p.group, p.userId])).toEqual([
        ['coaches', 'coach1b'],
        ['coaches', 'coach1'],
        ['players', 'p-adult'],
        ['players', 'p-noaccess'],
        ['players', 'p-grown'],
        ['parents', 'par1'],
        ['parents', 'par2'],
        ['parents', 'par3'],
      ]);
      const ids = body.payees.map((p) => p.userId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(body.payees[0]).toEqual({
        userId: 'coach1b',
        firstName: 'Marc',
        lastName: 'Darrigrand',
        group: 'coaches',
      });
    });

    it('le bureau reçoit tous les comptes majeurs, groupe accounts, sans lien avec l’équipe', async () => {
      const { body } = await options('admin');
      const ids = body.payees.map((p) => p.userId);
      expect(new Set(body.payees.map((p) => p.group))).toEqual(
        new Set(['accounts']),
      );
      expect(ids).toContain('coach2');
      expect(ids).toContain('par-other');
      expect(ids).not.toContain('p-minor');
      expect(ids).not.toContain('minor-coach');
      expect(ids).not.toContain('p-other-minor');
    });

    it('un compte coach et bureau reçoit la liste du bureau', async () => {
      const { body } = await options('both', '?teamId=t1');
      expect(body.payees.every((p) => p.group === 'accounts')).toBe(true);
      expect(body.payees.map((p) => p.userId)).toContain('admin');
    });

    it('un coach d’une autre équipe : 403 TEAM_FORBIDDEN', async () => {
      const { res } = await options('coach2');
      expect(res.status).toBe(403);
      expect(await code(res)).toBe('TEAM_FORBIDDEN');
    });

    it('sans teamId (Club) : aucun match, entourage des équipes du coach réuni sans doublon et sans mineur', async () => {
      h.seed.account({
        id: 'multi',
        firstName: 'Zed',
        lastName: 'Zorro',
        roles: ['coach'],
        coached: ['t1', 't2'],
      });
      const { res, body } = await options('multi', '');
      expect(res.status).toBe(200);
      expect(body.matches).toEqual([]);
      const ids = body.payees.map((p) => p.userId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(body.payees.find((p) => p.userId === 'multi')?.group).toBe(
        'coaches',
      );
      for (const id of ['coach1', 'coach2', 'p-adult', 'par1', 'par3']) {
        expect(ids).toContain(id);
      }
      for (const id of ['p-minor', 'minor-coach', 'p-other-minor']) {
        expect(ids).not.toContain(id);
      }
      expect((await options('multi', '?teamId=')).body.matches).toEqual([]);
    });

    it('sans teamId, un coach sans équipe ne reçoit que lui-même', async () => {
      h.seed.account({ id: 'coachless', roles: ['coach'] });
      const { body } = await options('coachless', '');
      expect(body.payees.map((p) => [p.group, p.userId])).toEqual([
        ['coaches', 'coachless'],
      ]);
    });

    it('sans teamId, le bureau reçoit tous les comptes majeurs', async () => {
      const { body } = await options('admin', '');
      expect(body.matches).toEqual([]);
      expect(new Set(body.payees.map((p) => p.group))).toEqual(
        new Set(['accounts']),
      );
      expect(body.payees.map((p) => p.userId)).toContain('par-other');
      expect(body.payees.map((p) => p.userId)).not.toContain('p-minor');
    });
  });

  describe('POST /expense-reports', () => {
    it('un coach dépose une note pour son équipe', async () => {
      const res = await send(
        'coach1',
        'POST',
        '',
        input({
          eventId: 'm-recent',
          payeeUserId: 'coach1b',
          lines: [line(), line({ type: 'toll', amountCents: 2550 })],
        }),
      );
      expect(res.status).toBe(201);
      const { report } = (await res.json()) as ExpenseReportResponse;
      expect(report).toMatchObject({
        teamId: 't1',
        teamName: 'U15',
        state: 'unpaid',
        createdByName: 'Anne Etcheverry',
        payeeUserId: 'coach1b',
        payeeName: 'Marc Darrigrand',
        totalCents: 3550,
        match: { id: 'm-recent', location: 'Stade de Bayonne' },
      });
      expect(report.lines).toHaveLength(2);
      expect((await get('coach1', `/${report.id}`)).status).toBe(200);
    });

    describe('note Club', () => {
      it('un joueur seul ne dépose pas de note Club : 403', async () => {
        const res = await send(
          'p-adult',
          'POST',
          '',
          input({ teamId: null, place: null, purpose: 'Formation' }),
        );
        expect(res.status).toBe(403);
      });

      it('anonyme : 401', async () => {
        const res = await h.request('/api/expense-reports', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(
            input({ teamId: null, place: null, purpose: 'Formation' }),
          ),
        });
        expect(res.status).toBe(401);
      });

      const club = (over: Record<string, unknown> = {}) =>
        input({
          teamId: null,
          place: null,
          purpose: 'Formation arbitre N1',
          ...over,
        });

      it('un coach dépose une note Club', async () => {
        const res = await send('coach1', 'POST', '', club());
        expect(res.status).toBe(201);
        const { report } = (await res.json()) as ExpenseReportResponse;
        expect(report).toMatchObject({
          teamId: null,
          teamName: null,
          purpose: 'Formation arbitre N1',
          place: null,
          createdById: 'coach1',
        });
        expect((await get('coach1', `/${report.id}`)).status).toBe(200);
      });

      it('un coach sans équipe dépose une note Club pour lui-même', async () => {
        h.seed.account({ id: 'coachless', roles: ['coach'] });
        const res = await send(
          'coachless',
          'POST',
          '',
          club({ payeeUserId: 'coachless' }),
        );
        expect(res.status).toBe(201);
      });

      it('le bureau dépose une note Club', async () => {
        const res = await send(
          'admin',
          'POST',
          '',
          club({ payeeUserId: 'admin' }),
        );
        expect(res.status).toBe(201);
      });

      it('un match sur une note Club : 400', async () => {
        const res = await send(
          'coach1',
          'POST',
          '',
          club({ eventId: 'm-recent' }),
        );
        expect(res.status).toBe(400);
        expect(await code(res)).toBe('VALIDATION_ERROR');
      });

      it('un motif sur une note d’équipe : 400', async () => {
        const res = await send(
          'coach1',
          'POST',
          '',
          input({ purpose: 'Motif' }),
        );
        expect(res.status).toBe(400);
        expect(await code(res)).toBe('VALIDATION_ERROR');
      });

      it('un joueur majeur d’une équipe non coachée : 400', async () => {
        h.seed.account({
          id: 'p-t2',
          roles: ['joueur'],
          played: ['t2'],
        });
        const res = await send(
          'coach1',
          'POST',
          '',
          club({ payeeUserId: 'p-t2' }),
        );
        expect(res.status).toBe(400);
      });

      it('l’entourage d’une autre de ses équipes est accepté', async () => {
        h.seed.account({
          id: 'multi',
          roles: ['coach'],
          coached: ['t1', 't2'],
        });
        const res = await send(
          'multi',
          'POST',
          '',
          club({ payeeUserId: 'coach2' }),
        );
        expect(res.status).toBe(201);
      });
    });

    it('un payeeName envoyé avec une personne du club est refusé', async () => {
      const res = await send(
        'coach1',
        'POST',
        '',
        input({ payeeName: 'Quelqu’un' }),
      );
      expect(res.status).toBe(400);
    });

    it('nom libre', async () => {
      const res = await send(
        'coach1',
        'POST',
        '',
        input({ payeeUserId: null, payeeName: ' Paul Martin ' }),
      );
      expect(res.status).toBe(201);
      const { report } = (await res.json()) as ExpenseReportResponse;
      expect(report.payeeName).toBe('Paul Martin');
      expect(report.payeeUserId).toBeNull();
    });

    it('le bureau dépose pour toute équipe', async () => {
      const res = await send(
        'admin',
        'POST',
        '',
        input({ teamId: 't2', payeeUserId: 'coach2' }),
      );
      expect(res.status).toBe(201);
      const { report } = (await res.json()) as ExpenseReportResponse;
      expect(report.createdByName).toBe('Bureau Admin');
    });

    it('équipe non coachée : 403 TEAM_FORBIDDEN', async () => {
      const res = await send(
        'coach1',
        'POST',
        '',
        input({ teamId: 't2', payeeUserId: null, payeeName: 'X' }),
      );
      expect(res.status).toBe(403);
      expect(await code(res)).toBe('TEAM_FORBIDDEN');
    });

    it('équipe inconnue (bureau) : 400', async () => {
      const res = await send(
        'admin',
        'POST',
        '',
        input({ teamId: 'nope', payeeUserId: null, payeeName: 'X' }),
      );
      expect(res.status).toBe(400);
    });

    it('personne hors de la liste proposée : 400', async () => {
      for (const payeeUserId of ['p-minor', 'minor-coach', 'par-other']) {
        const res = await send('coach1', 'POST', '', input({ payeeUserId }));
        expect(res.status).toBe(400);
        expect(await code(res)).toBe('VALIDATION_ERROR');
      }
      expect(count('SELECT COUNT(*) AS n FROM expense_reports')).toBe(0);
    });

    it('match d’une autre équipe ou entraînement : 400', async () => {
      for (const eventId of ['m-t2', 'training', 'unknown']) {
        const res = await send('coach1', 'POST', '', input({ eventId }));
        expect(res.status).toBe(400);
      }
    });

    it('corps invalide : 400', async () => {
      const bad = [
        input({ lines: [] }),
        input({ lines: Array.from({ length: 51 }, () => line()) }),
        input({ lines: [line({ amountCents: 0 })] }),
      ];
      for (const body of bad) {
        expect((await send('coach1', 'POST', '', body)).status).toBe(400);
      }
      expect(count('SELECT COUNT(*) AS n FROM expense_reports')).toBe(0);
    });

    it('une note de 50 dépenses s’enregistre et se relit dans l’ordre de saisie', async () => {
      const lines = Array.from({ length: 50 }, (_, i) =>
        line({ amountCents: i + 1 }),
      );
      const res = await send('coach1', 'POST', '', input({ lines }));
      expect(res.status).toBe(201);
      const { report } = (await res.json()) as ExpenseReportResponse;
      expect(report.lines.map((l) => l.amountCents)).toEqual(
        lines.map((l) => l.amountCents),
      );
      expect(report.totalCents).toBe((50 * 51) / 2);
    });
  });

  describe('PUT /expense-reports/:id', () => {
    beforeEach(() => {
      h.seed.expenseReport({
        id: 'r1',
        teamId: 't1',
        place: 'Pau',
        tripDate: '2026-05-01',
        payeeUserId: 'coach1',
        payeeName: 'Anne Etcheverry',
      });
    });

    it('modifie lieu, date, dépenses et total', async () => {
      const res = await send(
        'coach1',
        'PUT',
        '/r1',
        input({
          place: 'Dax',
          lines: [line({ amountCents: 700 }), line({ amountCents: 300 })],
        }),
      );
      expect(res.status).toBe(200);
      const { report } = (await res.json()) as ExpenseReportResponse;
      expect(report).toMatchObject({
        id: 'r1',
        place: 'Dax',
        tripDate: addDays(today, -3),
        totalCents: 1000,
      });
      expect(report.lines.map((l) => l.amountCents)).toEqual([700, 300]);
      const row = h.db
        .prepare('SELECT created_at, updated_at FROM expense_reports')
        .get() as { created_at: string; updated_at: string };
      expect(row.updated_at).not.toBe(row.created_at);
    });

    it('garde la personne déjà enregistrée même si elle n’est plus proposée', async () => {
      h.seed.account({
        id: 'gone',
        firstName: 'Ancien',
        lastName: 'Membre',
      });
      h.db
        .prepare(
          `UPDATE expense_reports SET payee_user_id = 'gone', payee_name = 'Nom recopié' WHERE id = 'r1'`,
        )
        .run();
      const res = await send(
        'coach1',
        'PUT',
        '/r1',
        input({ payeeUserId: 'gone' }),
      );
      expect(res.status).toBe(200);
      const { report } = (await res.json()) as ExpenseReportResponse;
      expect(report.payeeUserId).toBe('gone');
      expect(report.payeeName).toBe('Nom recopié');
    });

    it('garde le match déjà lié', async () => {
      h.db
        .prepare(`UPDATE expense_reports SET event_id = 'm-93' WHERE id = 'r1'`)
        .run();
      const res = await send(
        'coach1',
        'PUT',
        '/r1',
        input({ eventId: 'm-93' }),
      );
      expect(res.status).toBe(200);
      const { report } = (await res.json()) as ExpenseReportResponse;
      expect(report.match?.id).toBe('m-93');
    });

    it('note payée : 409 EXPENSE_REPORT_PAID', async () => {
      h.seed.expenseReport({
        id: 'paid',
        teamId: 't1',
        paid: { on: '2026-05-02', by: 'admin', byName: 'Bureau Admin' },
      });
      for (const user of ['coach1', 'admin']) {
        const res = await send(user, 'PUT', '/paid', input());
        expect(res.status).toBe(409);
        expect(await res.json()).toEqual({
          error: {
            code: 'EXPENSE_REPORT_PAID',
            message: 'Note payée : repassez-la à non payé pour la modifier.',
          },
        });
      }
    });

    it('changer d’équipe revalide la personne : une personne hors du cercle de la nouvelle équipe est refusée', async () => {
      h.seed.account({
        id: 'multi',
        roles: ['coach'],
        coached: ['t1', 't2'],
      });
      const res = await send(
        'multi',
        'PUT',
        '/r1',
        input({ teamId: 't2', payeeUserId: 'coach1' }),
      );
      expect(res.status).toBe(400);
      expect(await code(res)).toBe('VALIDATION_ERROR');
    });

    it('changer d’équipe revalide le match : un match de l’ancienne équipe est refusé', async () => {
      h.db
        .prepare(`UPDATE expense_reports SET event_id = 'm-93' WHERE id = 'r1'`)
        .run();
      const res = await send(
        'both',
        'PUT',
        '/r1',
        input({
          teamId: 't2',
          eventId: 'm-93',
          payeeUserId: null,
          payeeName: 'X',
        }),
      );
      expect(res.status).toBe(400);
      expect(await code(res)).toBe('VALIDATION_ERROR');
    });

    it('une note payée entre-temps n’est pas modifiée : 409 et rien d’écrit', async () => {
      const repo = new ExpenseReportRepository(h.env.DB);
      h.db
        .prepare(
          `UPDATE expense_reports SET paid_on = '2026-05-02', paid_by_name = 'Bureau Admin' WHERE id = 'r1'`,
        )
        .run();
      expect(
        await repo.update(
          'r1',
          { ...input(), payeeName: null },
          'Anne Etcheverry',
        ),
      ).toBeNull();
      const row = h.db
        .prepare(
          `SELECT place, (SELECT COUNT(*) FROM expense_report_lines WHERE report_id = 'r1') AS n FROM expense_reports WHERE id = 'r1'`,
        )
        .get() as { place: string; n: number };
      expect(row).toEqual({ place: 'Pau', n: 1 });
    });

    it('vers une équipe non coachée : 403', async () => {
      const res = await send(
        'coach1',
        'PUT',
        '/r1',
        input({ teamId: 't2', payeeUserId: null, payeeName: 'X' }),
      );
      expect(res.status).toBe(403);
      expect(await code(res)).toBe('TEAM_FORBIDDEN');
    });

    describe('bascule équipe et Club', () => {
      const club = (over: Record<string, unknown> = {}) => ({
        ...input({ teamId: null, place: null, purpose: 'Formation' }),
        ...over,
      });
      beforeEach(() => {
        h.seed.expenseReport({
          id: 'c1',
          teamId: null,
          purpose: 'Formation',
          payeeUserId: 'coach1',
          payeeName: 'Anne Etcheverry',
          createdBy: 'coach1',
        });
        h.seed.expenseReport({
          id: 'by-b',
          teamId: 't1',
          createdBy: 'coach1b',
          payeeUserId: 'coach1b',
          payeeName: 'Marc Darrigrand',
        });
        h.seed.expenseReport({
          id: 'by-a',
          teamId: 't1',
          eventId: 'm-recent',
          createdBy: 'coach1',
          payeeUserId: 'coach1',
          payeeName: 'Anne Etcheverry',
        });
      });

      it('le déposant passe sa note Club sur son équipe', async () => {
        const res = await send('coach1', 'PUT', '/c1', input());
        expect(res.status).toBe(200);
        const { report } = (await res.json()) as ExpenseReportResponse;
        expect(report).toMatchObject({ teamId: 't1', purpose: null });
      });

      it('le déposant passe sa note d’équipe sur Club : le match est retiré', async () => {
        const res = await send('coach1', 'PUT', '/by-a', club());
        expect(res.status).toBe(200);
        const { report } = (await res.json()) as ExpenseReportResponse;
        expect(report).toMatchObject({ teamId: null, match: null });
      });

      it('un coach ne passe pas sur Club la note d’un autre déposant : 403', async () => {
        const res = await send('coach1', 'PUT', '/by-b', club());
        expect(res.status).toBe(403);
        const { error } = (await res.json()) as {
          error: { code: string; message: string };
        };
        expect(error).toMatchObject({
          code: 'TEAM_FORBIDDEN',
          message: 'Seul le déposant peut rattacher cette note au Club.',
        });
      });

      it('le bureau bascule librement : équipe, Club, autre équipe', async () => {
        const toClub = await send(
          'admin',
          'PUT',
          '/by-b',
          club({ payeeUserId: 'admin' }),
        );
        expect(toClub.status).toBe(200);
        const toT2 = await send(
          'admin',
          'PUT',
          '/by-b',
          input({ teamId: 't2', payeeUserId: 'coach2' }),
        );
        expect(toT2.status).toBe(200);
        expect(
          ((await toT2.json()) as ExpenseReportResponse).report.teamId,
        ).toBe('t2');
      });

      it('la personne d’une ancienne équipe n’est pas gardée vers une autre équipe', async () => {
        h.seed.account({ id: 'par-t1', roles: [] });
        h.seed.link('p-minor', 'par-t1');
        const filed = await send(
          'coach1',
          'POST',
          '',
          club({ payeeUserId: 'par-t1' }),
        );
        expect(filed.status).toBe(201);
        const { report } = (await filed.json()) as ExpenseReportResponse;
        h.db.prepare(`DELETE FROM user_teams WHERE user_id = 'coach1'`).run();
        h.db
          .prepare(
            `INSERT INTO user_teams (user_id, team_id) VALUES ('coach1', 't2')`,
          )
          .run();
        const res = await send(
          'coach1',
          'PUT',
          `/${report.id}`,
          input({ teamId: 't2', payeeUserId: 'par-t1' }),
        );
        expect(res.status).toBe(400);
      });

      it('le déposant ne passe pas sa note Club sur une équipe non coachée : 403', async () => {
        const res = await send(
          'coach1',
          'PUT',
          '/c1',
          input({ teamId: 't2', payeeUserId: null, payeeName: 'X' }),
        );
        expect(res.status).toBe(403);
        const { error } = (await res.json()) as {
          error: { code: string; message: string };
        };
        expect(error).toMatchObject({
          code: 'TEAM_FORBIDDEN',
          message: 'Équipe hors de votre périmètre.',
        });
      });

      it('Club vers une équipe sans lieu : 400', async () => {
        const res = await send('coach1', 'PUT', '/c1', input({ place: null }));
        expect(res.status).toBe(400);
        expect(await code(res)).toBe('VALIDATION_ERROR');
      });

      it('le déposant modifie sa note Club, un autre coach reçoit 404', async () => {
        expect((await send('coach1', 'PUT', '/c1', club())).status).toBe(200);
        const other = await send('coach2', 'PUT', '/c1', club());
        expect(other.status).toBe(404);
        expect(await code(other)).toBe('EXPENSE_REPORT_NOT_FOUND');
      });
    });

    it('coach hors périmètre : 404', async () => {
      const res = await send('coach2', 'PUT', '/r1', input({ teamId: 't2' }));
      expect(res.status).toBe(404);
      expect(await code(res)).toBe('EXPENSE_REPORT_NOT_FOUND');
    });
  });

  describe('DELETE /expense-reports/:id', () => {
    beforeEach(() => {
      h.seed.expenseReport({ id: 'r1', teamId: 't1' });
      h.seed.expenseReport({
        id: 'paid',
        teamId: 't1',
        paid: { on: '2026-05-02', by: 'admin', byName: 'Bureau Admin' },
      });
    });

    it('un coach supprime une note non payée', async () => {
      const res = await send('coach1', 'DELETE', '/r1');
      expect(res.status).toBe(204);
      expect(
        count(`SELECT COUNT(*) AS n FROM expense_reports WHERE id = 'r1'`),
      ).toBe(0);
      expect(
        count(
          `SELECT COUNT(*) AS n FROM expense_report_lines WHERE report_id = 'r1'`,
        ),
      ).toBe(0);
    });

    it('un coach ne supprime pas une note payée : 409', async () => {
      const res = await send('coach1', 'DELETE', '/paid');
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('EXPENSE_REPORT_PAID');
    });

    it('le coach ne supprime pas une note payée entre-temps', async () => {
      const repo = new ExpenseReportRepository(h.env.DB);
      expect(await repo.delete('paid', { unpaidOnly: true })).toBeNull();
      expect(await repo.delete('r1', { unpaidOnly: true })).toEqual([]);
      expect(
        count(`SELECT COUNT(*) AS n FROM expense_reports WHERE id = 'paid'`),
      ).toBe(1);
    });

    it('le bureau supprime une note payée', async () => {
      expect((await send('admin', 'DELETE', '/paid')).status).toBe(204);
      expect(
        count(`SELECT COUNT(*) AS n FROM expense_reports WHERE id = 'paid'`),
      ).toBe(0);
    });

    it('le déposant supprime sa note Club, un autre coach reçoit 404', async () => {
      h.seed.expenseReport({ id: 'c1', teamId: null, createdBy: 'coach1' });
      const other = await send('coach2', 'DELETE', '/c1');
      expect(other.status).toBe(404);
      expect(await code(other)).toBe('EXPENSE_REPORT_NOT_FOUND');
      expect((await send('coach1', 'DELETE', '/c1')).status).toBe(204);
      expect(
        count(`SELECT COUNT(*) AS n FROM expense_reports WHERE id = 'c1'`),
      ).toBe(0);
    });

    it('coach hors périmètre : 404', async () => {
      const res = await send('coach2', 'DELETE', '/r1');
      expect(res.status).toBe(404);
      expect(
        count(`SELECT COUNT(*) AS n FROM expense_reports WHERE id = 'r1'`),
      ).toBe(1);
    });
  });

  describe('DELETE /teams/:id', () => {
    it('une équipe qui porte une note de frais ne se supprime pas', async () => {
      h.seed.team('t3', 'U9');
      h.seed.expenseReport({ id: 'r-t3', teamId: 't3' });
      await h.loginAs('admin');
      const res = await h.request('/api/teams/t3', { method: 'DELETE' });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({
        error: {
          code: 'TEAM_HAS_EXPENSE_REPORTS',
          message: 'Équipe encore rattachée à des notes de frais.',
        },
      });
      expect(count(`SELECT COUNT(*) AS n FROM teams WHERE id = 't3'`)).toBe(1);
    });
  });
});
