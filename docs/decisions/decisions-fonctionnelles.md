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
- 2026-08-09 · `product-owner` · Statut : actée · _Périmètre MVP élargi par
  [DF-003] (voir ci-dessous)_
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
    _(Élargi à une 3e composante « gestion sportive » par DF-003.)_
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
- **Conséquences** : le premier backlog cible ces composantes. La contrainte
  budget « free tier » contraint fortement les choix d'hébergement/persistance
  (TechLead). Le remplacement de SportEasy devient un critère de qualité
  implicite des futures stories de gestion d'équipe. Le référentiel commun
  (membres / joueurs / catégories / équipes) est une fondation transverse à ne
  pas siloter.

### [DF-002] Périmètre de la gestion des officiels (arbitres & scoreurs)
- 2026-08-10 · `product-owner` · Statut : **remplacée par DF-003**
- **Contexte** : le stakeholder demande une feature « clé » de **gestion des
  officiels** : liste des arbitres/scoreurs, diplômes/qualifications, dates
  d'expiration (suivi de validité), et **affectation des officiels sur les
  matchs** (« etc. », périmètre laissé ouvert). Il la qualifie de « clé » mais
  ne l'a pas désignée comme faisant partie du MVP.
- **Décision (initiale, révisée depuis)** :
  - Feature **scindée en deux stories** : **US-014** (liste + diplômes +
    expiration/validité) et **US-015** (affectation sur les matchs).
  - **Hors MVP, incrément suivant.** Priorité recommandée **Should** pour les
    deux. Motifs : cible le bureau, pas la boucle d'adoption quotidienne du coach
    ; YAGNI (« clé » ≠ « maintenant »).
  - Dépendance : US-014 autonome ; US-015 dépend d'une entité match relevant de
    US-011 (hors MVP).
- **Raison du remplacement** : le stakeholder a **tranché « tout en MVP »**, en
  acceptant consciemment l'élargissement de périmètre. Voir DF-003.

### [DF-003] Élargissement du MVP à la gestion sportive (officiels + entité matchs)
- 2026-08-10 · `product-owner` · Statut : actée · _Remplace DF-002 ; élargit le
  périmètre MVP de DF-001._
- **Contexte** : après la reco DF-002 (officiels hors MVP), le stakeholder a
  choisi de faire entrer **toute la gestion des officiels dans le MVP**, en
  assumant explicitement que cela élargit le MVP et y tire l'entité matchs.
- **Décision** :
  - **US-014** (officiels : liste + diplômes + validité) → **MVP**, priorité
    **Should** (autonome, cible bureau ; pas Must car hors boucle d'adoption
    quotidienne — passe Must si le stakeholder la juge bloquante).
  - **US-015** (officiels : affectation sur les matchs) → **MVP**, priorité
    **Should** ; dépend d'US-016 et d'US-014.
  - **Traitement de la dépendance à l'entité match — option (b) retenue** :
    l'ancienne US-011 est **scindée**. On crée **US-016 « Entité Matchs »**
    (référentiel des rencontres) qui **entre dans le MVP** (Should) comme
    prérequis d'US-015 et support de la sélection US-009. La partie **visibilité
    inter-catégories & export public** reste dans **US-011** et **hors MVP**
    (incrément suivant).
  - **Nouvelle structure MVP** : le MVP passe de 2 à **3 composantes** — (A)
    vitrine, (B) gestion d'équipe coach, (C) **gestion sportive : officiels +
    entité matchs**.
- **Alternatives écartées** :
  - *Option (a) : faire entrer US-011 entière dans le MVP* — écartée. Elle
    amènerait la visibilité transversale et l'export public, **non strictement
    requis** par la demande officiels, et gonflerait le MVP sans nécessité (YAGNI).
    Seule l'entité match est requise → extraite en US-016.
  - *Laisser les officiels hors MVP (DF-002)* — écartée par décision explicite du
    stakeholder.
- **Conséquences** : périmètre MVP élargi ⇒ effort accru (arbitrage assumé par le
  stakeholder). La **boucle d'adoption cœur (vitrine + coach)** reste la priorité
  (stories Must) ; la composante C est en **Should** — livrée dans l'incrément
  mais non bloquante pour démontrer la valeur centrale si le temps manque. US-009
  s'appuie désormais sur l'entité match US-016. Le Scrum Master / TechLead
  cadreront la faisabilité de ce périmètre élargi en un seul incrément (candidat
  possible à un découpage en 2 sprints).

