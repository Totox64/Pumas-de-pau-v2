import { FakeR2Bucket } from '../testing/fake-bindings';
import { byteLimit, deletePrivateObjects } from './private-files';

describe('byteLimit', () => {
  it('lit un entier positif', () => {
    expect(byteLimit(' 1000000000 ')).toBe(1_000_000_000);
  });

  it('vaut 0 si la valeur est absente ou illisible', () => {
    for (const value of [undefined, '', 'abc', '-5', '1.5', '1e9', '0x10']) {
      expect(byteLimit(value)).toBe(0);
    }
  });
});

describe('deletePrivateObjects', () => {
  afterEach(() => vi.restoreAllMocks());

  const asBucket = (bucket: FakeR2Bucket) => bucket as unknown as R2Bucket;

  it('supprime les objets et le signale', async () => {
    const bucket = new FakeR2Bucket();
    await bucket.put('k/a', new Uint8Array([1]));
    await bucket.put('k/b', new Uint8Array([1]));
    expect(await deletePrivateObjects(asBucket(bucket), ['k/a'], 'X')).toBe(
      true,
    );
    expect(bucket.keys()).toEqual(['k/b']);
  });

  it('journalise un échec R2 avec les clés, sans le lever', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const bucket = new FakeR2Bucket();
    bucket.failingDelete = true;
    expect(await deletePrivateObjects(asBucket(bucket), ['k/a'], 'X')).toBe(
      false,
    );
    expect(error.mock.calls[0]?.slice(0, 2)).toEqual([
      'X : objets R2 orphelins',
      ['k/a'],
    ]);
  });

  it('découpe par lots de 1 000 clés, la limite de R2', async () => {
    const bucket = new FakeR2Bucket();
    const spy = vi.spyOn(bucket, 'delete');
    const keys = Array.from({ length: 2001 }, (_, i) => `k/${i}`);
    await deletePrivateObjects(asBucket(bucket), keys, 'X');
    expect(spy.mock.calls.map(([batch]) => (batch as string[]).length)).toEqual(
      [1000, 1000, 1],
    );
  });

  it('n’appelle pas R2 sans clé', async () => {
    const bucket = new FakeR2Bucket();
    const spy = vi.spyOn(bucket, 'delete');
    expect(await deletePrivateObjects(asBucket(bucket), [], 'X')).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });
});
