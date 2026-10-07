import type { Context } from 'hono';
import type { AppEnv } from '../bindings';

/**
 * Programme une tâche best effort hors du chemin de réponse. Sur Workers,
 * l'ExecutionContext existe toujours : la tâche passe par `waitUntil`. Sans
 * contexte (le getter Hono `executionCtx` lève : autre runtime, tests), la
 * promesse s'exécute simplement sans être attendue, pour qu'une réponse déjà
 * acquise (ex. création de compte) ne devienne jamais un 500.
 *
 * Les appelants ne passent que des promesses qui ne rejettent jamais ; le
 * `.catch` n'est qu'une ceinture (log sans donnée personnelle).
 */
export function programmerEnArrierePlan(
  c: Context<AppEnv>,
  tache: Promise<unknown>,
): void {
  const gardee = tache.catch((cause) => {
    console.error('tâche différée en échec', cause);
  });
  let ctx: Context<AppEnv>['executionCtx'] | undefined;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = undefined;
  }
  ctx?.waitUntil(gardee);
}
