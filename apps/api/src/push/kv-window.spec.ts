import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeKVNamespace } from '../testing/fake-bindings';
import { reserveKvSlot } from './kv-window';

const KEY = 'cle-secrete:compte-42';
const LOG_LABEL = 'push-exemple';
const TEN_SECONDS = 10_000;
const TEN_MINUTES = 600_000;

const asKv = (kv: FakeKVNamespace) => kv as unknown as KVNamespace;

describe('reserveKvSlot', () => {
  let kv: FakeKVNamespace;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-07T10:00:00Z'));
    kv = new FakeKVNamespace();
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('autorise le premier appel et écrit l’horodatage', async () => {
    expect(await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL)).toBe(
      true,
    );
    expect(await kv.get(KEY)).toBe(String(Date.now()));
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('refuse sous l’intervalle, autorise à l’intervalle', async () => {
    await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL);
    vi.setSystemTime(Date.now() + TEN_MINUTES - 1);
    expect(await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL)).toBe(
      false,
    );
    vi.setSystemTime(Date.now() + 1);
    expect(await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL)).toBe(
      true,
    );
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    [TEN_SECONDS, 60],
    [TEN_MINUTES, 600],
  ])('TTL pour %i ms = %i s', async (interval, ttl) => {
    const put = vi.spyOn(kv, 'put');
    await reserveKvSlot(asKv(kv), KEY, interval, LOG_LABEL);
    expect(put).toHaveBeenCalledWith(KEY, String(Date.now()), {
      expirationTtl: ttl,
    });
  });

  it.each(['abc', '', '  ', '-5', '0'])(
    'refuse la valeur illisible %j avec un log',
    async (value) => {
      await kv.put(KEY, value);
      expect(await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL)).toBe(
        false,
      );
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0][0]).toBe(
        `${LOG_LABEL}: horodatage KV invalide`,
      );
    },
  );

  it('refuse sans rejeter quand la lecture échoue', async () => {
    vi.spyOn(kv, 'get').mockRejectedValue(new Error('kv down'));
    expect(await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL)).toBe(
      false,
    );
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toBe(
      `${LOG_LABEL}: horodatage KV illisible`,
    );
  });

  it('refuse sans rejeter quand l’écriture échoue', async () => {
    vi.spyOn(kv, 'put').mockRejectedValue(new Error('429'));
    expect(await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL)).toBe(
      false,
    );
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toBe(
      `${LOG_LABEL}: horodatage KV non écrit`,
    );
  });

  it.each([
    [
      'illisible',
      () => vi.spyOn(kv, 'get').mockRejectedValue(new Error('kv down')),
    ],
    ['invalide', () => kv.put(KEY, 'abc')],
    [
      'non écrit',
      () => vi.spyOn(kv, 'put').mockRejectedValue(new Error('429')),
    ],
  ])('ne met jamais la clé dans les logs (%s)', async (label, arrange) => {
    await arrange();
    await reserveKvSlot(asKv(kv), KEY, TEN_MINUTES, LOG_LABEL);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain(label);
    for (const call of errorSpy.mock.calls) {
      const logged = call
        .map((arg: unknown) => `${JSON.stringify(arg)} ${String(arg)}`)
        .join(' ');
      expect(logged).not.toContain('compte-42');
      expect(logged).not.toContain(KEY);
    }
  });
});
