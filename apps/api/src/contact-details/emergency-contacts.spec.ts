import type { ContactDetails } from '@pumas/shared-contracts';
import type { UserRecord } from '../auth/users';
import { UserRepository } from '../auth/users';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import {
  contactDetailsByUser,
  effectiveParentsOf,
  emergencyContactsOf,
  loadContactDetails,
  loadEffectiveParents,
  toContactDetailsDto,
} from './emergency-contacts';

const NOW = new Date('2026-06-01T12:00:00Z');

function user(
  id: string,
  phone: string | null,
  extra: Partial<UserRecord> = {},
): UserRecord {
  return {
    id,
    email: null,
    firstName: `Prénom${id.slice(1)}`,
    lastName: `Nom${id.slice(1)}`,
    birthDate: '1980-01-01',
    licenceNumber: null,
    roles: [],
    teamIds: [],
    playedTeamIds: [],
    diplomas: [],
    contactDetails: { phone, address: null, enteredContacts: [] },
    password: null,
    sessionGeneration: 0,
    createdAt: '',
    updatedAt: '',
    ...extra,
  } as UserRecord;
}

const ENTERED = [
  { name: 'Alice', phone: '0511223344' },
  { name: 'Bob', phone: '0522334455' },
];

describe('emergencyContactsOf', () => {
  it('deux contacts saisis passent avant les parents', () => {
    const parents = [user('p1', '0600000001'), user('p2', '0600000002')];
    expect(emergencyContactsOf(ENTERED, parents)).toEqual([
      { ...ENTERED[0], parentId: null },
      { ...ENTERED[1], parentId: null },
    ]);
  });

  it('un contact saisi complété par le premier parent avec numéro', () => {
    const parents = [user('p1', null), user('p2', '0611111111')];
    expect(emergencyContactsOf([ENTERED[0]], parents)).toEqual([
      { ...ENTERED[0], parentId: null },
      { name: 'Prénom2 Nom2', phone: '0611111111', parentId: 'p2' },
    ]);
  });

  it('sans contact saisi, les parents dans l’ordre reçu', () => {
    const parents = [user('p2', '0600000002'), user('p1', '0600000001')];
    expect(emergencyContactsOf([], parents)).toEqual([
      { name: 'Prénom2 Nom2', phone: '0600000002', parentId: 'p2' },
      { name: 'Prénom1 Nom1', phone: '0600000001', parentId: 'p1' },
    ]);
  });

  it('sans parent, les contacts saisis seuls', () => {
    expect(emergencyContactsOf([ENTERED[1]], [])).toEqual([
      { ...ENTERED[1], parentId: null },
    ]);
  });
});

describe('toContactDetailsDto', () => {
  it('recopie le téléphone, l’adresse et les contacts saisis', () => {
    const contactDetails: ContactDetails = {
      phone: '0612345678',
      address: { street: '1 rue', postalCode: '64000', city: 'Pau' },
      enteredContacts: ENTERED,
    };
    const dto = toContactDetailsDto(user('u1', null, { contactDetails }), []);
    expect(dto).toEqual({
      ...contactDetails,
      emergencyContacts: [
        { ...ENTERED[0], parentId: null },
        { ...ENTERED[1], parentId: null },
      ],
    });
  });
});

describe('effectiveParentsOf', () => {
  it('ne garde que les enfants à lien effectif, parents dans l’ordre des liens', () => {
    const kid = user('k1', null, { birthDate: '2016-01-01', email: 'k@x.fr' });
    const adult = user('a1', null, { email: 'a@x.fr' });
    const orphan = user('o1', null, { birthDate: '2016-01-01' });
    const p1 = user('p1', '0600000001');
    const p2 = user('p2', '0600000002');
    const links = [
      { childId: 'k1', parentId: 'p2' },
      { childId: 'a1', parentId: 'p1' },
      { childId: 'k1', parentId: 'p1' },
      { childId: 'absent', parentId: 'p1' },
      { childId: 'k1', parentId: 'unknown' },
    ];
    const parents = effectiveParentsOf(
      [kid, adult, orphan],
      links,
      new Map([p1, p2].map((p) => [p.id, p])),
      NOW,
    );
    expect([...parents.keys()]).toEqual(['k1']);
    expect(parents.get('k1')?.map((p) => p.id)).toEqual(['p2', 'p1']);
  });
});

