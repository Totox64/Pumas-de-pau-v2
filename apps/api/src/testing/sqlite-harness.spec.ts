import { sqliteHarness } from './sqlite-harness';

describe('Harnais SQLite', () => {
  it('loginAs ouvre une session lue par requireAuth', async () => {
    const h = await sqliteHarness();
    h.seed.account({ id: 'u1', roles: ['joueur'] });

    expect((await h.request('/api/profil')).status).toBe(401);
    await h.loginAs('u1');
    expect((await h.request('/api/profil')).status).toBe(200);
  });

  it('MEDIA est le faux R2 exposé, setVar retire une variable', async () => {
    const h = await sqliteHarness();
    expect(h.env.MEDIA).toBe(h.media);
    expect(h.env.EXPENSE_TICKETS_MAX_BYTES).toBe('1000000000');
    h.setVar('EXPENSE_TICKETS_MAX_BYTES', undefined);
    expect('EXPENSE_TICKETS_MAX_BYTES' in h.env).toBe(false);
    h.setVar('EXPENSE_TICKETS_MAX_BYTES', '5');
    expect(h.env.EXPENSE_TICKETS_MAX_BYTES).toBe('5');
  });

  it('seed.expenseReport et seed.ticket laissent une note, son total et un objet R2', async () => {
    const h = await sqliteHarness();
    h.seed.team('t1', '12U');
    h.seed.expenseReport({ id: 'r1', teamId: 't1' });
    h.seed.ticket({ id: 'k1', reportId: 'r1' });

    expect(
      h.db.prepare('SELECT total_cents AS t FROM expense_reports').get(),
    ).toEqual({ t: 1000 });
    expect(h.media.keys()).toEqual(['expense-tickets/k1.jpg']);
  });
});
