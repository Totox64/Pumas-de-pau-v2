# migrations — schéma D1 (frontière de module)

**Rôle (DT-003/004)** : migrations de schéma de la base **D1** (comptes, rôles,
référentiel, contenu vitrine). Elles sont **jouées par wrangler + CI**, **jamais
par Terraform**.

**Convention** : fichiers SQL versionnés et ordonnés (appliqués par
`wrangler d1 migrations`). La base cible et son binding suivent
[`../infra/naming.md`](../infra/naming.md) (`DB` → `pumas-db-<env>`).

**Clés étrangères sous D1** : D1 applique toujours les FK et ignore
`PRAGMA foreign_keys = OFF` dans une migration (exécutée en transaction). Pour
reconstruire une table **référencée** (élargir un `CHECK`, etc.), utiliser
`PRAGMA defer_foreign_keys = true` : les contraintes ne sont vérifiées qu'à la
fin de la transaction.
