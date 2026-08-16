# Plan d'exécution — Sprint 1 « Socle vivant »

Plan d'exécution technique, propriété du `tech-lead`. Traduit le
[`sprint-plan.md`](sprint-plan.md) (objectif « Socle vivant », arbitrages
A1..A5) et le [`backlog.md`](backlog.md) en un **plan dispatchable** : approche,
tâches, developers + modèles, reviewers requis. En cohérence stricte avec les
décisions durables ([`DT-001..014`](../decisions/decisions-techniques.md),
[`DF-001/003/004`](../decisions/decisions-fonctionnelles.md)) et le processus
([`process.md`](../team/process.md)).

> **État du dépôt** : **greenfield confirmé** (aucun code, aucun `package.json`,
> aucun scaffolding). Le **socle habilitant** est donc traité ici comme un **lot
> de tâches à part entière (LOT 0)**, en amont des US, conformément à R1.

> **Portée** : LOT 0 (socle) + US-001 + US-002 **engagés** ; US-010 **transverse**
> (pas de tâche isolée, exigences injectées dans US-001/002/003 + DoD) ; US-003
> **stretch délestable** (planifiée mais non engagée — A1). Le doc-writer
> s'exécute **systématiquement** pour toute US livrant une feature (hors sélection
> de gates).

---

## 1. Approche technique & ordre de bataille

### 1.1 Principe directeur

De-risquer la stack en la **traversant une fois de bout en bout** (Angular/
Material/PWA ↔ Hono/D1/KV ↔ Terraform ↔ CI/CD) avant d'empiler des features. Le
socle est **majoritairement séquentiel au démarrage** (le scaffolding Nx bloque
tout), puis **s'ouvre à la parallélisation** dès que les frontières de modules
sont posées.

### 1.2 Ordre de bataille

```
LOT 0 · Socle habilitant  ── bloque tout ───────────────────────────┐
  T01 bootstrap Nx (SÉQUENTIEL, prérequis unique)                    │
      └─► T02 app shell Angular+Material+PWA ┐                       │
          T03 socle Worker Hono + bindings   ├─ EN PARALLÈLE         │
          T04 Terraform Cloudflare           ┘                       │
              └─► T05 CI/CD GitHub Actions (convergence)             │
                                                                     ▼
LOT 1 · US-001 identité & droits            LOT 3 · US-003 vitrine (STRETCH)
  US001-BACK (auth+middleware+rôles)    ‖     US003-BACK (contenu runtime D1)
      └─► US001-FRONT (login/guards)    ‖         └─► US003-FRONT (pages publiques)
              │                          (parallèle : publique, sans auth)
              ▼
LOT 2 · US-002 référentiel
  US002-BACK (CRUD + projection RGPD)
      └─► US002-FRONT (écrans bureau-admin)

US-010 (RGPD) ── TRANSVERSE : middleware 4 cercles (US001-BACK), projection
                 « zéro donnée mineur en public » (US002-BACK), zéro donnée perso
                 sur la vitrine (US003). Vérifié au DoD + gate architecture.
```

**Chemin critique** : `T01 → T03 → US001-BACK → US002-BACK → US002-FRONT`. Tout
retard sur le socle consomme le stretch US-003 en premier (A1).

---

## 2. Structure du monorepo, patterns & conventions imposés

### 2.1 Arborescence cible (frontières de modules — DT-013)

```
/ (racine Nx + pnpm)
├─ apps/
│  ├─ web/            # SPA Angular + Angular Material + PWA (DT-001/009/010)
│  └─ api/            # Worker Hono UNIQUE (DT-001/005, PO-T1 → DT-011)
├─ libs/
│  └─ shared-contracts/   # types & schémas partagés front↔back (DTO, rôles, erreurs)
├─ infra/
│  └─ terraform/     # IaC Cloudflare : Pages, Worker, D1, KV, R2, domaine (DT-002/003)
├─ migrations/       # migrations de schéma D1 (jouées par wrangler/CI, PAS Terraform)
└─ .github/workflows/    # CI/CD GitHub Actions (build, test, lint, deploy)
```

