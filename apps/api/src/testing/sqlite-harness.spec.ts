import { sqliteHarness } from './sqlite-harness';

describe('Harnais SQLite', () => {
  it('loginAs ouvre une session lue par requireAuth', async () => {
    const h = await sqliteHarness();
    h.seed.account({ id: 'u1', roles: ['joueur'] });

    expect((await h.request('/api/profil')).status).toBe(401);
    await h.loginAs('u1');
    expect((await h.request('/api/profil')).status).toBe(200);
  });
});
