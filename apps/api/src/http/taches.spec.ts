import type { Context } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../bindings';
import { programmerEnArrierePlan } from './taches';

const contexte = (executionCtx: () => unknown) =>
  ({
    get executionCtx() {
      return executionCtx();
    },
  }) as unknown as Context<AppEnv>;

describe('programmerEnArrierePlan', () => {
  it('confie la tâche à waitUntil quand un contexte existe', async () => {
    const waitUntil = vi.fn();
    let faite = false;
    const tache = Promise.resolve().then(() => {
      faite = true;
    });

    programmerEnArrierePlan(
      contexte(() => ({ waitUntil })),
      tache,
    );

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(faite).toBe(true);
  });

  it('sans contexte : ne lève pas et la tâche s’exécute', async () => {
    let faite = false;
    const tache = Promise.resolve().then(() => {
      faite = true;
    });

    expect(() =>
      programmerEnArrierePlan(
        contexte(() => {
          throw new Error('This context has no ExecutionContext');
        }),
        tache,
      ),
    ).not.toThrow();

    await tache;
    expect(faite).toBe(true);
  });

  it('journalise une tâche rejetée sans rejeter', async () => {
    const erreur = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    programmerEnArrierePlan(
      contexte(() => {
        throw new Error('pas de contexte');
      }),
      Promise.reject(new Error('boom')),
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(erreur).toHaveBeenCalledTimes(1);
    erreur.mockRestore();
  });
});
