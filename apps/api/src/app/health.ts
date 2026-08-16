/**
 * Indicateur de vivacité minimal du Worker `api`.
 *
 * Placeholder de socle (SOCLE-T01) : sert de cible de test pour valider le
 * harnais Vitest. SOCLE-T03 le branchera sur la route `GET /health` de Hono.
 */
export interface HealthStatus {
  readonly status: 'ok';
}

/** Retourne l'état de vivacité du Worker. */
export function health(): HealthStatus {
  return { status: 'ok' };
}
