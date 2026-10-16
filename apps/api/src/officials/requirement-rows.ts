import type { OfficialsRequirement } from '@pumas/shared-contracts';

/**
 * Colonnes communes de `team_official_defaults` et `match_officials`
 * (migration 0006) ↔ `OfficialsRequirement` du contrat. Un seul point de
 * conversion pour les deux satellites 1:1.
 */
export interface RequirementColumns {
  arbitres_count: number;
  arbitres_min_level: number | null;
  scoreurs_count: number;
  scoreurs_min_level: number | null;
}

export function toRequirement(row: RequirementColumns): OfficialsRequirement {
  return {
    arbitre: { count: row.arbitres_count, minLevel: row.arbitres_min_level },
    scoreur: { count: row.scoreurs_count, minLevel: row.scoreurs_min_level },
  };
}

/** Paramètres de bind dans l'ordre des colonnes `(arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level)`. */
export function requirementParams(
  req: OfficialsRequirement,
): [number, number | null, number, number | null] {
  return [
    req.arbitre.count,
    req.arbitre.minLevel,
    req.scoreur.count,
    req.scoreur.minLevel,
  ];
}
