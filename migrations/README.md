# migrations — schéma D1 (frontière de module)

> Dossier de **frontière** posé par SOCLE-T01. **Outillage & premières
> migrations livrés par SOCLE-T03** ; les schémas métier suivent (US-001/002).

**Rôle (DT-003/004)** : migrations de schéma de la base **D1** (comptes, rôles,
référentiel, contenu vitrine). Elles sont **jouées par wrangler + CI**, **jamais
par Terraform**.

**Convention** : fichiers SQL versionnés et ordonnés (appliqués par
`wrangler d1 migrations`). La base cible et son binding suivent
[`../infra/naming.md`](../infra/naming.md) (`DB` → `pumas-db-sandbox`).
