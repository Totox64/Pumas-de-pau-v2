import { PlayerRepository, toPlayerDto } from './players';
import { FakeReferentielD1 } from './testing/fake-referentiel-d1';

/** Tests du repository `players` via le fake D1 dédié (US002-BACK). */
function repo() {
  const db = new FakeReferentielD1();
  return { db, players: new PlayerRepository(db as unknown as D1Database) };
}

describe('toPlayerDto — dérivation du statut mineur', () => {
  const row = {
    id: 'p1',
    first_name: 'Léa',
    last_name: 'Martin',
    birth_date: '2015-01-01',
    team_id: 't1',
    created_at: 'now',
    updated_at: 'now',
  };

  it('marque mineur un joueur de moins de 18 ans (date de référence injectée)', () => {
    expect(toPlayerDto(row, new Date('2026-09-04')).isMinor).toBe(true);
  });

  it('marque non-mineur un joueur majeur', () => {
    expect(
      toPlayerDto({ ...row, birth_date: '2000-01-01' }, new Date('2026-09-04'))
        .isMinor
    ).toBe(false);
  });
});

describe('PlayerRepository', () => {
  it('crée un joueur (avec/ sans équipe) et le retrouve', async () => {
    const { players } = repo();
    const p = await players.create({
      firstName: 'Sam',
      lastName: 'Durand',
      birthDate: '2001-05-05',
      teamId: 't1',
    });
    expect(p.teamId).toBe('t1');
    expect(await players.findById(p.id)).toEqual(p);

    const unassigned = await players.create({
      firstName: 'Alex',
      lastName: 'Petit',
      birthDate: '2002-02-02',
    });
    expect(unassigned.teamId).toBeNull();
  });

  it('liste l’effectif d’une équipe, trié par nom', async () => {
    const { players } = repo();
    await players.create({
      firstName: 'Sam',
      lastName: 'Zoe',
      birthDate: '2001-01-01',
      teamId: 't1',
    });
    await players.create({
      firstName: 'Alex',
      lastName: 'Abbe',
      birthDate: '2001-01-01',
      teamId: 't1',
    });
    await players.create({
      firstName: 'Bob',
      lastName: 'Autre',
      birthDate: '2001-01-01',
      teamId: 't2',
    });
    const roster = await players.listByTeam('t1');
    expect(roster.map((p) => p.lastName)).toEqual(['Abbe', 'Zoe']);
  });

  it('rattache un joueur à une équipe sans re-saisie (CA2)', async () => {
    const { players } = repo();
    const p = await players.create({
      firstName: 'Sam',
      lastName: 'Durand',
      birthDate: '2001-05-05',
    });
    expect((await players.listByTeam('t1')).length).toBe(0);
    const assigned = await players.assignTeam(p.id, 't1');
    expect(assigned?.teamId).toBe('t1');
    expect((await players.listByTeam('t1')).map((x) => x.id)).toEqual([p.id]);
    // Détachement.
    await players.assignTeam(p.id, null);
    expect((await players.listByTeam('t1')).length).toBe(0);
  });

  it('met à jour partiellement un joueur', async () => {
    const { players } = repo();
    const p = await players.create({
      firstName: 'Sam',
      lastName: 'Durand',
      birthDate: '2001-05-05',
      teamId: 't1',
    });
    const updated = await players.update(p.id, { lastName: 'Dupont' });
    expect(updated?.lastName).toBe('Dupont');
    expect(updated?.firstName).toBe('Sam');
    expect(updated?.teamId).toBe('t1');
    expect(await players.update('missing', { lastName: 'x' })).toBeNull();
  });

  it('supprime un joueur', async () => {
    const { players } = repo();
    const p = await players.create({
      firstName: 'Sam',
      lastName: 'Durand',
      birthDate: '2001-05-05',
    });
    expect(await players.delete(p.id)).toBe(true);
    expect(await players.delete(p.id)).toBe(false);
  });
});
