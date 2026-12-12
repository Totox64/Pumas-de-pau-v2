import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { WbscError } from './wbsc-client';
import {
  SNAPSHOT_MAX_AGE_MS,
  careerKey,
  dataAsOf,
  eventStatsKey,
  gameLogsKey,
  profileKey,
  readThrough,
  rosterKey,
  type Served,
} from './stats-reader';
import { StatsRepository } from './stats-repository';

const MIN = 60_000;
const T0 = new Date('2026-12-11T10:00:00.000Z');
const at = (minutes: number) => new Date(T0.getTime() + minutes * MIN);
const OWNER = {};

describe('readThrough — copies D1 des réponses du site fédéral', () => {
  let db: DatabaseSync;
  let repo: StatsRepository;
  let errorLog: ReturnType<typeof vi.spyOn>;
  const load = (value: unknown = { n: 1 }) =>
    vi.fn(async () => {
      return value;
    });
  const failing = (error: unknown) =>
    vi.fn(async () => {
      throw error;
    });

  beforeEach(() => {
    db = migratedDatabase('0024_player_stats.sql');
    repo = new StatsRepository(asD1(db));
    errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => errorLog.mockRestore());

  it('construit les clés des copies', () => {
    expect(rosterKey('c1')).toBe('roster:c1');
    expect(eventStatsKey('c1')).toBe('event-stats:c1');
    expect(profileKey('c1', '77')).toBe('profile:c1:77');
    expect(careerKey('u1', 'p9', 'R1')).toBe('career:u1:p9:R1');
    expect(gameLogsKey('u1', 'c1')).toBe('games:u1:c1');
  });

  it('sert une copie de moins d’une heure sans appeler le site', async () => {
    await readThrough(repo, 'roster:c1', OWNER, load({ n: 1 }), T0);
    const second = load({ n: 2 });

    const served = await readThrough(repo, 'roster:c1', OWNER, second, at(59));

    expect(served).toEqual({
      value: { n: 1 },
      fetchedAt: T0.toISOString(),
      stale: false,
    });
    expect(second).not.toHaveBeenCalled();
  });

  it('lit le site au premier appel et garde le propriétaire de la copie', async () => {
    const served = await readThrough(
      repo,
      'roster:c1',
      { userId: undefined },
      load({ n: 1 }),
      T0,
    );

    expect(served).toEqual({
      value: { n: 1 },
      fetchedAt: T0.toISOString(),
      stale: false,
    });
    expect(await repo.snapshot('roster:c1')).toEqual({
      payload: '{"n":1}',
      fetchedAt: T0.toISOString(),
      retryAfter: null,
    });
  });

  it('relit le site au-delà d’une heure et remplace la copie', async () => {
    await readThrough(repo, 'roster:c1', OWNER, load({ n: 1 }), T0);

    const served = await readThrough(
      repo,
      'roster:c1',
      OWNER,
      load({ n: 2 }),
      at(60),
    );

    expect(served).toEqual({
      value: { n: 2 },
      fetchedAt: at(60).toISOString(),
      stale: false,
    });
    expect((await repo.snapshot('roster:c1'))?.payload).toBe('{"n":2}');
  });

  it('en cas d’échec sert l’ancienne copie avec sa date et ne rappelle pas le site avant 5 minutes', async () => {
    await readThrough(repo, 'roster:c1', OWNER, load({ n: 1 }), T0);
    const failed = failing(new WbscError('unreachable', 'roster'));

    const first = await readThrough(repo, 'roster:c1', OWNER, failed, at(61));
    expect(first).toEqual({
      value: { n: 1 },
      fetchedAt: T0.toISOString(),
      stale: true,
    });
    expect(failed).toHaveBeenCalledTimes(1);

    const paused = await readThrough(repo, 'roster:c1', OWNER, failed, at(64));
    expect(paused).toEqual(first);
    expect(failed).toHaveBeenCalledTimes(1);

    const retry = load({ n: 3 });
    const later = await readThrough(repo, 'roster:c1', OWNER, retry, at(67));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(later).toEqual({
      value: { n: 3 },
      fetchedAt: at(67).toISOString(),
      stale: false,
    });
    expect((await repo.snapshot('roster:c1'))?.retryAfter).toBeNull();
  });

  it('sans copie, un échec rend null et pose aussi la pause de 5 minutes', async () => {
    const failed = failing(new WbscError('not-found', 'roster'));

    expect(await readThrough(repo, 'roster:c1', OWNER, failed, T0)).toBeNull();
    expect(
      await readThrough(repo, 'roster:c1', OWNER, failed, at(4)),
    ).toBeNull();
    expect(failed).toHaveBeenCalledTimes(1);

    const retry = load({ n: 1 });
    expect(
      (await readThrough(repo, 'roster:c1', OWNER, retry, at(5)))?.value,
    ).toEqual({ n: 1 });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('ne sert jamais une copie de plus de 30 jours et l’efface', async () => {
    await readThrough(repo, 'roster:c1', OWNER, load({ n: 1 }), T0);
    const old = new Date(T0.getTime() + SNAPSHOT_MAX_AGE_MS);
    const failed = failing(new WbscError('unreachable', 'roster'));

    expect(await readThrough(repo, 'roster:c1', OWNER, failed, old)).toBeNull();

    const snap = await repo.snapshot('roster:c1');
    expect(snap?.payload).toBeNull();
    expect(snap?.retryAfter).toBe(
      new Date(old.getTime() + 5 * MIN).toISOString(),
    );
  });

  it('journalise le préfixe de la clé et la cause, jamais les identifiants', async () => {
    await readThrough(
      repo,
      'profile:secret-id:77',
      OWNER,
      failing(new WbscError('format', 'profile')),
      T0,
    );

    expect(errorLog).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).toContain('profile');
    expect(logged).toContain('format');
    expect(logged).not.toContain('secret-id');
  });

  it('laisse passer une erreur qui ne vient pas du site, sans poser de pause', async () => {
    await expect(
      readThrough(repo, 'roster:c1', OWNER, failing(new TypeError('bug')), T0),
    ).rejects.toThrow(TypeError);
    expect(await repo.snapshot('roster:c1')).toBeNull();

    await readThrough(repo, 'roster:c1', OWNER, load({ n: 1 }), T0);
    await expect(
      readThrough(
        repo,
        'roster:c1',
        OWNER,
        failing(new TypeError('bug')),
        at(61),
      ),
    ).rejects.toThrow(TypeError);
    expect(await repo.snapshot('roster:c1')).toEqual({
      payload: '{"n":1}',
      fetchedAt: T0.toISOString(),
      retryAfter: null,
    });
  });

  it('deux lectures simultanées d’une copie expirée n’appellent le site qu’une fois', async () => {
    await readThrough(repo, 'roster:c1', OWNER, load({ n: 1 }), T0);
    const reload = load({ n: 2 });

    const served = await Promise.all([
      readThrough(repo, 'roster:c1', OWNER, reload, at(61)),
      readThrough(repo, 'roster:c1', OWNER, reload, at(61)),
    ]);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(served).toEqual(
      expect.arrayContaining([
        { value: { n: 2 }, fetchedAt: at(61).toISOString(), stale: false },
        { value: { n: 1 }, fetchedAt: T0.toISOString(), stale: true },
      ]),
    );
    expect(await repo.snapshot('roster:c1')).toEqual({
      payload: '{"n":2}',
      fetchedAt: at(61).toISOString(),
      retryAfter: null,
    });
  });

  it('deux premières lectures simultanées n’appellent le site qu’une fois', async () => {
    const first = load({ n: 1 });

    const served = await Promise.all([
      readThrough(repo, 'roster:c1', OWNER, first, T0),
      readThrough(repo, 'roster:c1', OWNER, first, T0),
    ]);

    expect(first).toHaveBeenCalledTimes(1);
    expect(served).toEqual(
      expect.arrayContaining([
        { value: { n: 1 }, fetchedAt: T0.toISOString(), stale: false },
        null,
      ]),
    );
  });

  it('dataAsOf retient la plus ancienne copie périmée', () => {
    const served = (fetchedAt: string, stale: boolean): Served<unknown> => ({
      value: 1,
      fetchedAt,
      stale,
    });

    expect(
      dataAsOf([
        served('2026-12-11T09:00:00.000Z', true),
        null,
        served('2026-12-11T08:00:00.000Z', true),
        served('2026-12-10T08:00:00.000Z', false),
      ]),
    ).toBe('2026-12-11T08:00:00.000Z');
    expect(
      dataAsOf([served('2026-12-10T08:00:00.000Z', false), null]),
    ).toBeNull();
    expect(dataAsOf([])).toBeNull();
  });
});
