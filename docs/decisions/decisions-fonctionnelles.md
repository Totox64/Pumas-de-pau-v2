# Décisions fonctionnelles — Pumas-de-pau-v2

Journal **durable et versionné** des décisions **fonctionnelles** : périmètre,
priorités, arbitrages produit, choix d'acceptation qui font jurisprudence.

- **Écriture** : `product-owner` (propriétaire) ; `orchestrateur` / `stakeholder`
  pour acter une escalade.
- **Lecture** : tous les agents.
- Matrice complète des droits : [`../team/process.md`](../team/process.md).
- Journal technique associé : [`decisions-techniques.md`](decisions-techniques.md).

## Format d'une entrée (ADR allégé)

```
### [DF-001] Titre court de la décision
- Date · Auteur (agent) · Statut : proposée / actée / remplacée par DF-0xx
- Contexte : le problème / la contrainte
- Décision : ce qui est acté
- Alternatives écartées : et pourquoi
- Conséquences : impacts, limites, dette assumée
```

Identifiants préfixés `DF-` (fonctionnel). Une entrée n'est jamais réécrite : on
la marque `remplacée par DF-0xx` et on en crée une nouvelle.

---

### [DF-001] But profond du produit et cadre du MVP
- 2026-08-09 · `product-owner` · Statut : actée
- **Contexte** : le club de baseball/softball Pumas de Pau dispose d'un site
  vitrine (v1) qui n'est **pas mis à jour** car le process est lourd pour des
  bénévoles non techniques, et qui ne sert **que** de vitrine externe. Les
  fonctions de vie de club sont éclatées dans des outils tiers bridés ou
  inadaptés (SportEasy non payant sans gestion au niveau club, licences via
  outil tiers complexe, calendriers inter-catégories bricolés sur Google
  Sheets). Coût de l'inaction faible, pas d'échéance dure : démarche
  d'amélioration itérative.
- **Décision** :
  - **But profond acté** : faire évoluer le site d'une vitrine externe statique
    et difficile à maintenir vers **un outil interne que les bénévoles
    s'approprient au quotidien**, en centralisant au bon endroit des fonctions
    aujourd'hui éparpillées, **sans dépendre d'une personne technique** pour le
    faire vivre.
  - **Critère de succès à 6 mois** : les membres du club utilisent réellement le
    site pour des tâches internes récurrentes (au moins une tâche à usage
    hebdomadaire/quotidien effectivement adoptée).
  - **MVP à deux composantes conjointes** : (a) **vitrine modernisée** (on repart
    des contenus/features existants, on les remet au goût du jour — pas de
    réécriture du fond ; canal d'acquisition de nouveaux licenciés) ; (b)
    **gestion d'équipe côté coach** (convocation entraînements, inscription
    joueurs, sélection match) — brique à usage quotidien, preuve d'adoption.
  - **Cap d'adoption** : viser à terme le **remplacement de SportEasy** ; pas de
    coexistence durable. Corollaire d'acceptation : sur le quotidien du coach, le
    produit doit faire **au moins aussi bien** que SportEasy, sinon l'adoption
    échoue.
  - **Séquencement post-MVP** : calendriers inter-catégories = incrément suivant
    (douleur de maintenabilité + valeur vitrine via export public) ; **licences =
    objectif long terme**, hors périmètre tant que l'app n'est pas déjà utilisée
    avec un bon panel de features.
  - **Fil rouge non négociable** : toute fonction livrée doit rester **pilotable
    par un non-technique**, sinon on reproduit le problème d'origine.
  - **Contraintes cadres (non négociables)** :
    1. **RGPD / mineurs** : produit RGPD-compatible dès le MVP, accès restreint
       aux données de mineurs, aucune donnée personnelle de mineur exposée
       publiquement.
    2. **Budget** : cible « prix d'un nom de domaine + free tier Cloudflare ».
       Zéro / quasi-zéro coût récurrent hors domaine. (Implication techno à la
       main du TechLead, mais la contrainte budget est dure.)
    3. **Hébergement** : phase de test/adoption sur un domaine déjà possédé par
       le stakeholder ; **pas de contrainte d'hébergement legacy** imposée. Choix
       techno libre pour le TechLead tant qu'il respecte la contrainte budget.
    4. **Droits d'accès — 4 cercles** : `public` (vitrine) / `membres-joueurs
       connectés` / `coachs-staff` / `bureau-admin`.
- **Alternatives écartées** :
  - *Rester sur SportEasy + Google Sheets* : outils qui « font le job » mais
    bridés (gestion club payante), inadaptés (licences) ou non maintenables /
    non exportables (calendriers) ; ne permettent pas la centralisation visée.
  - *MVP = gestion d'équipe seule* (proposition initiale du PO) : écartée par le
    stakeholder — la vitrine est un canal d'acquisition, sa modernisation fait
    partie de la valeur du MVP, pas d'un incrément différé.
  - *Traiter les licences tôt* : écartée — trop en amont de l'adoption, valeur
    conditionnée à un socle déjà utilisé.
- **Conséquences** : le premier backlog cible ces deux composantes. La contrainte
  budget « free tier » contraint fortement les choix d'hébergement/persistance
  (TechLead). Le remplacement de SportEasy devient un critère de qualité
  implicite des futures stories de gestion d'équipe. Le référentiel commun
  (membres / joueurs / catégories / équipes) est une fondation transverse à ne
  pas siloter.
