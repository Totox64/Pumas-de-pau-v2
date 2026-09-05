# Documentation des features — Pumas-de-pau-v2

Mémoire **durable et versionnée** du produit : une page par feature, maintenue
par l'agent [`doc-writer`](../../.claude/agents/doc-writer.md) et validée par le
gate [`reviewer-documentation`](../../.claude/agents/reviewer-documentation.md).

> À ne pas confondre avec `docs/sprint/progress/` (avancement **jetable**) ni
> `docs/sprint/` (artefacts de coordination du sprint).

## Index des features

| Feature | Résumé | Story | Dernière maj |
|---------|--------|-------|--------------|
| [Identité & droits (4 cercles)](identite-et-droits.md) | Comptes + rôle parmi 4 cercles (`public` / `membre-joueur` / `coach-staff` / `bureau-admin`), autorisation vérifiée côté serveur, guards de route côté front | US-001 | 2026-08-17 |
| [Référentiel commun (catégories, équipes, joueurs)](referentiel-commun.md) | CRUD bureau-admin des catégories/équipes/joueurs, rattachement joueur↔équipe, projection RGPD « zéro nominatif en public » (mineur et majeur, DF-006) | US-002 / US-010 (volet cloisonnement) | 2026-09-04 |
