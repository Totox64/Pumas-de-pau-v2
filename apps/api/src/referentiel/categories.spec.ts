import { CategoryRepository } from './categories';
import { FakeD1Database } from '../testing/fake-bindings';

/** Tests for the `categories` repository against the dedicated D1 fake (US002-BACK). */
function repo() {
  const db = new FakeD1Database();
  return {
    db,
    categories: new CategoryRepository(db as unknown as D1Database),
  };
}

describe('CategoryRepository', () => {
  it('crée puis retrouve une catégorie', async () => {
    const { categories } = repo();
    const created = await categories.create('Séniors');
    expect(created.id).toEqual(expect.any(String));
    expect(created.name).toBe('Séniors');
    expect(await categories.findById(created.id)).toEqual(created);
  });

  it('liste les catégories triées par nom', async () => {
    const { categories } = repo();
    await categories.create('Séniors');
    await categories.create('Féminines');
    const list = await categories.list();
    expect(list.map((c) => c.name)).toEqual(['Féminines', 'Séniors']);
  });

  it('met à jour le nom', async () => {
    const { categories } = repo();
    const created = await categories.create('Jeunes');
    const updated = await categories.update(created.id, 'U15');
    expect(updated?.name).toBe('U15');
    expect(await categories.update('missing', 'x')).toBeNull();
  });

  it('supprime une catégorie et signale l’absence', async () => {
    const { categories } = repo();
    const created = await categories.create('Loisirs');
    expect(await categories.delete(created.id)).toBe(true);
    expect(await categories.delete(created.id)).toBe(false);
    expect(await categories.findById(created.id)).toBeNull();
  });

  it('countTeams reflète le rattachement des équipes', async () => {
    const { db, categories } = repo();
    const cat = await categories.create('Séniors');
    expect(await categories.countTeams(cat.id)).toBe(0);
    db.teams.push({
      id: 't1',
      category_id: cat.id,
      name: 'Équipe 1',
      created_at: 'now',
      updated_at: 'now',
    });
    expect(await categories.countTeams(cat.id)).toBe(1);
  });

  it('countUsers reflète le rattachement des comptes', async () => {
    const { db, categories } = repo();
    const cat = await categories.create('Séniors');
    expect(await categories.countUsers(cat.id)).toBe(0);
    db.users.push({
      id: 'u1',
      email: 'a@example.com',
      password_hash: 'h',
      password_salt: 's',
      password_iterations: 100,
      first_name: 'A',
      last_name: 'B',
      birth_date: '1990-01-01',
      licence_number: null,
      category_id: cat.id,
      player_id: null,
      session_generation: 0,
      created_at: 'now',
      updated_at: 'now',
    });
    expect(await categories.countUsers(cat.id)).toBe(1);
  });
});
