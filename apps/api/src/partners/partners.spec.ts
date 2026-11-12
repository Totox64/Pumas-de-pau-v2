import { PartnerRepository } from './partners';
import { FakeD1Database } from '../testing/fake-bindings';

function repo(db = new FakeD1Database()) {
  return new PartnerRepository(db as unknown as D1Database);
}

const input = (name: string, group: 'partners' | 'special' = 'partners') => ({
  name,
  url: `https://example.org/${name}`,
  group,
  logoFileName: `${name}.png`,
});

async function seeded() {
  const partners = repo();
  const a = await partners.create(input('a'));
  const b = await partners.create(input('b'));
  const s = await partners.create(input('s', 'special'));
  return { partners, a, b, s };
}

describe('PartnerRepository', () => {
  it('ajoute en fin de groupe et liste partners avant special, par position', async () => {
    const partners = repo();
    const s = await partners.create(input('s', 'special'));
    const a = await partners.create(input('a'));
    const b = await partners.create(input('b'));
    expect(a.id).toEqual(expect.any(String));
    expect(await partners.list()).toEqual([a, b, s]);
    expect(await partners.count()).toBe(3);
  });

  it('retrouve un partenaire par id', async () => {
    const { partners, a } = await seeded();
    expect(await partners.findById(a.id)).toEqual(a);
    expect(await partners.findById('missing')).toBeNull();
  });

  describe('update', () => {
    it('garde le logo sans nouveau fichier', async () => {
      const { partners, a } = await seeded();
      const result = await partners.update(a.id, {
        name: 'A2',
        url: 'https://example.org/a2',
        group: 'partners',
      });
      expect(result).toEqual({
        partner: { ...a, name: 'A2', url: 'https://example.org/a2' },
        replacedLogo: null,
      });
    });

    it('rend l’ancien logo quand un nouveau est fourni', async () => {
      const { partners, a } = await seeded();
      const result = await partners.update(a.id, {
        name: a.name,
        url: a.url,
        group: 'partners',
        logoFileName: 'new.webp',
      });
      expect(result?.replacedLogo).toBe('a.png');
      expect(result?.partner.logoFileName).toBe('new.webp');
    });

    it('place en dernier du nouveau groupe après un changement de groupe', async () => {
      const { partners, a, b, s } = await seeded();
      const result = await partners.update(a.id, {
        name: a.name,
        url: a.url,
        group: 'special',
      });
      expect(result?.partner.group).toBe('special');
      expect((await partners.list()).map((p) => p.id)).toEqual([
        b.id,
        s.id,
        a.id,
      ]);
    });

    it('rend null pour un id inconnu', async () => {
      expect(
        await repo().update('missing', {
          name: 'x',
          url: 'https://x.org',
          group: 'partners',
        }),
      ).toBeNull();
    });
  });

  describe('move', () => {
    it('échange avec le voisin vers le bas', async () => {
      const { partners, a, b, s } = await seeded();
      const list = await partners.move(a.id, 'down');
      expect(list?.map((p) => p.id)).toEqual([b.id, a.id, s.id]);
    });

    it('échange avec le voisin vers le haut', async () => {
      const { partners, a, b, s } = await seeded();
      const list = await partners.move(b.id, 'up');
      expect(list?.map((p) => p.id)).toEqual([b.id, a.id, s.id]);
    });

    it('ne change rien à une borne', async () => {
      const { partners, a, b, s } = await seeded();
      const same = [a.id, b.id, s.id];
      expect((await partners.move(a.id, 'up'))?.map((p) => p.id)).toEqual(same);
      expect((await partners.move(b.id, 'down'))?.map((p) => p.id)).toEqual(
        same,
      );
    });

    it('ne fait jamais sortir un partenaire de son groupe', async () => {
      const { partners, a, b, s } = await seeded();
      await partners.move(b.id, 'down');
      await partners.move(s.id, 'up');
      expect((await partners.list()).map((p) => p.id)).toEqual([
        a.id,
        b.id,
        s.id,
      ]);
    });

    it('renumérote le groupe, ce qui répare des positions en double', async () => {
      const db = new FakeD1Database();
      const partners = repo(db);
      const a = await partners.create(input('a'));
      const b = await partners.create(input('b'));
      const c = await partners.create(input('c'));
      db.partners.forEach((r) => (r.position = 1));
      const order = [a, b, c].map((p) => p.id).sort();
      await partners.move(order[2], 'up');
      expect(
        db.partners
          .map((r) => [r.id, r.position])
          .sort((x, y) => Number(x[1]) - Number(y[1])),
      ).toEqual([
        [order[0], 1],
        [order[2], 2],
        [order[1], 3],
      ]);
    });

    it('rend null pour un id inconnu', async () => {
      expect(await repo().move('missing', 'up')).toBeNull();
    });
  });

  it('supprime et rend le partenaire, puis null', async () => {
    const { partners, a } = await seeded();
    expect(await partners.delete(a.id)).toEqual(a);
    expect(await partners.delete(a.id)).toBeNull();
    expect(await partners.count()).toBe(2);
  });
});
