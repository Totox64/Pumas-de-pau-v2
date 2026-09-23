import { TeamRepository } from './teams';
import { FakeD1Database } from '../testing/fake-bindings';

/** Tests du repository `teams` via le fake D1 dédié (US002-BACK). */
function repo() {
  const db = new FakeD1Database();
  return { db, teams: new TeamRepository(db as unknown as D1Database) };
}

describe('TeamRepository', () => {
  it('crée une équipe rattachée à une catégorie', async () => {
    const { teams } = repo();
    const team = await teams.create('cat-1', 'Équipe A');
    expect(team.categoryId).toBe('cat-1');
    expect(team.name).toBe('Équipe A');
    expect(await teams.findById(team.id)).toEqual(team);
  });

  it('liste les équipes triées par nom', async () => {
    const { teams } = repo();
    await teams.create('cat-1', 'Bravo');
    await teams.create('cat-1', 'Alpha');
    expect((await teams.list()).map((t) => t.name)).toEqual(['Alpha', 'Bravo']);
  });

  it('met à jour catégorie et nom (partiellement)', async () => {
    const { teams } = repo();
    const team = await teams.create('cat-1', 'Équipe A');
    const updated = await teams.update(team.id, { name: 'Équipe B' });
    expect(updated?.name).toBe('Équipe B');
    expect(updated?.categoryId).toBe('cat-1');
    const moved = await teams.update(team.id, { categoryId: 'cat-2' });
    expect(moved?.categoryId).toBe('cat-2');
    expect(await teams.update('missing', { name: 'x' })).toBeNull();
  });

  it('supprime une équipe', async () => {
    const { teams } = repo();
    const team = await teams.create('cat-1', 'Équipe A');
    expect(await teams.delete(team.id)).toBe(true);
    expect(await teams.delete(team.id)).toBe(false);
  });

  it('countPlayers reflète le rattachement des joueurs', async () => {
    const { db, teams } = repo();
    const team = await teams.create('cat-1', 'Équipe A');
    expect(await teams.countPlayers(team.id)).toBe(0);
    db.players.push({
      id: 'p1',
      first_name: 'A',
      last_name: 'B',
      birth_date: '2000-01-01',
      team_id: team.id,
      created_at: 'now',
      updated_at: 'now',
    });
    expect(await teams.countPlayers(team.id)).toBe(1);
  });

  it('countUsers reflète le rattachement des comptes', async () => {
    const { db, teams } = repo();
    const team = await teams.create('cat-1', 'Équipe A');
    expect(await teams.countUsers(team.id)).toBe(0);
    db.userTeams.push({ user_id: 'u1', team_id: team.id });
    expect(await teams.countUsers(team.id)).toBe(1);
  });
});

describe('TeamRepository — officiels par défaut', () => {
  const REQ = {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  };

  it('crée sans défaut (null), avec défaut, lit et liste avec le défaut', async () => {
    const { teams } = repo();
    const sans = await teams.create('cat-1', 'Sans');
    const avec = await teams.create('cat-1', 'Avec', REQ);
    expect(sans.officialDefaults).toBeNull();
    expect(avec.officialDefaults).toEqual(REQ);
    expect((await teams.findById(avec.id))?.officialDefaults).toEqual(REQ);
    expect((await teams.list()).map((t) => t.officialDefaults)).toEqual([
      REQ,
      null,
    ]);
  });

  it('update : undefined conserve, objet remplace, null supprime', async () => {
    const { teams, db } = repo();
    const team = await teams.create('cat-1', 'U13', REQ);
    expect(
      (await teams.update(team.id, { name: 'U13 A' }))?.officialDefaults,
    ).toEqual(REQ);
    const next = { ...REQ, scoreur: { count: 0, minLevel: null } };
    expect(
      (await teams.update(team.id, { officialDefaults: next }))
        ?.officialDefaults,
    ).toEqual(next);
    expect(
      (await teams.update(team.id, { officialDefaults: null }))
        ?.officialDefaults,
    ).toBeNull();
    expect(db.teamOfficialDefaults).toHaveLength(0);
  });
});
