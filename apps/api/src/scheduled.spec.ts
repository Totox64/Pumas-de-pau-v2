import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runAttendancePass } from './attendance/attendance-schedule';
import type { Bindings } from './bindings';
import { runOpeningPass } from './evenements/officials-opening';
import { drainOutbox } from './push/send';
import { FakeD1Database } from './testing/fake-bindings';
import { seedAccount, seedLink, yearsAgo } from './testing/family-seed';
import { scheduled } from './scheduled';

const { purgeSnapshots } = vi.hoisted(() => ({ purgeSnapshots: vi.fn() }));
vi.mock('./federation-stats/stats-repository', () => ({
  StatsRepository: class {
    purgeSnapshots = purgeSnapshots;
  },
}));

const { purgeKanbanFiles } = vi.hoisted(() => ({
  purgeKanbanFiles: vi.fn(),
}));
vi.mock('./kanban/kanban-purge', () => ({ purgeKanbanFiles }));

vi.mock('./push/send', () => ({ drainOutbox: vi.fn() }));
vi.mock('./evenements/officials-opening', () => ({ runOpeningPass: vi.fn() }));
vi.mock('./attendance/attendance-schedule', () => ({
  runAttendancePass: vi.fn(),
}));

describe('handler scheduled (Cron Trigger, DT-043)', () => {
  const drainMock = vi.mocked(drainOutbox);
  const passMock = vi.mocked(runAttendancePass);
  const openingMock = vi.mocked(runOpeningPass);
  let fake: FakeD1Database;
  let env: Bindings;
  function at(iso: string) {
    return {
      cron: '* * * * *',
      scheduledTime: Date.parse(iso),
      noRetry: () => undefined,
    } as ScheduledController;
  }
  const controller = at('2026-10-19T12:01:00Z');
  const linkedChildren = () => fake.userParents.map((r) => r.user_id);

  beforeEach(async () => {
    purgeSnapshots.mockReset().mockResolvedValue(0);
    purgeKanbanFiles.mockReset().mockResolvedValue(undefined);
    passMock.mockReset().mockResolvedValue(undefined);
    openingMock.mockReset().mockResolvedValue(undefined);
    drainMock.mockReset().mockResolvedValue({
      claimed: 0,
      delivered: 0,
      retried: 0,
      abandoned: 0,
    });
    fake = new FakeD1Database();
    env = { DB: fake } as unknown as Bindings;
    await seedAccount(fake, { id: 'parent', birthDate: '1985-01-01' });
    await seedAccount(fake, { id: 'minor', birthDate: yearsAgo(12) });
    await seedAccount(fake, { id: 'adult', birthDate: '2000-01-01' });
    await seedAccount(fake, {
      id: 'adultNoAccess',
      birthDate: '2000-01-01',
      email: null,
    });
    for (const child of ['minor', 'adult', 'adultNoAccess']) {
      seedLink(fake, child, 'parent');
    }
  });

  it('vide un lot avec purge et attend le résultat', async () => {
    let settled = false;
    drainMock.mockImplementation(async () => {
      await Promise.resolve();
      settled = true;
      return { claimed: 0, delivered: 0, retried: 0, abandoned: 0 };
    });

    await scheduled(controller, env);

    expect(settled).toBe(true);
    expect(drainMock).toHaveBeenCalledTimes(1);
    expect(drainMock).toHaveBeenCalledWith(env, { purge: true });
  });

  it('la passe précède le vidage et son échec ne l’empêche pas', async () => {
    const calls: string[] = [];
    passMock.mockImplementation(async () => {
      await Promise.resolve();
      calls.push('pass');
    });
    drainMock.mockImplementation(async () => {
      calls.push('drain');
      return { claimed: 0, delivered: 0, retried: 0, abandoned: 0 };
    });

    await scheduled(controller, env);

    expect(calls).toEqual(['pass', 'drain']);
    expect(passMock).toHaveBeenCalledWith(env, {
      now: new Date('2026-10-19T12:01:00Z'),
    });

    passMock.mockRejectedValue(new Error('boom'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      scheduled(at('2026-10-19T12:00:00Z'), env),
    ).resolves.toBeUndefined();

    expect(drainMock).toHaveBeenCalledTimes(2);
    expect(linkedChildren()).toEqual(['minor', 'adultNoAccess']);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('l’ouverture aux officiels passe entre les présences et le vidage', async () => {
    const calls: string[] = [];
    passMock.mockImplementation(async () => {
      await Promise.resolve();
      calls.push('pass');
    });
    openingMock.mockImplementation(async () => {
      await Promise.resolve();
      calls.push('opening');
    });
    drainMock.mockImplementation(async () => {
      calls.push('drain');
      return { claimed: 0, delivered: 0, retried: 0, abandoned: 0 };
    });

    await scheduled(controller, env);

    expect(calls).toEqual(['pass', 'opening', 'drain']);
    expect(openingMock).toHaveBeenCalledWith(env, {
      now: new Date('2026-10-19T12:01:00Z'),
    });
  });

  it.each(['présences', 'ouverture'])(
    'l’échec de la passe (%s) n’empêche ni l’autre passe ni le vidage',
    async (failing) => {
      (failing === 'présences' ? passMock : openingMock).mockRejectedValue(
        new Error('boom'),
      );
      const spy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);

      await expect(scheduled(controller, env)).resolves.toBeUndefined();

      expect(passMock).toHaveBeenCalledTimes(1);
      expect(openingMock).toHaveBeenCalledTimes(1);
      expect(drainMock).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    },
  );

  it('à la minute 0, efface le lien d’un enfant majeur avec accès et garde les autres', async () => {
    await scheduled(at('2026-10-19T12:00:00Z'), env);

    expect(linkedChildren()).toEqual(['minor', 'adultNoAccess']);
    expect(drainMock).toHaveBeenCalledTimes(1);
  });

  it('à la minute 7, ne purge rien', async () => {
    await scheduled(at('2026-10-19T12:07:00Z'), env);

    expect(linkedChildren()).toEqual(['minor', 'adult', 'adultNoAccess']);
    expect(drainMock).toHaveBeenCalledTimes(1);
  });

  it('résout et vide quand la purge rejette', async () => {
    env = {
      DB: {
        prepare: () => {
          throw new Error('D1 down');
        },
      },
    } as unknown as Bindings;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      scheduled(at('2026-10-19T12:00:00Z'), env),
    ).resolves.toBeUndefined();

    expect(drainMock).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('purge quand le vidage rejette, sans rejeter', async () => {
    drainMock.mockRejectedValue(new Error('boom'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      scheduled(at('2026-10-19T12:00:00Z'), env),
    ).resolves.toBeUndefined();

    expect(linkedChildren()).toEqual(['minor', 'adultNoAccess']);
    spy.mockRestore();
  });

  it('à la minute 0, purge les copies de plus de 30 jours', async () => {
    await scheduled(at('2026-12-11T12:00:00Z'), env);

    expect(purgeSnapshots).toHaveBeenCalledExactlyOnceWith(
      '2026-11-11T12:00:00.000Z',
    );
  });

  it('aux autres minutes, ne purge pas les copies', async () => {
    await scheduled(at('2026-12-11T12:07:00Z'), env);

    expect(purgeSnapshots).not.toHaveBeenCalled();
  });

  it('garde la purge des liens quand la purge des copies rejette', async () => {
    purgeSnapshots.mockRejectedValue(new Error('D1 down'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      scheduled(at('2026-10-19T12:00:00Z'), env),
    ).resolves.toBeUndefined();

    expect(linkedChildren()).toEqual(['minor', 'adultNoAccess']);
    spy.mockRestore();
  });

  it('à la minute 0 seulement, purge les fichiers du Kanban', async () => {
    await scheduled(at('2026-12-11T12:07:00Z'), env);
    expect(purgeKanbanFiles).not.toHaveBeenCalled();

    await scheduled(at('2026-12-11T12:00:00Z'), env);
    expect(purgeKanbanFiles).toHaveBeenCalledExactlyOnceWith(
      env,
      new Date('2026-12-11T12:00:00Z'),
    );
  });

  it('une panne de la purge du Kanban n’empêche ni les push ni les autres tâches', async () => {
    purgeKanbanFiles.mockRejectedValue(new Error('D1 down'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      scheduled(at('2026-10-19T12:00:00Z'), env),
    ).resolves.toBeUndefined();

    expect(drainMock).toHaveBeenCalledTimes(1);
    expect(purgeSnapshots).toHaveBeenCalledTimes(1);
    expect(linkedChildren()).toEqual(['minor', 'adultNoAccess']);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
