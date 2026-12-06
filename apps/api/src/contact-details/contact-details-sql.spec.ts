import type { ContactDetails } from '@pumas/shared-contracts';
import { UserRepository } from '../auth/users';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { contactDetailsStatement } from './contact-details-sql';

const FULL: ContactDetails = {
  phone: '0612345678',
  address: { street: '1 rue des Pumas', postalCode: '64000', city: 'Pau' },
  enteredContacts: [
    { name: 'Alice Martin', phone: '0511223344' },
    { name: 'Bob Martin', phone: '+34600111222' },
  ],
};

function setup() {
  const db = migratedDatabase();
  const insert = db.prepare(
    `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES (?, ?, 'h', 's', 1, 'P', 'N', '1990-01-01')`,
  );
  insert.run('u1', 'u1@x.fr');
  insert.run('u2', 'u2@x.fr');
  const d1 = asD1(db);
  return { db, d1, repo: new UserRepository(d1) };
}

describe('contact details SQL', () => {
  it('lit des coordonnées vides pour un compte inséré sans ces colonnes', async () => {
    const { repo } = setup();
    const user = await repo.findById('u1');
    expect(user?.contactDetails).toEqual({
      phone: null,
      address: null,
      enteredContacts: [],
    });
  });

  it('écrit puis relit le téléphone, l’adresse et deux contacts', async () => {
    const { d1, repo } = setup();
    await contactDetailsStatement(d1, 'u1', FULL).run();
    expect((await repo.findById('u1'))?.contactDetails).toEqual(FULL);
  });

  it('vide les colonnes de l’adresse et du second contact à la réécriture', async () => {
    const { d1, db, repo } = setup();
    await contactDetailsStatement(d1, 'u1', FULL).run();
    await contactDetailsStatement(d1, 'u1', {
      phone: null,
      address: null,
      enteredContacts: [FULL.enteredContacts[0]],
    }).run();
    expect((await repo.findById('u1'))?.contactDetails).toEqual({
      phone: null,
      address: null,
      enteredContacts: [FULL.enteredContacts[0]],
    });
    const row = db
      .prepare(
        'SELECT address_street, address_postal_code, address_city, emergency_contact2_name, emergency_contact2_phone FROM users WHERE id = ?',
      )
      .get('u1');
    expect(Object.values(row ?? {})).toEqual([null, null, null, null, null]);
  });

  it('met updated_at à jour sans toucher un autre compte', async () => {
    const { d1, db, repo } = setup();
    db.exec(`UPDATE users SET updated_at = '2000-01-01T00:00:00.000Z'`);
    await contactDetailsStatement(d1, 'u1', FULL).run();
    const [u1, u2] = await Promise.all([
      repo.findById('u1'),
      repo.findById('u2'),
    ]);
    expect(u1?.updatedAt).not.toBe('2000-01-01T00:00:00.000Z');
    expect(u2?.updatedAt).toBe('2000-01-01T00:00:00.000Z');
    expect(u2?.contactDetails.phone).toBeNull();
  });

  it('findByIds et list portent les coordonnées', async () => {
    const { d1, repo } = setup();
    await contactDetailsStatement(d1, 'u1', FULL).run();
    const byIds = await repo.findByIds(['u1', 'u2']);
    expect(byIds.find((u) => u.id === 'u1')?.contactDetails).toEqual(FULL);
    const all = await repo.list();
    expect(all.find((u) => u.id === 'u1')?.contactDetails).toEqual(FULL);
    expect(all.find((u) => u.id === 'u2')?.contactDetails.phone).toBeNull();
  });
});
