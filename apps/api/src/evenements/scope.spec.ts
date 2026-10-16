import { FakeD1Database } from '../testing/fake-bindings';
import { inScope, resolveAccess, resolveTeamScope } from './scope';

describe('resolveTeamScope / inScope', () => {
  it("'all' pour un bureau-admin, même sans équipe rattachée", async () => {
    const db = new FakeD1Database();
    const scope = await resolveTeamScope(db as unknown as D1Database, {
      userId: 'u1',
      email: 'a@x.fr',
      roles: ['bureau-admin'],
    });
    expect(scope).toBe('all');
    expect(inScope(scope, 'n-importe')).toBe(true);
  });

  it('les team_id de user_teams pour un coach, lus à la requête', async () => {
    const db = new FakeD1Database();
    db.userTeams.push(
      { user_id: 'u1', team_id: 't1' },
      { user_id: 'u2', team_id: 't9' },
    );
    const scope = await resolveTeamScope(db as unknown as D1Database, {
      userId: 'u1',
      email: 'c@x.fr',
      roles: ['coach'],
    });
    expect(scope).toEqual(new Set(['t1']));
    expect(inScope(scope, 't1')).toBe(true);
    expect(inScope(scope, 't9')).toBe(false);
    db.userTeams.push({ user_id: 'u1', team_id: 't2' });
    expect(
      inScope(
        await resolveTeamScope(db as unknown as D1Database, {
          userId: 'u1',
          email: 'c@x.fr',
          roles: ['coach'],
        }),
        't2',
      ),
    ).toBe(true);
  });

  it('ensemble vide pour un coach sans équipe', async () => {
    const db = new FakeD1Database();
    const scope = await resolveTeamScope(db as unknown as D1Database, {
      userId: 'u1',
      email: 'c@x.fr',
      roles: ['coach'],
    });
    expect(scope).toEqual(new Set());
  });
});

describe('resolveTeamScope — rôles sans édition', () => {
  it('un joueur rattaché à une équipe (sans coach) n’a AUCUN périmètre d’édition', async () => {
    const db = new FakeD1Database();
    db.userTeams.push({ user_id: 'u1', team_id: 't1' });
    const scope = await resolveTeamScope(db as unknown as D1Database, {
      userId: 'u1',
      email: 'x',
      roles: ['joueur', 'officiel'],
    });
    expect(scope).toEqual(new Set());
  });
});

describe('resolveAccess', () => {
  it('combine périmètre d’équipes, admin officiels et niveaux détenus, lus à chaque appel', async () => {
    const db = new FakeD1Database();
    db.userTeams.push({ user_id: 'u1', team_id: 't1' });
    db.userDiplomas.push(
      { user_id: 'u1', diploma: 'AF2_B', obtained_at: null },
      { user_id: 'u1', diploma: 'UC_REGLE', obtained_at: null },
    );
    const access = await resolveAccess(db as unknown as D1Database, {
      userId: 'u1',
      email: 'x',
      roles: ['coach', 'officiel', 'officiel-admin'],
    });
    expect(access).toEqual({
      userId: 'u1',
      teamScope: new Set(['t1']),
      officialsAdmin: true,
      official: { arbitre: 2, scoreur: null },
    });
    const plain = await resolveAccess(db as unknown as D1Database, {
      userId: 'u1',
      email: 'x',
      roles: ['joueur'],
    });
    expect(plain).toEqual({
      userId: 'u1',
      teamScope: new Set(),
      officialsAdmin: false,
      official: null,
    });
  });
});
