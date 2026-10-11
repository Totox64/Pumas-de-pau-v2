import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from './bindings';
import { drainOutbox } from './push/send';
import { scheduled } from './scheduled';

vi.mock('./push/send', () => ({ drainOutbox: vi.fn() }));

describe('handler scheduled (Cron Trigger, DT-042)', () => {
  const drainMock = vi.mocked(drainOutbox);
  const env = {} as Bindings;
  const controller = {
    cron: '* * * * *',
    scheduledTime: Date.now(),
    noRetry: () => undefined,
  } as ScheduledController;
  const ctx = {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  } as unknown as ExecutionContext;

  beforeEach(() => {
    drainMock.mockReset().mockResolvedValue({
      claimed: 0,
      delivered: 0,
      retried: 0,
      abandoned: 0,
    });
  });

  it('vide un lot avec purge et attend le résultat', async () => {
    let settled = false;
    drainMock.mockImplementation(async () => {
      await Promise.resolve();
      settled = true;
      return { claimed: 0, delivered: 0, retried: 0, abandoned: 0 };
    });

    await scheduled(controller, env, ctx);

    expect(settled).toBe(true);
    expect(drainMock).toHaveBeenCalledTimes(1);
    expect(drainMock).toHaveBeenCalledWith(env, { purge: true });
  });
});
