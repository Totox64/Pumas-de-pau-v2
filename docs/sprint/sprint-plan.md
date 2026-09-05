# Plan de sprint — Pumas-de-pau-v2

Plan de sprint, propriété du `scrum-master`. Document **multi-sprints** : le
cadrage **actif** (Sprint courant) est en tête ; la **clôture du Sprint 1** est
archivée en fin de fichier (§ Archive). Cadré à partir de
[`backlog.md`](backlog.md), en cohérence avec les décisions durables
([`DF-001..005`](../decisions/decisions-fonctionnelles.md),
[`DT-001..025`](../decisions/decisions-techniques.md)) et le processus d'équipe
([`process.md`](../team/process.md)).

> **Statut du cadrage (Sprint 2)** : niveau *sprint* (objectif, périmètre,
> séquencement, dépendances, DoR, risques, arbitrages). Le **découpage technique
> en tâches, le choix des reviewers, le nombre de developers et les modèles**
> relèvent du **TechLead** (`exec-plan.md`, étape suivante). Ce plan **ne fait
> pas** ce découpage — en particulier il **ne dimensionne pas** techniquement
> l'habilitant « thème club » (il l'identifie seulement, cf. §2.1).

> **État du dépôt au cadrage** : **socle vivant en place** (fin S1). Monorepo
> Nx+pnpm, app shell Angular+Material+PWA, Worker Hono + D1/KV/R2, Terraform
> Cloudflare (sandbox), CI/CD GitHub Actions, US-001 (identité & droits 4 cercles)
> livrée et **déployée en ligne** (US-018/019). Le socle habilitant technique du
> S1 n'est **plus** un coût de ce sprint. Reste toutefois **greenfield côté
> métier** : ce sprint livre la **première feature CRUD** — pas d'historique de
> vélocité applicative (voir R6).

---

# SPRINT 2 « Référentiel & identité visuelle » — cadrage actif

## 1. Objectif de sprint (Sprint Goal)

**Livrer le référentiel commun (catégories / équipes / joueurs) piloté par le
`bureau-admin` — source de données unique du MVP — avec une projection publique
RGPD garantissant qu'aucune donnée personnelle de mineur n'est exposée, le tout
habillé par le « thème club » dérivé de la charte graphique produite en amont.**

Ce sprint transforme le socle d'identité (S1) en **première brique métier
réellement utilisable** et pose l'**identité visuelle** du club sur les écrans,
avant que ne s'accumulent les UI (US-002-FRONT, US-017, US-003) — pour éviter le
rework « habiller après coup ».

**Démonstration attendue en fin de sprint** :
1. En `bureau-admin` : créer une catégorie et une équipe, rattacher un joueur
   (mineur **et** majeur) → l'effectif de l'équipe se met à jour **sans
   re-saisie ailleurs**.
2. Contrôle RGPD : depuis un accès `public`, vérifier qu'**aucune donnée
   personnelle de mineur** n'est visible (projection appliquée **côté API**,
   DT-006).
3. Les écrans du référentiel s'affichent avec le **thème club** (palette / typo /
   usage logo issus de la charte), **et non** le thème Material par défaut
   `azure-blue` du S1.
4. *(Stretch, si tiré)* la **vitrine v2** sert de vitrine-showcase de la charte ;
   *(stretch, si tiré)* l'**écran d'admin comptes & rôles** (US-017) rend
   l'attribution de rôle pilotable par un non-technique.

**Pourquoi ce goal** : US-002 est **Must et sur le chemin critique** (source de
données unique, prérequis de toute la composante B et de la gestion sportive). Le
volet mineurs d'US-010 y est **indissociable** (première persistance de données
personnelles de joueurs). L'habilitant « thème club » est séquencé **maintenant**
parce que trois stories UI (US-002-FRONT, US-017, US-003) vont consommer le thème :
le poser tôt évite un rework sur chaque écran.

---

## 2. Périmètre retenu