### [DF-004] Portée des droits RGPD au MVP : exercice des droits par process manuel
- 2026-08-16 · `product-owner` · Statut : actée · _Précise le périmètre
  d'acceptation d'[US-010](../sprint/backlog.md#us-010-confidentialité-des-données-de-mineurs-rgpd) ;
  s'inscrit dans la contrainte RGPD de [DF-001]._
- **Contexte** : US-010 (Confidentialité des données de mineurs, Must) porte deux
  natures d'exigence distinctes : (1) le **cloisonnement d'accès** aux données
  personnelles de mineurs, et (2) l'**exercice des droits RGPD** (accès /
  suppression) par un **représentant légal**. La contrainte DF-001 impose un
  produit RGPD-compatible dès le MVP, mais le Sprint 1 est déjà dominé par le
  montage du socle technique et la contrainte budget/effort est dure. Il faut
  arbitrer le niveau d'outillage applicatif requis pour chacune de ces natures
  au MVP.
- **Décision** :
  - Le **cloisonnement d'accès** aux données personnelles de mineurs reste
    **codé / technique** (rôles, données jamais exposées en `public`) —
    **inchangé et conforme à DF-001**. Cette partie d'US-010 demeure une
    exigence applicative pleine.
  - L'**exercice des droits RGPD (accès / suppression) par un représentant
    légal** est, **pour le MVP**, couvert par un **process manuel du bureau,
    documenté** — et **non** par un outillage applicatif dédié. Le
    développement d'**écrans self-service** d'exercice des droits est **repoussé
    à un incrément ultérieur**.
  - En conséquence, le critère d'acceptation d'US-010 « _étant donné une demande
    d'un représentant légal, quand il exerce un droit RGPD (accès/suppression),
    alors le club peut y répondre_ » est **satisfait par une procédure
    documentée** (à rédiger côté bureau), **pas par une fonctionnalité**.
- **Alternatives écartées** :
  - *Livrer des écrans self-service d'exercice des droits au MVP* — écartée :
    alourdit un Sprint 1 déjà saturé par le socle technique, pour un besoin à
    **faible volume** ; non justifié par le rapport valeur/effort (YAGNI,
    cohérent avec la contrainte budget/effort DF-001).
  - *Repousser toute la conformité RGPD hors MVP* — écartée : le cloisonnement
    d'accès est non négociable dès le MVP (DF-001) ; seule la modalité
    d'**exercice** des droits est allégée.
- **Conséquences** :
  - **US-010 reste Must et livrable** au MVP ; son périmètre applicatif se limite
    au **cloisonnement d'accès** codé.
  - La conformité « exercice des droits » repose sur un **livrable
    organisationnel** (procédure bureau documentée) et non logiciel — **dette
    fonctionnelle assumée**, à résorber par des écrans self-service dans un
    incrément ultérieur.
  - Point de vigilance : la procédure manuelle doit être **effectivement
    rédigée** côté bureau pour que le critère soit tenu à la livraison ; à
    vérifier au verdict d'acceptation d'US-010.

### [DF-005] Acceptation d'un socle de droits sans son écran d'administration
- 2026-08-17 · `product-owner` · Statut : actée · _Fait jurisprudence sur
  l'acceptation d'[US-001](../sprint/backlog.md#us-001-socle-didentité-et-de-droits-4-cercles)._
- **Contexte** : à la livraison d'US-001 (socle d'identité & droits, 4 cercles),
  la capacité back d'attribution/retrait de rôle (`PUT /users/:id/role`, réservée
  `bureau-admin`) est présente, correctement autorisée et prouvée, et le 3e
  critère d'acceptation (« les accès reflètent ce changement à sa prochaine
  session ») est satisfait. Mais **aucun écran front** d'administration des rôles
  n'a été livré ce sprint : l'action ne s'exécute aujourd'hui que par appel API
  direct, donc **non pilotable par un `bureau-admin` non technique** — en tension
  avec le fil rouge d'autonomie de DF-001.
- **Décision** :
  - **US-001 est ACCEPTÉE** : le cœur de valeur de la story est le **socle de
    cloisonnement des 4 cercles** (mécanisme d'authentification + autorisation
    serveur faisant autorité), et non l'UX d'administration des rôles. Les trois
    critères d'acceptation sont tenus ; l'absence d'écran d'admin **n'est pas** un
    critère d'US-001.
  - L'**écran d'administration des comptes & rôles** est extrait en **story
    dédiée US-017** (priorité **Should**), portant la mise en conformité au fil
    rouge d'autonomie pour ce geste bureau.
  - **Règle de jurisprudence** : une story qui livre un **mécanisme de droits /
    socle transverse** peut être acceptée **sans son écran d'administration**, dès
    lors que (1) ses propres critères d'acceptation sont tenus et (2) l'absence
    d'UX de pilotage est **tracée comme réserve** et **reportée en story
    explicite**. Le fil rouge « pilotable par un non-technique » (DF-001) reste
    **exigible au niveau du MVP**, pas nécessairement au niveau de chaque story de
    socle prise isolément.
