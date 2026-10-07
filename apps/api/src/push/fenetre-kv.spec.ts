import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeKVNamespace } from '../testing/fake-bindings';
import { reserverCreneauKv } from './fenetre-kv';

const CLE = 'cle-secrete:compte-42';
const LIBELLE = 'push-exemple';
const DIX_SECONDES = 10_000;
const DIX_MINUTES = 600_000;

const comme = (kv: FakeKVNamespace) => kv as unknown as KVNamespace;

describe('reserverCreneauKv', () => {
  let kv: FakeKVNamespace;
  let erreur: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-07T10:00:00Z'));
    kv = new FakeKVNamespace();
    erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('autorise le premier appel et écrit l’horodatage', async () => {
    expect(await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE)).toBe(
      true,
    );
    expect(await kv.get(CLE)).toBe(String(Date.now()));
    expect(erreur).not.toHaveBeenCalled();
  });

  it('refuse sous l’intervalle, autorise à l’intervalle', async () => {
    await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE);
    vi.setSystemTime(Date.now() + DIX_MINUTES - 1);
    expect(await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE)).toBe(
      false,
    );
    vi.setSystemTime(Date.now() + 1);
    expect(await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE)).toBe(
      true,
    );
    expect(erreur).not.toHaveBeenCalled();
  });

  it.each([
    [DIX_SECONDES, 60],
    [DIX_MINUTES, 600],
  ])('TTL pour %i ms = %i s', async (intervalle, ttl) => {
    const put = vi.spyOn(kv, 'put');
    await reserverCreneauKv(comme(kv), CLE, intervalle, LIBELLE);
    expect(put).toHaveBeenCalledWith(CLE, String(Date.now()), {
      expirationTtl: ttl,
    });
  });

  it.each(['abc', '', '-5', '0'])(
    'refuse la valeur illisible %j avec un log',
    async (valeur) => {
      await kv.put(CLE, valeur);
      expect(
        await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE),
      ).toBe(false);
      expect(erreur).toHaveBeenCalledTimes(1);
      expect(erreur.mock.calls[0][0]).toBe(
        `${LIBELLE}: horodatage KV invalide`,
      );
    },
  );

  it('refuse sans rejeter quand la lecture échoue', async () => {
    vi.spyOn(kv, 'get').mockRejectedValue(new Error('kv down'));
    expect(await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE)).toBe(
      false,
    );
    expect(erreur).toHaveBeenCalledTimes(1);
    expect(erreur.mock.calls[0][0]).toBe(`${LIBELLE}: horodatage KV illisible`);
  });

  it('refuse sans rejeter quand l’écriture échoue', async () => {
    vi.spyOn(kv, 'put').mockRejectedValue(new Error('429'));
    expect(await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE)).toBe(
      false,
    );
    expect(erreur).toHaveBeenCalledTimes(1);
    expect(erreur.mock.calls[0][0]).toBe(`${LIBELLE}: horodatage KV non écrit`);
  });

  it('ne met jamais la clé dans les logs', async () => {
    await kv.put(CLE, 'abc');
    await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE);
    vi.spyOn(kv, 'get').mockRejectedValue(new Error('x'));
    await reserverCreneauKv(comme(kv), CLE, DIX_MINUTES, LIBELLE);
    vi.restoreAllMocks();
    erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(kv, 'put').mockRejectedValue(new Error('x'));
    await reserverCreneauKv(comme(kv), 'autre-cle', DIX_MINUTES, LIBELLE);
    for (const appel of erreur.mock.calls) {
      expect(appel[0]).not.toContain('autre-cle');
      expect(appel[0]).not.toContain(CLE);
    }
  });
});
