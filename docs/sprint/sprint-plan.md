# Plan de sprint — Sprint 1 « Socle vivant »

Plan de sprint, propriété du `scrum-master`. Cadre le **premier incrément** de
Pumas-de-pau-v2 à partir de [`backlog.md`](backlog.md), en cohérence avec les
décisions durables ([`DF-001/003`](../decisions/decisions-fonctionnelles.md),
[`DT-001..010`](../decisions/decisions-techniques.md)) et le processus d'équipe
([`process.md`](../team/process.md)).

> **Statut du cadrage** : niveau *sprint* (périmètre, séquencement, dépendances,
> risques). Le **découpage technique en tâches, le choix des reviewers, le nombre
> de developers et les modèles** relèvent du **TechLead** (`exec-plan.md`, étape
> suivante). Ce plan **ne fait pas** ce découpage. **Arbitrages A1..A5 tranchés
> par l'humain** — aucune question ouverte (voir §8).

> **État du dépôt au cadrage** : **greenfield**. Aucun code, aucun `package.json`,
> aucun scaffolding (ni monorepo Nx, ni Angular/Material/PWA, ni Worker Hono, ni
> Terraform, ni CI/CD), aucune feature documentée. Ce fait est **structurant**
> pour ce premier sprint (voir R1).

---

## 1. Objectif de sprint (Sprint Goal)

**Établir un « squelette vivant » de bout en bout, déployé sur la sandbox
Cloudflare en PWA installable : un membre s'inscrit et se connecte, le
bureau-admin lui attribue un rôle parmi les 4 cercles, gère le référentiel
(catégories / équipes / joueurs), et la vitrine publique modernisée est en ligne
— le tout avec cloisonnement RGPD appliqué côté API.**

**Démonstration attendue en fin de sprint** :
1. Ouvrir l'URL sandbox sur mobile → vitrine v2 responsive, installable (PWA).
2. S'auto-inscrire, se connecter → accès conforme au rôle (un `public` non
   connecté est refusé sur les écrans internes).
3. En `bureau-admin` : attribuer un rôle, créer une catégorie / équipe,
   rattacher un joueur → l'effectif se met à jour sans re-saisie.
4. Vérifier qu'aucune donnée personnelle de mineur n'est visible en `public`.

