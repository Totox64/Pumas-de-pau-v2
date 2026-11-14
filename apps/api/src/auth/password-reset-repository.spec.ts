import { FakeD1Database } from '../testing/fake-bindings';
import { PasswordResetRepository } from './password-reset-repository';
import { UserRepository } from './users';

const T0 = '2026-11-14T09:00:00.000Z';
const T24 = '2026-11-15T09:00:00.000Z';
const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };
const NEW_PASSWORD = { hash: 'h2', salt: 's2', iterations: 200 };

async function setup() {
  const db = new FakeD1Database();
  const d1 = db as unknown as D1Database;
  const users = new UserRepository(d1);
  const repo = new PasswordResetRepository(d1);
  const mk = (email: string) =>
    users.create({
      email,
      password: PASSWORD,
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
    });
  const a = await mk('a@x.fr');
  const b = await mk('b@x.fr');
  return { db, users, repo, a, b };
}

function link(userId: string, tokenHash: string, expiresAt = T24) {
  return { userId, tokenHash, now: T0, expiresAt };
}

describe('PasswordResetRepository', () => {
  describe('recordRequest', () => {
    it('enregistre la demande d’un e-mail connu', async () => {
      const { repo, a } = await setup();
      expect(await repo.recordRequest('a@x.fr', T0)).toBe(true);
      expect((await repo.states(T0)).get(a.id)?.requestedAt).toBe(T0);
    });

    it('ignore un e-mail inconnu sans rien écrire', async () => {
      const { repo, db } = await setup();
      expect(await repo.recordRequest('zz@x.fr', T0)).toBe(false);
      expect(db.passwordResetRequests).toHaveLength(0);
    });

    it('met à jour la date d’une seconde demande, sur une seule ligne', async () => {
      const { repo, db, a } = await setup();
      await repo.recordRequest('a@x.fr', T0);
      await repo.recordRequest('a@x.fr', T24);
      expect(db.passwordResetRequests).toHaveLength(1);
      expect((await repo.states(T0)).get(a.id)?.requestedAt).toBe(T24);
    });
  });

  describe('createLink', () => {
    it('crée le lien, efface la demande et expose l’échéance', async () => {
      const { repo, a } = await setup();
      await repo.recordRequest('a@x.fr', T0);
      expect(await repo.createLink(link(a.id, 'hash-1'))).toBe(true);
      expect(await repo.findValidLink('hash-1', T0)).toEqual({
        userId: a.id,
        email: 'a@x.fr',
      });
      const state = (await repo.states(T0)).get(a.id);
      expect(state?.requestedAt).toBeNull();
      expect(state?.linkExpiresAt).toBe(T24);
    });

    it('remplace le lien précédent du compte', async () => {
      const { repo, a } = await setup();
      await repo.createLink(link(a.id, 'hash-1'));
      await repo.createLink(link(a.id, 'hash-2'));
      expect(await repo.findValidLink('hash-1', T0)).toBeNull();
      expect(await repo.findValidLink('hash-2', T0)).not.toBeNull();
    });

    it('refuse un compte inconnu sans rien écrire', async () => {
      const { repo, db } = await setup();
      expect(await repo.createLink(link('nope', 'hash-1'))).toBe(false);
      expect(db.passwordResetLinks).toHaveLength(0);
    });

    it('supprime au passage le lien expiré d’un autre compte', async () => {
      const { repo, db, a, b } = await setup();
      await repo.createLink({ ...link(b.id, 'old'), expiresAt: T0 });
      await repo.createLink(link(a.id, 'hash-1'));
      expect(db.passwordResetLinks.map((r) => r.user_id)).toEqual([a.id]);
    });
  });

  describe('findValidLink', () => {
    it('refuse un lien dont l’échéance est exactement maintenant', async () => {
      const { repo, a } = await setup();
      await repo.createLink(link(a.id, 'hash-1'));
      expect(await repo.findValidLink('hash-1', T24)).toBeNull();
    });

    it('accepte un lien une milliseconde avant l’échéance', async () => {
      const { repo, a } = await setup();
      await repo.createLink(link(a.id, 'hash-1'));
      expect(
        await repo.findValidLink('hash-1', '2026-11-15T08:59:59.999Z'),
      ).not.toBeNull();
    });

    it('ne trouve pas une empreinte inconnue', async () => {
      const { repo } = await setup();
      expect(await repo.findValidLink('unknown', T0)).toBeNull();
    });
  });

  describe('consumeLink', () => {
    it('change le mot de passe, révoque les sessions et supprime lien et demande', async () => {
      const { repo, db, a } = await setup();
      await repo.createLink(link(a.id, 'hash-1'));
      await repo.recordRequest('a@x.fr', T0);
      const before = db.users.find((u) => u.id === a.id);
      if (!before) throw new Error('account not seeded');
      const generation = before.session_generation;
      expect(await repo.consumeLink('hash-1', T0, NEW_PASSWORD)).toBe(true);
      const after = db.users.find((u) => u.id === a.id);
      if (!after) throw new Error('account not found');
      expect(after.password_hash).toBe('h2');
      expect(after.password_salt).toBe('s2');
      expect(after.password_iterations).toBe(200);
      expect(after.session_generation).toBe(generation + 1);
      expect(db.passwordResetLinks).toHaveLength(0);
      expect(db.passwordResetRequests).toHaveLength(0);
    });

    it('refuse un second usage du même lien', async () => {
      const { repo, db, a } = await setup();
      await repo.createLink(link(a.id, 'hash-1'));
      await repo.consumeLink('hash-1', T0, NEW_PASSWORD);
      expect(
        await repo.consumeLink('hash-1', T0, {
          hash: 'h3',
          salt: 's3',
          iterations: 300,
        }),
      ).toBe(false);
      expect(db.users.find((u) => u.id === a.id)?.password_hash).toBe('h2');
    });

    it('refuse un lien expiré et laisse mot de passe et demande en place', async () => {
      const { repo, db, a } = await setup();
      await repo.createLink(link(a.id, 'hash-1'));
      await repo.recordRequest('a@x.fr', T0);
      expect(await repo.consumeLink('hash-1', T24, NEW_PASSWORD)).toBe(false);
      expect(db.users.find((u) => u.id === a.id)?.password_hash).toBe('h');
      expect(db.passwordResetRequests).toHaveLength(1);
    });
  });

  it('clearForUser supprime demande et lien du compte, pas ceux de l’autre', async () => {
    const { repo, db, a, b } = await setup();
    await repo.createLink(link(a.id, 'hash-a'));
    await repo.recordRequest('a@x.fr', T0);
    await repo.createLink(link(b.id, 'hash-b'));
    await repo.recordRequest('b@x.fr', T0);
    await repo.clearForUser(a.id);
    expect(db.passwordResetLinks.map((r) => r.user_id)).toEqual([b.id]);
    expect(db.passwordResetRequests.map((r) => r.user_id)).toEqual([b.id]);
  });

  describe('clearRequest', () => {
    it('supprime la seule demande du compte, laisse son lien et l’autre compte', async () => {
      const { repo, db, a, b } = await setup();
      await repo.createLink(link(a.id, 'hash-a'));
      await repo.recordRequest('a@x.fr', T0);
      await repo.recordRequest('b@x.fr', T0);
      expect(await repo.clearRequest(a.id)).toBe(true);
      expect(db.passwordResetRequests.map((r) => r.user_id)).toEqual([b.id]);
      expect(db.passwordResetLinks.map((r) => r.user_id)).toEqual([a.id]);
    });

    it('rend false quand le compte n’a pas de demande', async () => {
      const { repo, a } = await setup();
      expect(await repo.clearRequest(a.id)).toBe(false);
    });
  });

  describe('stateFor', () => {
    it('rend la demande et le lien valable du seul compte visé', async () => {
      const { repo, a } = await setup();
      await repo.createLink(link(a.id, 'hash-a'));
      await repo.recordRequest('a@x.fr', T0);
      await repo.recordRequest('b@x.fr', T24);
      expect(await repo.stateFor(a.id, T0)).toEqual({
        requestedAt: T0,
        linkExpiresAt: T24,
      });
    });

    it('ignore un lien expiré (échéance exactement maintenant)', async () => {
      const { repo, a } = await setup();
      await repo.createLink(link(a.id, 'hash-a'));
      expect(await repo.stateFor(a.id, T24)).toEqual({
        requestedAt: null,
        linkExpiresAt: null,
      });
    });

    it('compte sans rien : les deux champs à null', async () => {
      const { repo, b } = await setup();
      expect(await repo.stateFor(b.id, T0)).toEqual({
        requestedAt: null,
        linkExpiresAt: null,
      });
    });
  });

  it('states n’inclut pas un lien expiré', async () => {
    const { repo, a } = await setup();
    await repo.createLink(link(a.id, 'hash-1'));
    await repo.recordRequest('a@x.fr', T24);
    const state = (await repo.states(T24)).get(a.id);
    expect(state?.linkExpiresAt).toBeNull();
    expect(state?.requestedAt).toBe(T24);
  });

  it('la suppression d’un compte supprime sa demande et son lien', async () => {
    const { repo, db, users, a } = await setup();
    await repo.createLink(link(a.id, 'hash-1'));
    await repo.recordRequest('a@x.fr', T0);
    await users.delete(a.id);
    expect(db.passwordResetLinks).toHaveLength(0);
    expect(db.passwordResetRequests).toHaveLength(0);
  });
});