- **Alternatives écartées** :
  - *Rejeter US-001 faute d'écran d'admin* — écartée : le socle est fonctionnel,
    prouvé et débloque les stories suivantes ; le rejeter figerait l'incrément
    pour une exigence relevant d'une autre unité de valeur (YAGNI, incrément
    indépendant démontrable).
  - *Considérer l'écran d'admin implicitement inclus dans US-001* — écartée : il
    ne figure pas dans ses critères et constitue un incrément de valeur distinct.
- **Conséquences** :
  - US-001 close et acceptée ; **US-017 ajoutée au backlog** (Should) et à
    planifier avant que le MVP soit déclaré adoptable par le bureau.
  - Point de vigilance MVP : tant qu'US-017 n'est pas livrée, toute attribution de
    rôle requiert une intervention technique — acceptable en phase de montage, à
    résorber avant bascule en usage réel par le bureau.

### [DF-006] Aucun nom de joueur en public — le nominatif est réservé aux cercles connectés autorisés
- 2026-09-04 · `product-owner` · Statut : actée · _Durcit et étend la contrainte
  de confidentialité de [DF-001] (§ RGPD/mineurs) ; précise le périmètre
  d'acceptation d'[US-002](../sprint/backlog.md#us-002-référentiel-commun--catégories-équipes-joueurs)
  et d'[US-010](../sprint/backlog.md#us-010-confidentialité-des-données-de-mineurs-rgpd) ;
  complète [DF-004] (cloisonnement d'accès). S'appuie sur DT-006 (autorisation
  serveur transverse) pour le point d'application._
- **Contexte** : au **gate architecture d'US-002** (référentiel), le point **E5**
  (politique de projection RGPD du référentiel vers les surfaces publiques)
  restait ouvert : jusqu'où peut-on exposer l'effectif en `public` ? La contrainte
  DF-001 ne proscrivait explicitement que les données personnelles de **mineurs**
  en public. Il fallait trancher le sort des joueurs **majeurs** et, plus
  largement, fixer une règle simple et vérifiable de ce qui transite en public.
- **Décision** (arbitrage du stakeholder sur E5, option la plus prudente retenue) :
  - **Aucune donnée nominative/personnelle de joueur n'est exposée sur les
    surfaces publiques** (pages publiques, endpoints publics), **quel que soit
    l'âge — mineurs comme majeurs**. L'effectif **nominatif** est strictement
    réservé aux **cercles connectés autorisés** (`coach-staff` et au-dessus /
    `bureau-admin`).
  - Le cloisonnement est appliqué **côté API** (cohérent DT-006 : autorisation
    serveur faisant foi), via un **point de projection unique** — aucune surface
    publique ne doit pouvoir contourner cette projection.
  - Une **forme publique non-nominative** reste acceptable : structure d'équipe +
    **effectif agrégé/compté** (ex. nombre de joueurs par équipe/catégorie),
    **sans aucun individu nommé**. C'est le **nominatif** qui est proscrit en
    public, pas l'existence d'une vue publique de la structure.
  - **Motif du choix prudent** : en n'exposant **aucun nom** de joueur en public,
    on **n'a pas de base légale ni de consentement à établir** pour une exposition
    publique — puisqu'aucune donnée personnelle de joueur ne transite en public.
- **Alternatives écartées** :
  - *Exposer en public le nominatif des joueurs majeurs* (mineurs restant
    masqués) — écartée : imposerait d'établir une **base légale / un recueil de
    consentement** par joueur, une gestion de retrait, et une frontière
    mineur/majeur à maintenir dans la couche de projection ; complexité et risque
    de conformité disproportionnés au regard de la valeur (YAGNI). Le stakeholder
    tranche pour la règle uniforme la plus sûre.
  - *Interdire toute vue publique de la structure d'équipe* — écartée : la vue
    **non-nominative** (structure + comptes agrégés) a une valeur vitrine réelle
    et ne porte pas de donnée personnelle ; l'interdire serait excessif.
- **Conséquences** :
  - **Nouveau critère d'acceptation** rattaché à **US-002** (référentiel) et
    **US-010** (confidentialité) : _étant donné un utilisateur `public`, quand il
    consulte une surface publique, alors aucun nom/donnée personnelle de joueur
    (mineur **ou majeur**) n'y figure ; seules des formes non-nominatives
    (structure, effectifs comptés) peuvent apparaître._ À **valider à la
    livraison** de chaque story, **back ET front**.
  - Le référentiel doit exposer sa projection publique via un **point unique**
    côté API (le _comment_ relève du TechLead / DT-006) ; toute nouvelle surface
    publique consommant l'effectif passe par cette projection.
  - Étend DF-001 : la contrainte « aucune donnée de mineur en public » devient
    « **aucun joueur nominatif en public** » (mineurs comme majeurs). DF-004
    (process manuel pour l'exercice des droits) reste inchangé et complémentaire.