**Règle de frontière** : `apps/web` et `apps/api` ne partagent **que** via
`libs/shared-contracts` (types de DTO, énum des 4 cercles, codes d'erreur). Aucun
import croisé direct app↔app. Une responsabilité par unité.

### 2.2 Patterns & libs imposés (cohérence DT)

- **Front** : Angular (dernière stable) + **Angular Material** par défaut (DT-010,
  thème **par défaut** ce sprint — A4/DT-010, PAS de charte club) ; **SPA pure**,
  ni SSR ni prerender (DT-007) ; **PWA installable** (manifest + service worker
  app-shell/assets) via le schematic officiel `@angular/pwa` (DT-009) ;
  **mobile-first** obligatoire sur toute UI (DT-009, exigence de DoD).
- **Back** : **Hono dans un Worker unique** (DT-011). Organisation en
  `routes/` + `middleware/` ; l'**autorisation est un middleware serveur**
  appliqué avant tout handler protégé (DT-006 — le front ne fait jamais foi).
- **Persistance** : **D1** (relationnel, `location hint = Europe`) pour comptes/
  rôles/référentiel/contenu vitrine ; **KV** pour sessions + cache ; **R2** pour
  médias (DT-004/006).
- **Auth** : sessions **cookie signé + KV** ; **hachage MDP = PBKDF2 via WebCrypto**
  (natif Workers, zéro dépendance edge — DT-012) ; auto-inscription puis attribution
  de rôle par `bureau-admin` (DT-005).
- **Frontière IaC** : **Terraform = ressources d'infra déclaratives** ; **wrangler +
  CI = déploiement du code Worker + migrations D1** (DT-003, strict).
- **Tests** : **TDD obligatoire** (rouge → vert → refactor), particulièrement sur
  l'auth (R3). Vitest pour le Worker, la config de test Angular par défaut (Nx) pour
  le front. Tests au vert = condition de DoD.
- **Conventions** : ESLint + Prettier + tsconfig strict posés en T01 et **répliqués
  par toutes les tâches** ; commits conventionnels ; un `progress/` par tâche.

### 2.3 Exigences transverses de DoD (toute tâche livrant UI/API)

Mobile-first/PWA (DT-009) · thème Material par défaut (A4) · **cloisonnement 4
cercles côté API** + données UE (DT-006) · **zéro donnée personnelle de mineur en
`public`** (US-010) · zéro coût récurrent hors domaine, **escalade avant tout
dépassement free tier** (DT-002).

---

## 3. Découpage en lots & tâches

Convention d'identifiants : **story-id** = `SOCLE` / `US001` / `US002` / `US003` ;
fichier d'avancement jetable = `docs/sprint/progress/<story-id>-<task-id>.md`
(ex. `SOCLE-T03.md`, `US001-BACK.md`).

### LOT 0 — Socle habilitant (`SOCLE`) — enabling, non porté par une US

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **T01** | Bootstrap monorepo **Nx + pnpm** : workspace, `apps/web` (Angular vide), `apps/api` (Worker vide), `libs/shared-contracts`, ESLint/Prettier/tsconfig strict, scripts. Pose les **frontières de modules** (§2.1) et le **contrat de nommage des ressources Cloudflare** (consommé par T03/T04). | — | `pnpm install` OK ; `nx lint`/`nx test`/`nx build` passent sur les 3 projets vides ; conventions committées. |
| **T02** | **App shell Angular + Angular Material + PWA** : `ng add @angular/material` (thème défaut), `@angular/pwa` (manifest + service worker app-shell/assets), layout **mobile-first** responsive, routing de base, shell de navigation. **Invalidation du SW à chaque déploiement** documentée/configurée. | T01 | App installable sur mobile (manifest + SW enregistré) ; layout responsive sans zoom ; build de prod servable en statique. |
| **T03** | **Socle Worker Hono** : bootstrap Hono (Worker **unique**), structure `routes/`+`middleware/`, **bindings D1/KV/R2** (`wrangler.toml`), **outillage de migrations D1** (dossier `migrations/` + script wrangler), route `GET /health`, harnais de tests Vitest. | T01 | `/health` répond en local (wrangler dev) ; une migration D1 vide s'applique ; test Vitest au vert. |
| **T04** | **Terraform Cloudflare** (provider) : Pages, Worker, **D1 (`location = eu`)**, KV, R2, domaine custom, **environnement sandbox unique** (DT-008). Respecte la **frontière DT-003** (aucune migration/déploiement de code dans Terraform). | T01 (nommage) | `terraform plan` cohérent sur le free tier ; ressources déclarées et nommées selon le contrat T01 ; **aucun quota payant** (sinon escalade E2). |
| **T05** | **CI/CD GitHub Actions** : workflows build+lint+test (Nx affected), déploiement **Pages** (front) + **wrangler deploy** (Worker) + **migrations D1** en CI (DT-003). | T02, T03, T04 | Pipeline vert de bout en bout sur la sandbox (front + worker déployés, migration jouée). |

> **Note secrets (E4)** : T04/T05 ne peuvent **réellement** provisionner/déployer
> qu'avec des **credentials Cloudflare + un repo GitHub configuré** (voir §7). En
> leur absence, les tâches livrent le **code IaC/CI validé (`plan`/dry-run)** et
> l'exécution réelle est jouée par l'humain — ce n'est pas un blocage de code.

### LOT 1 — US-001 Socle identité & droits (`US001`) · porte le cœur d'US-010

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **US001-BACK** | Schéma D1 (users, rôles = 4 cercles, sessions) + migrations ; **hachage PBKDF2/WebCrypto** ; endpoints **inscription / login / logout / me** (cookie signé + KV) ; **middleware d'autorisation 4 cercles** (refus `public` sur routes internes — cœur RGPD US-010) ; endpoint **attribution/retrait de rôle par `bureau-admin`** (reflété à la prochaine session). **TDD strict** (R3). | LOT 0 (T01, T03) | Tous les critères d'acceptation US-001 couverts par des tests au vert ; un `public` non connecté est refusé côté API ; contrat d'API publié dans `libs/shared-contracts`. |
| **US001-FRONT** | Écrans **connexion / inscription** (Material), service d'auth Angular, **garde de route par rôle**, gestion de session, redirection « invité à se connecter » sur accès interne non autorisé. Mobile-first. | US001-BACK (contrat) | Parcours login/logout fonctionnel contre l'API ; un rôle `coach-staff` n'atteint pas les écrans `bureau-admin` ; responsive. |

### LOT 2 — US-002 Référentiel (`US002`) · porte le volet mineurs d'US-010

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **US002-BACK** | Schéma D1 (catégories, équipes, joueurs, rattachement joueur↔équipe, marquage **mineur/données personnelles**) + migrations ; endpoints **CRUD** protégés par le middleware (`bureau-admin`) ; **projection RGPD** : les **données personnelles de mineurs ne sont jamais servies au `public`** (filtrage côté API — DT-006/US-010). TDD. | US001-BACK (middleware/rôles) | Critères US-002 couverts par tests ; un joueur rattaché apparaît dans l'effectif **sans re-saisie** ; **aucune donnée mineur** dans la projection publique (test dédié). |
| **US002-FRONT** | Écrans **bureau-admin** : gestion catégories / équipes / joueurs (formulaires + tables Material), rattachement joueur→équipe, vue effectif. Mobile-first. | US002-BACK (contrat) | Création catégorie/équipe + rattachement joueur fonctionnels ; effectif à jour sans re-saisie ; responsive. |

### LOT 3 — US-003 Vitrine (`US003`) — **STRETCH délestable** (A1)

> **Prérequis de démarrage (A5)** : la **stratégie de cache du service worker vs
> contenu runtime** (PO-T4/DT-007) doit être **actée avant** de démarrer. Défaut
> proposé et consigné en **DT-014** (network-first sur l'API de contenu, cache-first
> sur assets versionnés + invalidation au déploiement). **À confirmer / escalader
> (E1) si jugé structurant** — uniquement **si la story est effectivement tirée**.

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **US003-BACK** | Schéma D1 **contenu vitrine** + migrations ; endpoints **publics de lecture servis au runtime** (DT-007) ; **aucune donnée personnelle exposée**. TDD. | LOT 0 (T03) | Contenu servable via l'API ; publication instantanée (pas de rebuild) ; test « zéro donnée perso ». |
| **US003-FRONT** | **Pages vitrine publiques** responsive reprenant les contenus v1 (pas de perte d'info), consommation de l'API runtime, mobile-first, PWA. | US003-BACK ; LOT 0 (T02) | Vitrine responsive lisible sans zoom ; contenus v1 repris ; aucune donnée perso affichée. |

---

## 4. Plan des developers — vagues, parallélisation & modèles

**Règle** : Haiku interdit. **Sonnet** = tâche standard bien cadrée ; **Opus** =
complexe / transverse / à fort risque (sécurité, IaC, RGPD, structurant).

| Vague | Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|-------|:-------------:|:-----------:|-------------------------|
| **A** | SOCLE-T01 | **Opus** | Non (prérequis unique) | Structurant : pose **toutes** les frontières de modules, le tooling et le contrat de nommage. Une erreur ici se propage à tout le sprint. |
| **B** | SOCLE-T02 | **Sonnet** | Oui (‖ T03, T04) | App shell Material + PWA largement outillé par schematics ; standard. Vigilance SW/invalidation cadrée par DoD. |
| **B** | SOCLE-T03 | **Opus** | Oui (‖ T02, T04) | Socle du back **sur lequel repose la sécurité auth (R3)** ; bindings + migrations + middleware structurants et transverses. |
| **B** | SOCLE-T04 | **Opus** | Oui (‖ T02, T03) | IaC Cloudflare à **fort risque** (free tier R2, frontière DT-003, provisioning peu tolérant à l'erreur). |
| **C** | SOCLE-T05 | **Sonnet** | Non (convergence) | Workflows GitHub Actions standards et bien documentés ; assemble l'existant. |
| **D** | US001-BACK | **Opus** | Oui (‖ US003-BACK) | **Sécurité auth maison (R3) + cloisonnement RGPD (R4)** : le point le plus à risque du sprint. TDD strict. |
| **D** | US003-BACK | **Sonnet** | Oui (‖ US001-BACK) | *Stretch.* CRUD de contenu public servi au runtime ; pas de sécurité/données sensibles. |
| **E** | US001-FRONT | **Sonnet** | Oui (‖ US003-FRONT) | UI Material + guards Angular, standard, cadré par le contrat back. |
| **E** | US003-FRONT | **Sonnet** | Oui (‖ US001-FRONT) | *Stretch.* Pages publiques responsive standard. |
| **F** | US002-BACK | **Opus** | Non | **Projection RGPD « zéro donnée mineur en public » (R4)** = surface à plus forte conséquence ; modélisation de données personnelles sensible. |
| **G** | US002-FRONT | **Sonnet** | Non | Écrans CRUD bureau-admin standard (Material), cadrés par le contrat back. |

**Parallélisme maximal** : Vague B = **3 developers** simultanés. Vagues D/E =
**2 developers** simultanés (piste identité **‖** piste vitrine si stretch tiré).
Si US-003 est délestée, les vagues D/E se réduisent à la seule piste US-001.

**Dépendances d'état partagé à respecter** : `libs/shared-contracts` est écrit par
les tâches BACK **avant** que les FRONT ne s'y branchent → les FRONT démarrent
**après** publication du contrat (d'où le séquençage BACK→FRONT dans chaque US).

---

## 5. Reviewers requis (gates) — au cas par cas

Sélection **délibérée**, pas les trois systématiquement. Le `doc-writer`
s'exécute **systématiquement** sur chaque US livrant une feature (US-001, US-002,
US-003) et **n'est pas** un gate. **B** = bloquant (interdit le merge).

| Lot / Story | code-quality | architecture | documentation | Justification |
|-------------|:---:|:---:|:---:|---------------|
| **LOT 0 (socle)** | **B** | **B** | — | Le socle fige tooling, frontières de modules, IaC free tier (R2) et la frontière Terraform/wrangler (DT-003) : **architecture + qualité bloquants**. **Pas de gate documentation** : infra, aucune feature utilisateur → pas de doc de feature (donc pas de doc-writer non plus sur ce lot). |
| **US-001** | **B** | **B** | **B** | R3 **exige explicitement** code-quality + architecture sur l'auth maison (sécurité) ; architecture couvre aussi le cloisonnement 4 cercles (R4/US-010) ; feature → documentation bloquante (feature + rôles/middleware). **Les trois.** |
| **US-002** | **B** | **B** | **B** | architecture bloquant = **projection RGPD mineurs** (R4, « un manquement invalide le produit ») ; code-quality bloquant car la **logique de projection RGPD est neuve et à conséquence** ; documentation bloquante = feature + **mention du process manuel RGPD (DF-004)**. |
| **US-003** *(si tiré)* | — | **B** | **B** | architecture bloquant = **stratégie de cache SW vs contenu runtime** (PO-T4/DT-007/DT-014) + garantie « zéro donnée perso ». documentation bloquante = feature vitrine. **code-quality exclu** : front public standard, **sans sécurité ni données sensibles**, pattern déjà verrouillé/revu en LOT 0 & US-001 → gain marginal. |

---

## 6. Décisions techniques prises à ce découpage (journal DT)

Consignées dans [`decisions-techniques.md`](../decisions/decisions-techniques.md)
(propriété TechLead) :

- **DT-011** — Worker Hono **unique** (résout PO-T1) : simplicité pour un
  mainteneur solo, volumétrie faible ; Workers séparés différés sans besoin avéré.
- **DT-012** — Hachage MDP **PBKDF2 via WebCrypto** : natif Workers (bcrypt natif
  ne tourne pas en edge), zéro dépendance. Paramètres (itérations/sel) à fixer par
  US001-BACK et à valider en gate.
- **DT-013** — **Structure du monorepo** (`apps/web`, `apps/api`, `libs/shared-
  contracts`, `infra/terraform`, `migrations/`) : frontières de modules, partage
  uniquement via `shared-contracts`.
- **DT-014** *(proposée, conditionnée au tirage d'US-003)* — **Stratégie de cache
  SW** : network-first sur l'API de contenu (préserve la publication instantanée
  DT-007), cache-first sur assets versionnés, invalidation du SW à chaque
  déploiement. **À confirmer / escalader (E1) avant de démarrer US-003.**

**Dette technique assumée ce sprint** : sécurité 100 % maison (DT-005, mitigée par
TDD + gates) ; SEO faible (DT-007) ; sandbox unique, prod différée (DT-008/PO-T3) ;
exercice des droits RGPD par **process manuel bureau** (DF-004), pas d'écran.

---

## 7. Points d'escalade (à remonter à l'humain avant/pendant le dispatch)

| # | Escalade | Nature | Moment |
|---|----------|--------|--------|
| **E1** | **Stratégie de cache SW vs contenu runtime** (PO-T4/DT-007/**DT-014**) — décision potentiellement **structurante**. | Décision structurante (R6/A5). Défaut proposé en DT-014 ; **à valider/escalader** seulement **si US-003 est tirée**. | Avant de démarrer US-003. |
| **E2** | **Dépassement du free tier Cloudflare** (D1/KV/R2/Worker/domaine custom) détecté au provisioning Terraform (T04). | **Règle dure DT-002** : tout dépassement **validé par le stakeholder AVANT** engagement. | Pendant T04, avant `apply`. |
| **E3** | **Choix « engager ou délester US-003 »** à mi-sprint selon la consommation réelle du socle (pas d'historique de vélocité — R8). | Arbitrage de périmètre (relève du PO/stakeholder, pas du TechLead). | Revue à mi-sprint. |
| **E4** | **Credentials & configuration d'exécution** : token API Cloudflare + account id (Terraform/wrangler), **repo GitHub + secrets Actions**, domaine cible. | Prérequis opérationnel fourni par l'humain — les developers livrent le code IaC/CI validé, mais **l'`apply`/déploiement réel** nécessite ces secrets. | Avant T05 (déploiement réel). |
| **E5** | **Production séparée** (PO-T3/DT-008) : confirmé **hors sprint** ; à rouvrir avant exploitation réelle. | Rappel, aucune action ce sprint. | — |

Tout choix **non couvert par une DT** et jugé structurant sera remonté plutôt que
tranché unilatéralement.

---

## 8. DoR technique & suivi

- **DoR TechLead remplie** pour LOT 0, US-001, US-002 (approche + tâches + reviewers
  ci-dessus) → passent en développement dès dispatch. US-003 : DoR complète **sous
  réserve de la levée d'E1** au tirage.
- **Fichiers d'avancement** (jetables, `docs/sprint/progress/`, git-ignorés) :
  `SOCLE-T01..T05`, `US001-BACK`, `US001-FRONT`, `US002-BACK`, `US002-FRONT`,
  `US003-BACK`, `US003-FRONT`. Reprise sur coupure obligatoire (relire avant de
  relancer un developer).
- **Clôture** : à chaque story terminée (gates verts + PO accepte), suppression des
  `progress/<story-id>-*` correspondants par le chef d'orchestre ; le TechLead
  **consolide** dans le journal DT les décisions techniques proposées par les
  developers dans leurs avancements.
