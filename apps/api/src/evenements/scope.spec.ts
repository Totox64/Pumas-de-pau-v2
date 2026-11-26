import { FakeD1Database } from '../testing/fake-bindings';
import { EffectiveDiplomas } from '../officials/effective-diplomas';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import {
  inScope,
  loadPlayerChildren,
  relatedTeamIds,
  resolveAccess,
} from './scope';
import type { SessionData } from '../auth/session';

/** Editable scope of a session, through the real `resolveAccess`. */
async function resolveTeamScope(db: D1Database, session: SessionData) {
  return (await resolveAccess(db, session, EffectiveDiplomas.lazy(db)))
    .teamScope;
}

describe('resolveTeamScope / inScope', () => {
  it("'all' pour un bureau-admin, même sans équipe rattachée", async () => {
    const db = new FakeD1Database();
    const scope = await resolveTeamScope(db as unknown as D1Database, {
      userId: 'u1',
      email: 'a@x.fr',
      roles: ['bureau-admin'],
      generation: 0,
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
      generation: 0,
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
          generation: 0,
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
      generation: 0,
    });
    expect(scope).toEqual(new Set());
  });
});

describe('resolveTeamScope — rôles sans édition', () => {
  it('un officiel rattaché à une équipe (sans coach) n’a AUCUN périmètre d’édition', async () => {
    const db = new FakeD1Database();
    db.userTeams.push({ user_id: 'u1', team_id: 't1' });
    const scope = await resolveTeamScope(db as unknown as D1Database, {
      userId: 'u1',
      email: 'x',
      roles: ['officiel'],
      generation: 0,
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
    const effective = EffectiveDiplomas.lazy(
      db as unknown as D1Database,
      '2026-10-16',
    );
    const access = await resolveAccess(
      db as unknown as D1Database,
      {
        userId: 'u1',
        email: 'x',
        roles: ['coach', 'officiel', 'officiel-admin'],
        generation: 0,
      },
      effective,
    );
    expect(access).toEqual({
      userId: 'u1',
      teamScope: new Set(['t1']),
      coachedTeamIds: new Set(['t1']),
      playedTeamIds: new Set(),
      children: [],
      officialsAdmin: true,
      official: { arbitre: 2, scoreur: null },
    });
    const plain = await resolveAccess(
      db as unknown as D1Database,
      { userId: 'u1', email: 'x', roles: [], generation: 0 },
      effective,
    );
    expect(plain).toEqual({
      userId: 'u1',
      teamScope: new Set(),
      coachedTeamIds: new Set(),
      playedTeamIds: new Set(),
      children: [],
      officialsAdmin: false,
      official: null,
    });
  });

  it('niveaux détenus calculés sur les diplômes effectifs : un périmé ne compte plus, une date manquante compte', async () => {
    const db = new FakeD1Database();
    db.setValidityYears('AF2_B', 2);
    db.setValidityYears('SF1', 2);
    db.userDiplomas.push(
      { user_id: 'u1', diploma: 'AF1', obtained_at: null },
      { user_id: 'u1', diploma: 'AF2_B', obtained_at: '2020-01-01' },
      { user_id: 'u1', diploma: 'SF1', obtained_at: null },
    );
    const access = await resolveAccess(
      db as unknown as D1Database,
      { userId: 'u1', email: 'x', roles: ['officiel'], generation: 0 },
      EffectiveDiplomas.lazy(db as unknown as D1Database, '2026-10-16'),
    );
    expect(access.official).toEqual({ arbitre: 1, scoreur: 1 });
  });

  it('sans rôle officiel, ne charge pas les diplômes effectifs', async () => {
    const db = new FakeD1Database();
    const load = vi.fn();
    const access = await resolveAccess(
      db as unknown as D1Database,
      {
        userId: 'u1',
        email: 'x',
        roles: ['coach', 'officiel-admin'],
        generation: 0,
      },
      load,
    );
    expect(access.official).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });
});

describe('resolveAccess — coach, joueur, parent', () => {
  const load = vi.fn();
  it('un coach du bureau n’est coach que de ses équipes', async () => {
    const db = new FakeD1Database();
    db.userTeams.push({ user_id: 'u1', team_id: 't1' });
    const access = await resolveAccess(
      db as unknown as D1Database,
      {
        userId: 'u1',
        email: 'x',
        roles: ['coach', 'bureau-admin'],
        generation: 0,
      },
      load,
    );
    expect(access.teamScope).toBe('all');
    expect(access.coachedTeamIds).toEqual(new Set(['t1']));
  });

  it('un bureau-admin sans rôle coach ne coache aucune équipe', async () => {
    const db = new FakeD1Database();
    db.userTeams.push({ user_id: 'u1', team_id: 't1' });
    const access = await resolveAccess(
      db as unknown as D1Database,
      { userId: 'u1', email: 'x', roles: ['bureau-admin'], generation: 0 },
      load,
    );
    expect(access.coachedTeamIds).toEqual(new Set());
  });

  it('un joueur lit ses équipes jouées, un parent celles de ses enfants', async () => {
    const db = new FakeD1Database();
    await seedAccount(db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(db, {
      id: 'kid',
      email: null,
      birthDate: yearsAgo(10),
      roles: ['joueur'],
    });
    seedLink(db, 'kid', 'parent');
    db.userPlayedTeams.push(
      { user_id: 'kid', team_id: 't2' },
      { user_id: 'parent', team_id: 't1' },
    );
    const asParent = await resolveAccess(
      db as unknown as D1Database,
      { userId: 'parent', email: 'x', roles: ['joueur'], generation: 0 },
      load,
    );
    expect(asParent.playedTeamIds).toEqual(new Set(['t1']));
    expect(asParent.children).toEqual([
      {
        id: 'kid',
        firstName: 'Prénom',
        hasAccess: false,
        playedTeamIds: new Set(['t2']),
      },
    ]);
    expect(relatedTeamIds(asParent)).toEqual(new Set(['t1', 't2']));
    const noRole = await resolveAccess(
      db as unknown as D1Database,
      { userId: 'parent', email: 'x', roles: [], generation: 0 },
      load,
    );
    expect(noRole.playedTeamIds).toEqual(new Set());
    expect(relatedTeamIds(noRole)).toEqual(new Set(['t2']));
  });
});

describe('loadPlayerChildren', () => {
  it('un enfant joueur relié est rendu avec ses équipes et son accès', async () => {
    const db = new FakeD1Database();
    await seedAccount(db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(db, {
      id: 'kid',
      email: null,
      birthDate: yearsAgo(10),
      roles: ['joueur'],
    });
    seedLink(db, 'kid', 'parent');
    db.userPlayedTeams.push(
      { user_id: 'kid', team_id: 't1' },
      { user_id: 'kid', team_id: 't2' },
    );
    const children = await loadPlayerChildren(
      db as unknown as D1Database,
      'parent',
    );
    expect(children).toEqual([
      {
        id: 'kid',
        firstName: 'Prénom',
        hasAccess: false,
        playedTeamIds: new Set(['t1', 't2']),
      },
    ]);
  });

  it('un enfant sans le rôle joueur, ou majeur avec accès, n’est pas rendu', async () => {
    const db = new FakeD1Database();
    await seedAccount(db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(db, { id: 'plain', birthDate: yearsAgo(10) });
    await seedAccount(db, {
      id: 'adult',
      birthDate: yearsAgo(19),
      roles: ['joueur'],
    });
    seedLink(db, 'plain', 'parent');
    seedLink(db, 'adult', 'parent');
    db.userPlayedTeams.push(
      { user_id: 'plain', team_id: 't1' },
      { user_id: 'adult', team_id: 't1' },
    );
    expect(
      await loadPlayerChildren(db as unknown as D1Database, 'parent'),
    ).toEqual([]);
  });

  it('un enfant joueur sans équipe est rendu avec un ensemble vide, en une requête', async () => {
    const db = new FakeD1Database();
    await seedAccount(db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(db, {
      id: 'kid',
      birthDate: yearsAgo(12),
      roles: ['joueur'],
    });
    seedLink(db, 'kid', 'parent');
    const prepare = vi.spyOn(db, 'prepare');
    const children = await loadPlayerChildren(
      db as unknown as D1Database,
      'parent',
    );
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(children).toEqual([
      {
        id: 'kid',
        firstName: 'Prénom',
        hasAccess: true,
        playedTeamIds: new Set(),
      },
    ]);
  });
});
