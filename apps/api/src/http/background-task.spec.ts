import type { Context } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../bindings';
import { runInBackground } from './background-task';

const context = (executionCtx: () => unknown) =>
  ({
    get executionCtx() {
      return executionCtx();
    },
  }) as unknown as Context<AppEnv>;

describe('runInBackground', () => {
  afterEach(() => vi.restoreAllMocks());

  it('confie la tâche à waitUntil quand un contexte existe', async () => {
    const waitUntil = vi.fn();
    let done = false;
    const task = Promise.resolve().then(() => {
      done = true;
    });

    runInBackground(
      context(() => ({ waitUntil })),
      task,
    );

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(done).toBe(true);
  });

  it('contexte présent + tâche rejetée : waitUntil reçoit une promesse qui se résout, erreur journalisée', async () => {
    const errorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const waitUntil = vi.fn();

    runInBackground(
      context(() => ({ waitUntil })),
      Promise.reject(new Error('boom')),
    );

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toBe('tâche différée en échec');
  });

  it('sans contexte : ne lève pas et la tâche s’exécute', async () => {
    let done = false;
    const task = Promise.resolve().then(() => {
      done = true;
    });

    expect(() =>
      runInBackground(
        context(() => {
          throw new Error('This context has no ExecutionContext');
        }),
        task,
      ),
    ).not.toThrow();

    await task;
    expect(done).toBe(true);
  });

  it('journalise une tâche rejetée sans rejeter', async () => {
    const errorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    runInBackground(
      context(() => {
        throw new Error('pas de contexte');
      }),
      Promise.reject(new Error('boom')),
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });
});
