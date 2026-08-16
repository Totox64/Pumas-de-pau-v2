/**
 * Commits conventionnels (convention de socle — SOCLE-T01, repliquee par toutes
 * les taches). L'application (git hook local ou etape CI) est cablee par
 * SOCLE-T05 ; ce fichier fixe les regles des maintenant.
 *
 * Format : type(scope): sujet   — ex. `feat(api): ajoute la route /health`.
 * Types autorises : build, chore, ci, docs, feat, fix, perf, refactor, revert,
 * style, test (config-conventional).
 */
export default {
  extends: ['@commitlint/config-conventional'],
};
