import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adultBirthDateCutoff } from '@pumas/shared-contracts';
import type { Bindings } from './bindings';
import { drainOutbox } from './push/send';
import { ProfileRepository } from './profile/profile-repository';
import { scheduled } from './scheduled';

vi.mock('./push/send', () => ({ drainOutbox: vi.fn() }));
vi.mock('./profile/profile-repository', () => ({
  ProfileRepository: vi.fn(),
}));

describe('handler scheduled (Cron Trigger, DT-043)', () => {
  const drainMock = vi.mocked(drainOutbox);
  const repoMock = vi.mocked(ProfileRepository);
  const purgeMock = vi.fn();
  const env = { DB: {} } as unknown as Bindings;
  function at(iso: string) {
    return {
      cron: '* * * * *',
      scheduledTime: Date.parse(iso),
      noRetry: () => undefined,
    } as ScheduledController;
  }
  const controller = at('2026-10-19T12:01:00Z');

  beforeEach(() => {
    drainMock.mockReset().mockResolvedValue({
      claimed: 0,
      delivered: 0,
      retried: 0,
      abandoned: 0,
    });
    purgeMock.mockReset().mockResolvedValue(0);
    repoMock.mockReset().mockImplementation(function () {
      return { purgeAdultGuardians: purgeMock } as unknown as ProfileRepository;
    });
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

  it('purge les contacts des majeurs à la minute 0 avec le cutoff du jour', async () => {
    await scheduled(at('2026-10-19T12:00:00Z'), env);

    expect(repoMock).toHaveBeenCalledWith(env.DB);
    expect(purgeMock).toHaveBeenCalledWith(
      adultBirthDateCutoff(new Date('2026-10-19T12:00:00Z')),
    );
    expect(drainMock).toHaveBeenCalledTimes(1);
  });

  it('ne purge pas les contacts hors de la minute 0', async () => {
    await scheduled(controller, env);

    expect(purgeMock).not.toHaveBeenCalled();
    expect(drainMock).toHaveBeenCalledTimes(1);
  });

  it('résout et vide quand la purge rejette', async () => {
    purgeMock.mockRejectedValue(new Error('D1 down'));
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

    expect(purgeMock).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