### 2.1 Dépendance entrante — la charte graphique (input design **externe**)

**La charte graphique du club** (palette, typographie, usage du logo, tonalité des
composants) est produite **hors-bande par le stakeholder via Claude Design, en
parallèle de ce sprint**. Ce **n'est pas** une tâche des agents dev : c'est un
**input de design externe** avec une **dépendance entrante** sur l'habilitant
« thème club » (2.2) et, par transitivité, sur tous les **fronts** du sprint.

- **Ne bloque pas tout le sprint** : seuls les **fronts** en dépendent. Le **back
  d'US-002** (2.3) n'a **aucune** dépendance à la charte et **doit démarrer en
  parallèle** de sa production.
- **Risque de glissement** géré en R1 (délestage des fronts stretch si la charte
  arrive tard).

### 2.2 Travail habilitant (enabling) — « thème club »

Traduire la charte (2.1) en **thème Angular Material** (tokens : palette, typo,
densité) puis **l'appliquer aux écrans**. Il **remplace** l'usage du thème Material
par défaut `azure-blue` posé au S1 (révision d'A4, cf. §8/A6).

- **Dépendance entrante** : la charte (2.1). L'habilitant ne peut **appliquer**
  le thème qu'une fois la charte disponible ; une partie de la **mise en place
  technique** (structure des tokens, points d'injection du thème) peut toutefois
  être préparée en amont — **le TechLead tranche ce qui est faisable sans la
  charte**.
- **Dimensionnement technique = TechLead** (exec-plan). Ici on **identifie**
  seulement l'habilitant, sa dépendance à la charte, et son **impact sur le
  séquencement** (il conditionne les fronts — §3).
- **Conséquence de décision** : la consignation durable de ce choix (thème club
  au lieu du thème par défaut) relève du **TechLead** au journal **technique**
  (DT-010 / PO-T5) ; une éventuelle consignation **fonctionnelle** relève du
  **PO**. Le `scrum-master` est **lecture seule** sur les deux journaux (§8).

### 2.3 Stories engagées (committed)

| ID | Titre | MoSCoW | Justification d'entrée |
|----|-------|--------|------------------------|
| **US-002** | Référentiel catégories / équipes / joueurs | Must | **Chemin critique** : source de données unique, prérequis de la composante B et de la gestion sportive. Reportée du S1 par décision stakeholder. Le **back (CRUD + projection RGPD)** n'a **aucune** dépendance à la charte → démarre en parallèle (§3) ; le **front** dépend du thème club (2.2). |
| **US-010** *(volet mineurs)* | Confidentialité mineurs — « zéro donnée mineur en public » | Must | **Transverse**, **indissociable d'US-002** : première persistance de données personnelles de joueurs → la **projection publique** (aucune donnée mineur servie au `public`, côté API, DT-006) est livrée **avec** US-002 et vérifiée au DoD. Le cloisonnement des 4 cercles est déjà livré (S1/US-001). |

> **Note US-010** : le **cloisonnement d'accès** (4 cercles) a été livré au S1 via
> US-001. Ce sprint livre le **volet données mineurs** : projection/filtrage
> serveur garantissant qu'aucune donnée personnelle de mineur n'atteint le
> `public`. L'**exercice des droits RGPD** (accès/suppression) reste un **process
> manuel bureau documenté** (DF-004 / décision A3 du S1) — pas d'outillage
> applicatif ce sprint.

### 2.4 Stories « stretch » (candidates, conditionnées à la capacité)

| ID | Titre | MoSCoW | Condition |
|----|-------|--------|-----------|
| **US-003** | Vitrine publique modernisée | Must (backlog) | **Vitrine-showcase naturel de la charte**. **Parallélisable** (publique, sans dépendance à l'auth), mais **dépend du thème club** (2.2) et de PO-T4 (stratégie de cache SW, DT-014) à trancher par le TechLead **si tirée** (A5, reconduit). **Stretch délestable** : glisse au S3 si le thème club + US-002 dominent la capacité. |
| **US-017** | Écran admin comptes & rôles (bureau) | Should | Rend l'attribution de rôle **pilotable par un non-technique** (fil rouge DF-001 ; issue de la réserve d'US-001, DF-005). Le **back existe déjà** (`PUT /users/:id/role`, S1) → coût = front only, **dépend du thème club** (2.2). À planifier **après** US-002. **Stretch délestable**. |

> **Pourquoi US-002+US-010 engagées, US-003/US-017 en stretch** : la capacité
> applicative est **sans historique** (première feature CRUD — R6), et l'habilitant
> « thème club » porte un **aléa externe** (glissement de charte — R1). On engage
> le **cœur critique** (référentiel + RGPD mineurs, dont le **back démarre sans la
> charte**) et on garde les deux stories UI supplémentaires comme **gains
> délestables** — arbitrage à **confirmer par l'orchestrateur** au vu du
> dimensionnement TechLead (§8, point ouvert O1).

### 2.5 Stories repoussées (et pourquoi)

| ID | Titre | MoSCoW | Report → | Motif |
|----|-------|--------|----------|-------|
| US-004 | Édition vitrine par un non-technique | Must | S3 | Dépend d'US-003 (vitrine existante) + rôle habilité. Suite naturelle de la vitrine. |
| US-005 | Appel à rejoindre le club | Should | S3 | Se greffe sur la vitrine (US-003) ; non bloquante. |
| US-008 | Gérer l'effectif (roster) | Must | S3 | Première brique **coach** ; dépend d'US-002 (référentiel). Ouvre la boucle d'adoption — à traiter en lot cohérent coach. |
| US-006 | Convoquer à un entraînement | Must | S3 | Dépend d'US-008/002. Cœur de la preuve d'adoption. |
| US-007 | Répondre à une convocation | Must | S3 | Dépend d'US-006. Complète la boucle convocation/présence. |
| US-016 | Entité Matchs | Should | S3 | Composante C ; prérequis d'US-015, support d'US-009. |
| US-009 | Sélectionner pour un match | Must | S3 | Dépend d'US-016 + effectif US-008. |
| US-014 | Officiels : liste + diplômes + validité | Should | S3 | Composante C ; autonome mais cible bureau, hors boucle d'adoption quotidienne. |
| US-015 | Officiels : affectation sur matchs | Should | S3 | Dépend d'US-016 **et** US-014 ; dernière de la chaîne officiels. |
| US-013 | Relais réseaux sociaux (FB/Insta) | Should | S3+ | Risque externe fort (API Meta, PO-T2) ; **hors chemin critique**. |
| US-011 | Calendriers inter-cat. visibilité/export | Won't (now) | Incrément suivant | Hors MVP (DF-003). |
| US-012 | Gestion des licences | Won't (now) | Long terme | Hors MVP (DF-001). |

> **US-020** (durcissement du workflow infra, cf. DT-025) : story technique
> mentionnée dans les décisions ; **non tirée ce sprint** (le workflow est
> opérationnel, S1). À planifier au fil de l'eau si le stakeholder la priorise.

---

## 3. Séquencement & dépendances

```
[CHARTE GRAPHIQUE] ── input design EXTERNE (hors-bande, Claude Design)
   produite EN PARALLÈLE par le stakeholder
        │ dépendance entrante
        ▼
[ENABLING « thème club »]  tokens Material (palette/typo) + application aux écrans
   (dimensionné par le TechLead)                     │ conditionne les FRONTS
        │                                            ▼
        │                          ┌──────────────────────────────────────┐
        │                          │ US-002-FRONT (écrans référentiel)      │
        │                          │ US-017 écran admin        [stretch]    │
        │                          │ US-003 vitrine v2         [stretch]    │
        │                          └──────────────────────────────────────┘
        │
   ══ EN PARALLÈLE, sans dépendance à la charte ══════════════════════════
        ▼
[US-002-BACK]  CRUD référentiel (catégories/équipes/joueurs)
   + projection RGPD mineurs (US-010 volet mineurs, côté API)
        │  bloque US-002-FRONT (contrat d'API)
        ▼
   US-010 (volet mineurs) ── TRANSVERSE : projection publique « zéro donnée
                             mineur », implémentée dans US-002-BACK, vérifiée au DoD.
```

**Ordre recommandé** :
1. **US-002-BACK** (CRUD + projection RGPD mineurs) — **démarre immédiatement, en
   parallèle de la production de la charte** (aucune dépendance au design). Établit
   le contrat d'API que consomme le front.
2. **Enabling « thème club »** — la **mise en place technique** (structure tokens,
   points d'injection) peut être préparée dès que le TechLead l'a dimensionnée ;
   l'**application effective** attend la **charte** (2.1).
3. **US-002-FRONT** — après le contrat d'API (1) **et** le thème club (2).
4. **US-017** *(stretch)* — après US-002 (partage les patterns d'écran bureau) et
   le thème club. Back déjà en place (S1).
5. **US-003** *(stretch)* — **parallélisable** (publique, sans auth) une fois le
   thème club prêt ; **conditionnée à PO-T4** (cache SW) tranché par le TechLead.

**Parallélisation** : deux pistes indépendantes tant que la charte n'est pas là —
*(a)* **US-002-BACK** (chemin critique métier) et *(b)* **préparation technique du
thème club** — puis convergence sur les fronts. À **confirmer/dimensionner par le
TechLead** (nombre de developers, modèles).

**Bloquants intra-sprint** : charte → thème club → fronts ; US-002-BACK →
US-002-FRONT.

---

## 4. Definition of Ready (par story sélectionnée)

Rappel DoR (process.md) : (a) US + critères d'acceptation clairs (PO) ·
(b) approche technique + tâches (TechLead) · (c) reviewers requis (TechLead).

| Story / lot | (a) US + critères PO | (b) Approche/tâches TechLead | (c) Reviewers désignés | Verdict DoR |
|-------------|:--------------------:|:----------------------------:|:----------------------:|-------------|
| **Enabling « thème club »** | n/a (habilitant) | ⏳ à produire | ⏳ à produire | **Bloqué (partiel)** — dépend de l'**input charte externe** (2.1) pour l'application ; **prépa technique** cadrable par le TechLead sans la charte. |
| **US-002** | ✅ (backlog) | ⏳ à produire | ⏳ à produire | **Partiel** — PO-ready ; **BACK ready-à-démarrer** (aucune dépendance charte) ; en attente `exec-plan.md`. |
| **US-010** *(volet mineurs)* | ✅ (backlog + DF-004) | ⏳ à produire | ⏳ à produire | **Partiel** — transverse à US-002 ; périmètre RGPD **tranché** (A3/DF-004 : projection codée, droits accès/suppression en process manuel). |
| **US-017** *(stretch)* | ✅ (backlog + DF-005) | ⏳ à produire | ⏳ à produire | **Partiel** — PO-ready ; back déjà livré (S1) ; **dépend du thème club** ; en attente `exec-plan.md`. |
| **US-003** *(stretch)* | ✅ (backlog) | ⏳ à produire | ⏳ à produire | **Partiel** — PO-ready ; **dépend du thème club** ; **PO-T4** (cache SW, DT-014) à trancher par le TechLead **si tirée** (A5). |

> **Gate de démarrage** : aucune story ne passe en développement avant que le
> TechLead ait rempli (b) et (c) dans `exec-plan.md`. La partie **PO** de la DoR
> est acquise pour les stories sélectionnées. **Point d'attention DoR spécifique** :
> l'habilitant « thème club » n'est **pleinement Ready** (application aux écrans)
> qu'une fois la **charte livrée** — le TechLead doit expliciter ce qui est
> faisable **avant** la charte pour ne pas bloquer la préparation.

---

## 5. Tableau d'avancement (initialisé)

Statuts : `À faire` · `En cours` · `Doc` · `Review` · `PO` · `Terminé` ·
`Bloqué`. Mis à jour par le chef d'orchestre au fil du sprint.

| Story / lot | Statut | Dépendance clé | Doc feature | Gates (TechLead) | Accept. PO |
|-------------|--------|----------------|-------------|------------------|:----------:|
| Charte graphique *(externe)* | **En cours (hors-bande)** | — | n/a | n/a | n/a |
| Enabling « thème club » | **À faire** *(bloqué appli. sur charte)* | charte externe | via doc thème/feature | ⏳ à désigner | n/a |
| US-002-BACK | **À faire** *(démarrable de suite)* | — | — | ⏳ à désigner | — |
| US-002-FRONT | **À faire** | thème club + US-002-BACK | ✅ attendue | ⏳ à désigner | — |
| US-010 *(volet mineurs)* | **À faire** | intégré US-002-BACK | intégrée à US-002 | ⏳ à désigner | — |
| US-017 *(stretch)* | **À faire** | thème club + US-002 | ✅ attendue si tirée | ⏳ à désigner | — |
| US-003 *(stretch)* | **À faire** | thème club + PO-T4 | ✅ attendue si tirée | ⏳ à désigner | — |

---

## 6. Risques & blocages

| # | Risque / blocage | Impact | Action proposée (levée) |
|---|------------------|--------|-------------------------|
| **R1** | **Glissement de la charte externe** (produite hors-bande via Claude Design) : si elle arrive tard, l'habilitant « thème club » ne peut pas **appliquer** le thème → les **fronts** décalent. | Élevé | **Découpler** : lancer **US-002-BACK en parallèle** (aucune dépendance charte) ; faire préparer par le TechLead la **structure technique** du thème sans attendre la charte ; **délester** US-003/US-017 (stretch) si la charte tarde. **Escalade orchestrateur** si la charte n'est pas disponible à mi-sprint. |
| **R2** | **Rework si le thème est appliqué trop tard** : habiller les écrans après coup = retouche de chaque écran (US-002-FRONT, US-017, US-003). | Moyen-élevé | **Poser le thème club AVANT** les écrans (séquencement §3) ; construire les fronts **directement sur les tokens** du thème club, jamais sur des couleurs en dur ; point de vigilance en gate. |
| **R3** | **RGPD mineurs** (US-002 / US-010, DT-006) : la projection « zéro donnée mineur en public » doit être **côté API**, jamais front-only ; données en **UE**. Première persistance de données personnelles de joueurs. | Élevé | Critère **transverse de DoD** ; gate **architecture** à requérir sur la projection ; **validation PO explicite** « aucune donnée mineur servie au `public` » ; test serveur dédié. Exercice des droits = process manuel documenté (DF-004). |
| **R4** | **PO-T4 — stratégie de cache du service worker** vs contenu runtime (DT-007/DT-009/DT-014), **si US-003 tirée**. | Moyen (si US-003 tirée) | **A5 reconduit** : le TechLead **tranche/acte DT-014** (network-first contenu, cache-first assets versionnés, invalidation au déploiement) **avant de démarrer** US-003 ; **escalade humain** si structurant. |
| **R5** | **Contrat d'API US-002** entre back et front : si le front démarre sans contrat stable, risque de reprise. | Moyen | Séquencer **US-002-BACK avant US-002-FRONT** (§3) ; publier le contrat via `libs/shared-contracts` (DT-013) ; le TechLead fixe le contrat en tête de story. |
| **R6** | **Première feature CRUD sans historique de vélocité applicative** : capacité réelle inconnue (le socle S1 était de l'infra, pas du métier). | Moyen | Engagement **conservateur** (US-002 + volet mineurs) ; US-003/US-017 en **stretch délestable** ; **réévaluation à mi-sprint**. |
| **R7** | **Free tier Cloudflare** (D1 relationnel pour le référentiel). | Faible | Volumétrie très faible (DT-005) → aucun quota attendu. **Règle dure DT-002** : escalade avant tout dépassement. Gate architecture. |

---

## 7. Definition of Done du sprint (rappel des gates)

Une story n'est **Terminée** que si (process.md §DoD) :
- Code implémenté en **TDD**, tests au **vert**.
- **Tous les gates désignés par le TechLead** sont **verts** (un gate bloquant
  interdit le merge).
- **Doc de feature** écrite/mise à jour dans `docs/features/` + index
  (**systématique** pour toute feature — via `doc-writer`).
- **Critères d'acceptation validés par le PO**.
- Fichiers d'avancement jetables `docs/sprint/progress/<story>` **supprimés** à la
  clôture.

Exigences **transverses** à appliquer à toute story livrant de l'UI/API ce sprint :
- **Mobile-first / PWA installable** (DT-009).
- **UI habillée au « thème club »** (dérivé de la charte, §2.2) — **révise A4** :
  le thème Material par défaut `azure-blue` du S1 n'est **plus** la cible pour les
  écrans livrés ce sprint. Construire sur les **tokens** du thème (R2).
- **Cloisonnement des 4 cercles côté API** + **données en UE** (DT-006) ; **aucune
  donnée personnelle de mineur servie au `public`** (US-010, projection serveur).
- **RGPD — droits des personnes (A3/DF-004)** : cloisonnement/projection **codés** ;
  exercice des droits accès/suppression = **process manuel bureau documenté**
  (pas d'outillage applicatif). La doc de feature doit le **mentionner**.
- **Zéro coût récurrent** hors domaine ; escalade avant tout dépassement free tier
  (DT-002).

---

## 8. Arbitrages

### 8.1 Tranchés (décisions actées)

| # | Décision actée | Reflet dans ce plan |
|---|----------------|---------------------|
| **A6** | **Révision d'A4 — charte graphique produite EN AMONT.** Le stakeholder décide de produire la **charte du club** (palette, typo, logo, tonalité) **avant** les écrans, car US-002/017/003 livrent toutes de l'UI et habiller après coup = rework. La charte est un **input design externe** (hors-bande, Claude Design, en parallèle) ; l'équipe la consomme via l'**habilitant « thème club »**. **Remplace** « thème Material par défaut ce sprint, charte plus tard » (A4). | §2.1, §2.2, DoD §7, R1/R2. |
| **A3 / DF-004** *(reconduit)* | **RGPD** : projection/cloisonnement **codés** (côté API) ; **exercice des droits** = process manuel bureau documenté. | §2.3, R3, DoD §7. |
| **A5** *(reconduit, conditionnel)* | **Cache du service worker** (PO-T4/DT-014) : **si US-003 tirée**, le TechLead tranche/acte **avant démarrage**. | §2.4, R4, DoR §4. |

> **Consignation durable (non faite par le `scrum-master`)** : la révision A6 a un
> versant **technique** — remplacer le thème par défaut par le thème club — dont la
> consignation durable revient au **TechLead** (journal technique : DT-010 /
> PO-T5). Un éventuel versant **fonctionnel** (identité de marque comme exigence
> produit) revient au **PO** (journal fonctionnel). Le `scrum-master` est en
> **lecture seule** sur les deux journaux et **n'y écrit pas**.

### 8.2 Points ouverts — à porter à l'orchestrateur (non tranchés ici)

| # | Point ouvert | Pourquoi je ne tranche pas | Renvoi |
|---|--------------|----------------------------|--------|
| **O1** | **Ligne d'engagement stretch/engagé** : US-017 et/ou US-003 doivent-elles rester en stretch ou monter en engagé ? | Dépend du **dimensionnement TechLead** de l'habilitant « thème club » + US-002 (capacité réelle inconnue, R6). | Orchestrateur, **après** `exec-plan.md`. |
| **O2** | **Disponibilité de la charte** : calendrier de livraison de l'input externe (2.1) vs mi-sprint. | Hors de mon contrôle (production hors-bande stakeholder). | Orchestrateur / stakeholder ; **escalade si absente à mi-sprint** (R1). |
| **O3** | **Prépa « thème club » sans charte** : quelle part de l'habilitant est faisable avant la charte ? | Relève du **découpage technique** (TechLead), pas du cadrage sprint. | TechLead (`exec-plan.md`). |

---

_Prochaine étape du flux : le **TechLead** produit/complète `exec-plan.md`
(approche, tâches, **dimensionnement de l'habilitant « thème club »** et de sa
part faisable sans la charte, contrat d'API US-002, reviewers requis, nombre de
developers et modèles) pour les stories engagées — et pour US-003/US-017 en tant
que stretch, avec la levée de PO-T4 (A5) si US-003 est effectivement tirée. Les
points ouverts O1..O3 remontent à l'orchestrateur._

---
---

# ARCHIVE — SPRINT 1 « Socle vivant » (clôturé le 2026-08-17)

> Cadrage détaillé du Sprint 1 conservé dans l'historique git. Ci-dessous la
> **clôture** (état de sortie), qui sert de point de départ au Sprint 2.

## Clôture du Sprint 1

Sprint clôturé par décision du stakeholder (arrêt anticipé, périmètre restant
reporté au Sprint 2).

### Livré et accepté
- **Socle habilitant (LOT 0)** — monorepo Nx+pnpm, app shell Angular+Material+PWA,
  Worker Hono + bindings D1/KV/R2, Terraform Cloudflare (sandbox), CI/CD GitHub
  Actions. Gates code-quality + architecture verts.
- **US-001 « Socle identité & droits » (4 cercles)** — back (auth PBKDF2, sessions
  cookie+KV, middleware d'autorisation) + front (écrans connexion/inscription,
  gardes par cercle). Doc `identite-et-droits.md`. **3 gates verts**, **PO ACCEPTÉE**.
- **US-018 « Mise en ligne du socle sur sous-domaine dédié »** — socle déployé et
  vérifié en ligne (same-origin, free tier). 3 gates verts. **PO ACCEPTÉE** ;
  réserve CA5 (non-régression site/tunnel) **confirmée par le stakeholder**.
- **US-019 « Workflow manuel de `terraform apply` en CI »** — `deploy-infra.yml`
  (`workflow_dispatch`, plan avant apply, gate deux-runs, backend R2, traçabilité).
  3 gates verts. **PO ACCEPTÉE** ; réserve CA4 **confirmée par le stakeholder**.

### Sprint Goal S1 — atteint partiellement
« Squelette vivant » traversé de bout en bout sur sa **moitié identité**
(inscription → connexion → cloisonnement par rôle côté API), **et réellement
déployé en ligne** (US-018/019). La **moitié référentiel + vitrine** du goal n'a
pas été livrée → reportée au Sprint 2.

### Reporté au Sprint 2 (repris en §2 ci-dessus)
- **US-002** (référentiel) — Must, chemin critique ; porte le **volet mineurs**
  d'US-010.
- **US-010** — cloisonnement 4 cercles **côté API livré** (US-001) ; volet
  « zéro donnée mineur en public » à livrer **avec US-002**.
- **US-017** (écran admin des rôles, Should) — issue de la réserve d'US-001 (DF-005).
- **US-003** (vitrine publique) — stretch non tirée.

### Points de suivi ouverts (dette / instruits au fil de l'eau)
- **DT-023 / PO-T9** — centraliser `MIN_PASSWORD_LENGTH` dans `shared-contracts`
  (à lever lors d'une story auth ultérieure).
- **PO-T5** — thématisation Angular Material : **repris ce sprint** via l'habilitant
  « thème club » (A6).
- Suggestions non bloquantes des gates US-001 (commentaire `logout`, message login
  sur 5xx, route 404) — au fil de l'eau.
- **Rétrospective** : hors périmètre de l'outillage d'agents.
