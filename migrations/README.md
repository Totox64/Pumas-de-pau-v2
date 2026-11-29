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
`defer_foreign_keys` ne suspend ni `ON DELETE CASCADE` ni `SET NULL` : le `DROP
TABLE` d'une table référencée fait un `DELETE` implicite qui les déclenche sur
les tables liées. Reconstruire une table référencée impose donc de copier ses
tables liées (et les colonnes `SET NULL`) avant le `DROP`, puis de les restaurer
après (modèle : `0018_user_parents.sql`). Un test sur base peuplée, qui compare
chaque table liée avant et après, est obligatoire.

**Supprimer une colonne** ne demande pas de reconstruction quand elle n'est ni clé
primaire, ni `UNIQUE`, ni indexée, ni citée dans un `CHECK`, une vue, un
trigger ou un `FOREIGN KEY (…)` de niveau table, ni visée par la clé étrangère
d'une autre table : un `ALTER TABLE … DROP COLUMN` suffit, la clé étrangère
déclarée sur la colonne (`REFERENCES`) part avec elle et aucune cascade ne se
déclenche (modèle : `0020_drop_user_category.sql`, avec son test sur base
peuplée).
