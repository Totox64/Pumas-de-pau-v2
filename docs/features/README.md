# Documentation des features — Pumas-de-pau-v2

Mémoire **durable et versionnée** du produit : une page par feature, maintenue
par l'agent [`doc-writer`](../../.claude/agents/doc-writer.md) (lancé en fin de
développement pour toute feature nouvelle ou modifiée) et validée par le gate
[`reviewer-documentation`](../../.claude/agents/reviewer-documentation.md).

> À ne pas confondre avec `docs/reviews/` (rapports de review **jetables**,
> hors git) ni `docs/decisions/` (journaux de décisions, le *pourquoi*).
> Processus complet : [`docs/team/process.md`](../team/process.md).

## Index des features

| Feature | Résumé | Dernière maj |
|---------|--------|--------------|
| [Identité & droits (rôles cumulables)](identite-et-droits.md) | Comptes + jeu de rôles indépendants et cumulables (`joueur` / `coach` / `bureau-admin`, liste vide autorisée), autorisation vérifiée côté serveur, guards de route côté front | 2026-09-20 |
| [Référentiel commun (catégories, équipes, joueurs)](referentiel-commun.md) | CRUD bureau-admin des catégories/équipes/joueurs, rattachement joueur↔équipe, projection RGPD « zéro nominatif en public » (mineur et majeur, DF-006) | 2026-09-06 |
| [Page Comptes & rôles cumulables](comptes.md) | Page `/comptes` (bureau-admin) : tableau/cartes de tous les comptes, édition par dialogue de tous les champs, suppression avec confirmation, garde-fous serveur (pas d'auto-retrait ni auto-suppression du dernier bureau-admin) | 2026-09-20 |
| [Thème club (identité visuelle)](theme-club.md) | Charte graphique durable (palette, typo Archivo, grille, composants, tokens) et son mapping en thème Angular Material 3 clair ; source de vérité du design (DT-031) | 2026-09-20 |