**Pourquoi ce goal** : il matérialise le **chemin critique** de tout le MVP (le
socle US-001 + US-002 est un prérequis dur de presque toutes les autres stories)
**et** de-risque la stack complète (Angular/Material/PWA ↔ Hono/D1/KV ↔ Terraform
↔ CI/CD) en la traversant une première fois de bout en bout. Il livre en plus une
valeur publique immédiate (la vitrine, canal d'acquisition, DF-001).

---

## 2. Périmètre retenu

### 2.1 Travail habilitant (enabling) — préalable dur, non porté par une US

Aucune US du backlog ne porte le **socle technique** ; il est décrit par les
décisions DT-001..010 mais reste **implicite**. Il conditionne toutes les stories
et **domine la capacité du Sprint 1**. À **dimensionner explicitement par le
TechLead** dans l'`exec-plan.md` (candidat à un lot « Sprint 0 » interne).

Contenu attendu (cadrage, non exhaustif — le TechLead tranche) :
- Monorepo **Nx** + **pnpm**, dépôt GitHub, **CI/CD GitHub Actions** (DT-001).
- **Terraform** (provider Cloudflare) : Pages, Worker, **D1**, **KV**, R2,
  domaine custom, environnement **sandbox unique** (DT-002, DT-003, DT-008).
- **App shell Angular + Angular Material** (DT-010) + **PWA** installable
  (manifest, service worker app-shell/assets) — **mobile-first** (DT-009).
- **Worker Hono** + socle **auth maison** (sessions cookie signé + KV) sur lequel
  s'appuie US-001 (DT-005).

### 2.2 Stories engagées (committed)

| ID | Titre | MoSCoW | Justification d'entrée |
|----|-------|--------|------------------------|
| US-001 | Socle identité & droits (4 cercles) | Must | Prérequis dur de toute fonction interne et du RGPD ; ouvre le chemin critique. |
| US-002 | Référentiel catégories/équipes/joueurs | Must | Source de données unique ; socle de la composante B et de la gestion sportive. Dépend d'US-001. |
| US-010 | Confidentialité mineurs (RGPD) | Must | **Transverse** : cloisonnement appliqué côté API dès US-001/002 (DT-006). Contrainte non négociable DF-001. |

### 2.3 Story « stretch » (candidate, conditionnée à la capacité)

| ID | Titre | MoSCoW | Condition |
|----|-------|--------|-----------|
| US-003 | Vitrine publique modernisée | Must | **Parallélisable** (publique, sans dépendance à l'auth) une fois l'app shell prêt. Reste **stretch délestable** (décision A1) : si le socle habilitant déborde, elle **glisse au Sprint 2 sans mettre en péril le Sprint Goal**. Exerce le chemin « contenu servi au runtime » (DT-007) + PWA. |

> **Pourquoi US-003 en stretch et non engagée** (décision A1) : le socle habilitant
> (2.1) est lourd et sans historique de vélocité (greenfield). Engager en plus une
> story UI publique complète ferait courir un risque de sur-engagement. On la garde
> comme gain public à forte valeur, **parallélisable**, mais **délestable**.

### 2.4 Stories repoussées (et pourquoi)

| ID | Titre | MoSCoW | Report → | Motif |
|----|-------|--------|----------|-------|
| US-004 | Édition vitrine par un non-technique | Must | Sprint 2 | Dépend d'US-003 (vitrine existante) **et** d'US-001 (rôle habilité). Suite naturelle de la vitrine. |
| US-005 | Appel à rejoindre le club | Should | Sprint 2 | Se greffe sur la vitrine (US-003) ; valeur d'acquisition mais non bloquante. |
| US-008 | Gérer l'effectif (roster) | Must | Sprint 2 | Première brique **coach** ; dépend d'US-002 (référentiel) + US-001. Ouvre la boucle d'adoption. |
| US-006 | Convoquer à un entraînement | Must | Sprint 2 | Dépend d'US-008/002/001. Cœur de la preuve d'adoption — à traiter en lot cohérent. |
| US-007 | Répondre à une convocation | Must | Sprint 2 | Dépend d'US-006. Complète la boucle convocation/présence. |
| US-009 | Sélectionner pour un match | Must | Sprint 2/3 | Dépend d'US-016 (entité match) + effectif US-008. |
| US-016 | Entité Matchs | Should | Sprint 2/3 | Composante C ; prérequis d'US-015 et support d'US-009. |
| US-014 | Officiels : liste + diplômes + validité | Should | Sprint 2/3 | Composante C ; autonome mais cible bureau, hors boucle d'adoption quotidienne. |
| US-015 | Officiels : affectation sur matchs | Should | Sprint 3 | Dépend d'US-016 **et** US-014 ; dernière de la chaîne officiels. |
| US-013 | Relais réseaux sociaux (FB/Insta) | Should | Sprint 3+ | Risque externe fort (API Meta, PO-T2) ; doit **rester hors chemin critique**. |
| US-011 | Calendriers inter-cat. visibilité/export | Won't (now) | Incrément suivant | Hors MVP (DF-003). |
| US-012 | Gestion des licences | Won't (now) | Long terme | Hors MVP (DF-001). |

> **Découpage MVP multi-sprints — confirmé (décision A2)** : le MVP élargi à 3
> composantes (DF-003, « candidat à un découpage en 2 sprints ») est **acté en
> plusieurs sprints**. Sprint 1 = socle + vitrine ; la **boucle coach**
> (US-006/007/008/009) et la **composante sportive** (US-016/014/015) forment les
> lots des sprints suivants.

---

## 3. Séquencement & dépendances

```
[ENABLING socle technique]  ── bloque tout ──┐
   (Nx, Terraform, Pages/Worker/D1/KV,        │
    app shell Angular+Material+PWA, auth base) │
                                               ▼
   ┌─────────────────────────────┐   ┌──────────────────────────┐
   │ US-001 identité & droits    │   │ US-003 vitrine (stretch) │  ‖ parallèle
   │ (bloque US-002)             │   │ (publique, sans auth)    │
   └──────────────┬──────────────┘   └──────────────────────────┘
                  ▼
   ┌─────────────────────────────┐
   │ US-002 référentiel          │
   └─────────────────────────────┘

   US-010 (RGPD) ── TRANSVERSE : appliqué dans US-001/002 (et US-003),
                    vérifié en Definition of Done.
```

**Ordre recommandé** :
1. **Socle habilitant** (bloquant absolu — rien ne démarre sans lui).
2. **US-001** (après le socle ; **bloque** US-002 car le rôle `bureau-admin` est
   requis pour gérer le référentiel).
3. **US-002** (après US-001).
4. **US-003** *(stretch)* — **parallélisable** avec US-001/002 dès que l'app shell
   existe (aucune dépendance à l'auth ; contenu public servi au runtime, DT-007).
5. **US-010** — **transverse**, pas une brique séquentielle : le cloisonnement des
   4 cercles est implémenté **côté API** (DT-006) au fil d'US-001/002/003 et
   **validé au DoD**.

**Parallélisation** : une fois le socle posé, deux pistes indépendantes —
*identité+référentiel* (US-001 → US-002) et *vitrine publique* (US-003) — peuvent
être menées en parallèle par des developers distincts (à confirmer/dimensionner
par le TechLead). **Bloquant intra-sprint** : US-001 → US-002.

---

## 4. Definition of Ready (par story sélectionnée)

Rappel DoR (process.md) : (a) US + critères d'acceptation clairs (PO) ·
(b) approche technique + tâches (TechLead) · (c) reviewers requis (TechLead).

| Story | (a) US + critères PO | (b) Approche/tâches TechLead | (c) Reviewers désignés | Verdict DoR |
|-------|:--------------------:|:----------------------------:|:----------------------:|-------------|
| US-001 | ✅ (backlog) | ⏳ à produire | ⏳ à produire | **Partiel** — PO-ready ; en attente `exec-plan.md` |
| US-002 | ✅ (backlog) | ⏳ à produire | ⏳ à produire | **Partiel** — PO-ready ; en attente `exec-plan.md` |
| US-010 | ✅ (backlog) | ⏳ à produire | ⏳ à produire | **Partiel** — transverse ; périmètre RGPD **tranché** (A3 : cloisonnement codé, droits accès/suppression en process manuel) |
| US-003 *(stretch)* | ✅ (backlog) | ⏳ à produire | ⏳ à produire | **Partiel** — PO-ready ; PO-T5 **tranché** (A4 : thème Material par défaut) ; PO-T4 à trancher par le TechLead **uniquement si la story est tirée** (A5) |

> **Gate de démarrage** : aucune story ne passe en développement avant que le
> TechLead ait rempli (b) et (c) dans `exec-plan.md`. À ce stade du cadrage, la
> partie **PO** de la DoR est acquise pour les 4 stories ; la partie **TechLead**
> est l'étape suivante du flux. Les points ouverts PO-T4/PO-T5 côté US-003 sont
> soit tranchés (PO-T5 → A4), soit conditionnés au tirage effectif de la story
> (PO-T4 → A5) : ils ne bloquent pas le Sprint Goal.

---

## 5. Tableau d'avancement

Statuts : `À faire` · `En cours` · `Doc` · `Review` · `PO` · `Terminé`.
Mis à jour par le chef d'orchestre au fil du sprint.

| Story | Statut | Enabling requis | Doc feature | Gates (TechLead) | Accept. PO |
|-------|--------|-----------------|-------------|------------------|:----------:|
| _Socle habilitant (LOT 0)_ | **Terminé** | — | n/a (infra) | code-quality + architecture ✅ | n/a |
| US-001 | **Terminé** | oui | ✅ `identite-et-droits.md` | code-quality + architecture + documentation ✅ | ✅ ACCEPTÉE |
| US-002 | **Reporté → Sprint 2** | oui | — | — | — |
| US-010 | **Partiel** (roule au S2) | oui (transverse) | intégrée à US-001 | via gate architecture US-001 ✅ | volet mineurs avec US-002 |
| US-003 *(stretch)* | **Non tirée → Sprint 2** | oui | — | — | — |

---

## 6. Risques & blocages

| # | Risque / blocage | Impact | Action proposée (levée) |
|---|------------------|--------|-------------------------|
| **R1** | **Socle habilitant implicite** (scaffolding + infra + PWA + Material + auth + CI/CD) non porté par une US ; domine la capacité Sprint 1. Risque de **sur-engagement**. | Élevé | TechLead **chiffre explicitement** ce lot dans l'`exec-plan.md` (lot « Sprint 0 » interne). US-003 maintenue en **stretch délestable** (décision A1 actée). |
| **R2** | **Faisabilité free tier Cloudflare** de la stack complète (D1 relationnel, KV sessions, Pages, Worker). | Moyen | DT-002/004/005 anticipent une **volumétrie faible** (~10 conn./jour) → aucun quota attendu. **Règle dure DT-002** : tout dépassement free tier **escaladé au stakeholder AVANT** engagement. Gate architecture. |
| **R3** | **Sécurité de l'auth maison** (DT-005) : repose entièrement sur l'implémentation (hachage MDP, sessions, protection des routes). | Élevé | **TDD obligatoire** sur US-001 ; gates **code-quality + architecture** à requérir par le TechLead sur US-001. |
| **R4** | **RGPD mineurs** (US-010 / DT-006) : cloisonnement doit être **côté API**, jamais front-only ; données en **UE**. | Élevé | Critère transverse de DoD ; gate **architecture** sur le cloisonnement des 4 cercles ; validation PO explicite « aucune donnée mineur en `public` ». **Décision A3** : le cloisonnement est **codé** ce sprint, mais l'**exercice des droits accès/suppression** relève d'un **process manuel bureau documenté** (pas d'outillage applicatif au MVP). |
| **R5** | **US-013 (API Meta)** : dépendance externe forte (auth, app review, stories éphémères incertaines). | Moyen | **Hors Sprint 1** ; **jamais sur le chemin critique** (PO-T2). Instruire la faisabilité au moment de la story. |
| **R6** | **PO-T4** : stratégie de fraîcheur/cache du service worker vs **contenu runtime** (DT-007). | Moyen (uniquement **si US-003 est tirée**) | **Décision A5** : sans objet en engagement (US-003 = stretch). **Si** la vitrine est effectivement tirée, le **TechLead tranche** la stratégie de cache (ex. network-first sur contenu API, cache-first sur assets versionnés + invalidation au déploiement) **avant de démarrer** la story ; **escalade humain** si structurant. |
| **R7** | **PO-T5** : thématisation Angular Material aux couleurs du club. | Faible | **Tranché (décision A4)** : **thème Material par défaut** ce sprint (DT-010) ; charte/palette du club appliquée **plus tard** (raffinable sans re-archi). Risque clos pour Sprint 1. |
| **R8** | **Greenfield sans historique de vélocité** : capacité réelle inconnue. | Moyen | Engagement **conservateur** (socle + US-001/002/010) ; US-003 en stretch ; réévaluation à mi-sprint. |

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
- **Mobile-first / PWA installable** (DT-009) — condition de DoD, pas une story.
- **UI sur thème Angular Material par défaut** (DT-010 / décision A4) — la charte
  club n'est **pas** attendue ce sprint.
- **Cloisonnement des 4 cercles côté API** + **données en UE** (DT-006) ; aucune
  donnée personnelle de mineur servie au `public` (US-010).
- **RGPD — droits des personnes (décision A3)** : le **cloisonnement d'accès est
  codé** ; l'**exercice des droits accès/suppression** est couvert par un
  **process manuel bureau documenté** au MVP (pas d'outillage applicatif ce
  sprint). La doc de feature US-010 doit **mentionner** ce process manuel.
- **Zéro coût récurrent** hors domaine ; escalade avant tout dépassement free tier
  (DT-002).

---

## 8. Arbitrages — tranchés (décisions actées)

Les points remontés au cadrage ont été **tranchés par l'humain**. Aucun arbitrage
n'est laissé en suspens.

| # | Décision actée | Reflet dans ce plan |
|---|----------------|---------------------|
| **A1** | **Forme du Sprint 1 = socle-centré.** US-001/002/010 **engagées** ; US-003 (vitrine) reste **stretch délestable** (glisse au Sprint 2 si le socle habilitant déborde). | §2.2, §2.3, R1/R8. |
| **A2** | **Découpage MVP multi-sprints confirmé.** Boucle coach (US-006/007/008/009) et composante sportive (US-016/014/015) = lots des sprints suivants (cohérent DF-003). | §2.4. |
| **A3** | **RGPD (US-010) :** le **cloisonnement d'accès est codé** (côté API, 4 cercles, DT-006) ; l'**exercice des droits accès/suppression** passe par un **process manuel bureau documenté** au MVP — **pas d'outillage applicatif** ce sprint. | DoR US-010 (§4), R4, DoD transverse (§7). |
| **A4** | **Charte : thème Angular Material par défaut** ce sprint (DT-010) ; charte/palette du club appliquée **plus tard**. | R7, DoD (§7). |
| **A5** | **Sans objet en engagement** (US-003 = stretch). **Si US-003 est effectivement tirée**, la **stratégie de cache du service worker** (PO-T4 vs contenu runtime DT-007) doit être **tranchée par le TechLead avant de démarrer** la vitrine. | R6, DoR US-003 (§4). |

> **Note journal de décisions** : la décision durable A3 (arbitrage RGPD au MVP)
> sera consignée par le **PO** au journal fonctionnel. Le `scrum-master` est en
> **lecture seule** sur les deux journaux et n'y écrit pas.

---

_Prochaine étape du flux : le **TechLead** produit `exec-plan.md` (approche,
tâches, dimensionnement du socle habilitant, reviewers requis, nombre de
developers et modèles) pour les stories engagées — et pour US-003 en tant que
stretch, avec la levée de PO-T4 (A5) si elle est effectivement tirée._

---

## 9. Clôture du sprint (2026-08-17)

Sprint clôturé par décision du stakeholder (arrêt anticipé, périmètre restant
reporté au Sprint 2).

### Livré et accepté
- **Socle habilitant (LOT 0)** — monorepo Nx+pnpm, app shell Angular+Material+PWA,
  Worker Hono + bindings D1/KV/R2, Terraform Cloudflare (sandbox), CI/CD GitHub
  Actions. Gates code-quality + architecture verts (commits `76c6880`→`aba801a`).
- **US-001 « Socle identité & droits » (4 cercles)** — back (auth PBKDF2, sessions
  cookie+KV, middleware d'autorisation) + front (écrans connexion/inscription,
  gardes par cercle, intégration shell). Doc de feature `identite-et-droits.md`.
  **3 gates verts**, **PO ACCEPTÉE** (commits `ec75710`→`8906f1c`).

### Sprint Goal — atteint partiellement
Le « squelette vivant » est traversé de bout en bout sur sa **moitié identité**
(inscription → connexion → cloisonnement par rôle appliqué côté API). La **moitié
référentiel + vitrine** du goal n'est pas livrée. **Déploiement sandbox réel non
effectué** : le code IaC/CI est prêt mais l'exécution dépend des credentials
Cloudflare + secrets GitHub (escalade **E4**, à la charge de l'humain).

### Reporté au Sprint 2
- **US-002** (référentiel catégories/équipes/joueurs) — Must, chemin critique,
  **décalée par décision stakeholder**. Porte le volet **mineurs** d'US-010.
- **US-003** (vitrine publique) — stretch **non tirée**.
- **US-010** — cloisonnement 4 cercles **côté API livré** via US-001 ; volet
  « zéro donnée mineur en public » reste à livrer **avec US-002**.
- **US-017** (écran d'admin des rôles, Should) — nouvelle story issue de la
  réserve d'acceptation d'US-001 (DF-005).

### Points de suivi ouverts (dette / à instruire au S2)
- **DT-018 à réaligner** sur la topologie same-origin actée en **DT-021** avant la
  première CD réelle (E4).
- **DT-023** — centraliser `MIN_PASSWORD_LENGTH` dans `shared-contracts`.
- Suggestions non bloquantes des gates US-001 (commentaire `logout`, message login
  sur 5xx, route 404) — à traiter au fil de l'eau.
- **Rétrospective** : non couverte par l'outillage d'agents (pas d'agent dédié) —
  à mener hors-bande si souhaité.