describe('contactDetailsByUser', () => {
  it('ne retient que les parents des liens effectifs, dans l’ordre des liens', () => {
    const kid = user('k1', null, { birthDate: '2016-01-01', email: 'k@x.fr' });
    const adult = user('a1', null, { email: 'a@x.fr' });
    const p1 = user('p1', '0600000001');
    const p2 = user('p2', '0600000002');
    const links = [
      { childId: 'k1', parentId: 'p2' },
      { childId: 'a1', parentId: 'p1' },
      { childId: 'k1', parentId: 'p1' },
      { childId: 'absent', parentId: 'p1' },
    ];
    const map = contactDetailsByUser(
      [kid, adult],
      links,
      new Map([p1, p2].map((p) => [p.id, p])),
      NOW,
    );
    expect([...map.keys()]).toEqual(['k1', 'a1']);
    expect(map.get('k1')?.emergencyContacts.map((c) => c.parentId)).toEqual([
      'p2',
      'p1',
    ]);
    expect(map.get('a1')?.emergencyContacts).toEqual([]);
  });
});

describe('loadContactDetails', () => {
  function setup() {
    const db = migratedDatabase();
    const insert = db.prepare(
      `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, phone) VALUES (?, ?, ?, ?, ?, ?, 'Nom', ?, ?)`,
    );
    const account = (
      id: string,
      birthDate: string,
      access: boolean,
      phone: string | null = null,
    ) =>
      insert.run(
        id,
        access ? `${id}@x.fr` : null,
        access ? 'h' : null,
        access ? 's' : null,
        access ? 1 : null,
        id,
        birthDate,
        phone,
      );
    const link = (childId: string, parentId: string) =>
      db
        .prepare('INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)')
        .run(childId, parentId);
    const d1 = asD1(db);
    const load = async (ids: string[]) =>
      loadContactDetails(d1, await new UserRepository(d1).findByIds(ids), NOW);
    return { db, d1, account, link, load };
  }

  it('loadEffectiveParents ne renvoie que les parents des liens effectifs, dans l’ordre du lien', async () => {
    const { d1, account, link } = setup();
    account('kid', '2016-01-01', true);
    account('adult', '1990-01-01', true);
    account('p1', '1960-01-01', true, '0600000001');
    account('p2', '1960-01-01', false);
    link('kid', 'p2');
    link('kid', 'p1');
    link('adult', 'p1');
    const users = await new UserRepository(d1).findByIds(['kid', 'adult']);
    const parents = await loadEffectiveParents(d1, users, NOW);
    expect([...parents.keys()]).toEqual(['kid']);
    expect(parents.get('kid')?.map((p) => p.id)).toEqual(['p2', 'p1']);
  });

  it('un enfant mineur relié à deux parents les voit dans l’ordre des liens', async () => {
    const { account, link, load } = setup();
    account('kid', '2016-01-01', true);
    account('p1', '1980-01-01', true, '0600000001');
    account('p2', '1980-01-01', true, '0600000002');
    link('kid', 'p1');
    link('kid', 'p2');
    const map = await load(['kid']);
    expect(map.get('kid')?.emergencyContacts.map((c) => c.parentId)).toEqual([
      'p1',
      'p2',
    ]);
  });

  it('un majeur avec accès n’a aucun parent effectif', async () => {
    const { account, link, load } = setup();
    account('adult', '1990-01-01', true);
    account('p1', '1960-01-01', true, '0600000001');
    link('adult', 'p1');
    expect((await load(['adult'])).get('adult')?.emergencyContacts).toEqual([]);
  });

  it('un majeur sans accès garde ses parents', async () => {
    const { account, link, load } = setup();
    account('adult', '1990-01-01', false);
    account('p1', '1960-01-01', true, '0600000001');
    link('adult', 'p1');
    expect(
      (await load(['adult'])).get('adult')?.emergencyContacts,
    ).toHaveLength(1);
  });

  it('suit le changement de numéro d’un parent à la lecture suivante', async () => {
    const { db, account, link, load } = setup();
    account('kid', '2016-01-01', true);
    account('p1', '1980-01-01', true, '0600000001');
    link('kid', 'p1');
    await load(['kid']);
    db.prepare("UPDATE users SET phone = '0699999999' WHERE id = 'p1'").run();
    expect((await load(['kid'])).get('kid')?.emergencyContacts[0].phone).toBe(
      '0699999999',
    );
  });

  it('le nombre de requêtes ne dépend pas du nombre de comptes', async () => {
    async function count(n: number) {
      const { d1, account, link, load } = setup();
      const ids: string[] = [];
      for (let i = 0; i < n; i++) {
        account(`k${i}`, '2016-01-01', true);
        account(`a${i}`, '1980-01-01', true, '0600000001');
        account(`b${i}`, '1980-01-01', true, '0600000002');
        link(`k${i}`, `a${i}`);
        link(`k${i}`, `b${i}`);
        ids.push(`k${i}`);
      }
      const prepare = vi.spyOn(d1, 'prepare');
      await load(ids);
      return prepare.mock.calls.length;
    }
    expect(await count(10)).toBe(await count(1));
  });
});
