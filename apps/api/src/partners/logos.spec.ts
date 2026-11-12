import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeR2Bucket } from '../testing/fake-bindings';
import { deleteLogo, logoContentType, openLogo, storeLogo } from './logos';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);

function setup() {
  const fake = new FakeR2Bucket();
  return { fake, bucket: fake as unknown as R2Bucket };
}

describe('logos des partenaires', () => {
  afterEach(() => vi.restoreAllMocks());

  describe('storeLogo', () => {
    it('range sous partners/ avec un nom aléatoire différent à chaque envoi', async () => {
      const { fake, bucket } = setup();
      const a = await storeLogo(bucket, { name: 'logo.png', bytes: PNG });
      const b = await storeLogo(bucket, { name: 'logo.png', bytes: PNG });
      if (a.kind !== 'ok' || b.kind !== 'ok') throw new Error('rejeté');
      expect(a.fileName).toMatch(/^[0-9a-f-]{36}\.png$/);
      expect(a.fileName).not.toBe(b.fileName);
      expect(fake.keys()).toEqual(
        [`partners/${a.fileName}`, `partners/${b.fileName}`].sort(),
      );
    });

    it('met l’extension en minuscules', async () => {
      const { bucket } = setup();
      const result = await storeLogo(bucket, { name: 'Logo.PNG', bytes: PNG });
      expect(result).toEqual({
        kind: 'ok',
        fileName: expect.stringMatching(/\.png$/),
      });
    });

    it('refuse une extension non admise', async () => {
      const { fake, bucket } = setup();
      expect(await storeLogo(bucket, { name: 'logo.gif', bytes: PNG })).toEqual(
        { kind: 'type-rejected' },
      );
      expect(fake.keys()).toEqual([]);
    });

    it('refuse un contenu qui ne correspond pas à l’extension', async () => {
      const { fake, bucket } = setup();
      expect(await storeLogo(bucket, { name: 'logo.png', bytes: ZIP })).toEqual(
        { kind: 'content-rejected' },
      );
      expect(fake.keys()).toEqual([]);
    });

    it('jette quand R2 échoue', async () => {
      const { fake, bucket } = setup();
      fake.failingPut = true;
      await expect(
        storeLogo(bucket, { name: 'logo.png', bytes: PNG }),
      ).rejects.toThrow();
    });
  });

  describe('openLogo', () => {
    it('rend l’objet et son extension', async () => {
      const { fake, bucket } = setup();
      await fake.put('partners/a.png', PNG);
      const opened = await openLogo(bucket, 'a.png');
      expect(opened?.extension).toBe('png');
    });

    it.each(['a/b.png', '..\\a.png', 'x.txt', 'noextension', 'absent.png'])(
      'rend null pour %s sans rien lire hors de partners/',
      async (name) => {
        const { fake, bucket } = setup();
        await fake.put('registration/a/b.png', PNG);
        expect(await openLogo(bucket, name)).toBeNull();
        expect(fake.requestedKeys.every((k) => k.startsWith('partners/'))).toBe(
          true,
        );
      },
    );
  });

  describe('deleteLogo', () => {
    it('supprime l’objet', async () => {
      const { fake, bucket } = setup();
      await fake.put('partners/a.png', PNG);
      await deleteLogo(bucket, 'a.png');
      expect(fake.keys()).toEqual([]);
    });

    it('n’échoue pas quand R2 jette', async () => {
      const { fake, bucket } = setup();
      const spy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      fake.failingDelete = true;
      await expect(deleteLogo(bucket, 'a.png')).resolves.toBeUndefined();
      expect(spy).toHaveBeenCalled();
    });
  });

  it('associe un type de contenu à chaque extension', () => {
    expect(logoContentType('svg')).toBe('image/svg+xml');
    expect(logoContentType('jpg')).toBe('image/jpeg');
    expect(logoContentType('jpeg')).toBe('image/jpeg');
    expect(logoContentType('png')).toBe('image/png');
    expect(logoContentType('webp')).toBe('image/webp');
  });
});
