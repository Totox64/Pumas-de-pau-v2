# Décisions techniques — Pumas-de-pau-v2

Journal **durable et versionné** des décisions **techniques** : architecture,
choix de techno/pattern, compromis, dette technique assumée.

- **Écriture** : `tech-lead` (propriétaire) ; `orchestrateur` / `stakeholder`
  pour acter une escalade. Le TechLead **consolide** ici les décisions techniques
  proposées par les developers dans leurs fichiers d'avancement.
- **Lecture** : tous les agents.
- Matrice complète des droits : [`../team/process.md`](../team/process.md).
- Journal fonctionnel associé : [`decisions-fonctionnelles.md`](decisions-fonctionnelles.md).

## Format d'une entrée (ADR allégé)

```
### [DT-001] Titre court de la décision
- Date · Auteur (agent) · Statut : proposée / actée / remplacée par DT-0xx
- Contexte : le problème / la contrainte
- Décision : ce qui est acté
- Alternatives écartées : et pourquoi
- Conséquences : impacts, limites, dette assumée
```

Identifiants préfixés `DT-` (technique). Une entrée n'est jamais réécrite : on la
marque `remplacée par DT-0xx` et on en crée une nouvelle.

---

### [DT-001] Stack applicative & outillage du dépôt
- 2026-08-09 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : cadrage technique macro post-découverte (DF-001). Le stakeholder,
  seul technique du club, impose d'emblée la stack applicative afin de maîtriser
  ce qu'il devra maintenir seul dans la durée.
- **Décision** :
  - **Front** : **Angular** (dernière version stable).
  - **Back** : **Hono** (framework HTTP léger), exécuté dans un Cloudflare Worker
    (cf. DT-002).
  - **Monorepo** : **Nx**, gestionnaire de paquets **pnpm**.
  - **Code source** : hébergé sur **GitHub**.
  - **CI/CD** : **GitHub Actions** (build, tests, déploiement).
- **Alternatives écartées** : non instruites — contrainte dure posée par le
  stakeholder (impondérable), le TechLead construit le cadre autour.
- **Conséquences** : stack cohérente et moderne, tenable par un mainteneur solo.
  Le front et le back cohabitent dans un même monorepo Nx (partage de types /
  contrats d'API facilité). L'optimisation se fait pour la maintenabilité, pas
  pour l'état de l'art.

### [DT-002] Hébergement & infrastructure — cible free tier Cloudflare
- 2026-08-09 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : contrainte budget dure de DF-001 (« prix d'un domaine + free tier
  Cloudflare », zéro / quasi-zéro coût récurrent). Le stakeholder impose la cible
  Cloudflare et l'IaC.
- **Décision** :
  - **Cible d'hébergement** : **free tier Cloudflare**.
  - **Front** (SPA Angular buildée) : servi par **Cloudflare Pages** (free tier :
    bande passante et requêtes illimitées, 500 builds/mois, ~10 Go d'assets).
  - **Back** : **Hono dans un Cloudflare Worker**.
  - **Infrastructure as Code** : **Terraform** (provider Cloudflare). Le **DNS du
    domaine est déjà géré chez Cloudflare** → pas de migration DNS préalable.
  - **RÈGLE DURE** : si **aucune solution du free tier** ne couvre un besoin, tout
    dépassement du free tier **doit être escaladé et validé par le stakeholder
    AVANT** engagement. Aucun coût récurrent hors domaine sans validation explicite.
- **Alternatives écartées** : hébergement dynamique classique / BaaS externe —
  écartés par le cadre budget et par le choix tout-Cloudflare du stakeholder.
- **Conséquences** : architecture edge/serverless contrainte par les quotas du
  free tier. Volumétrie cible très faible (cf. DT-005) → aucun risque de quota
  attendu. La règle d'escalade avant dépassement est un garde-fou permanent pour
  toutes les stories.

### [DT-003] Frontière Terraform ↔ wrangler / CI
- 2026-08-09 · `tech-lead` · Statut : actée · _**Assouplie de façon délimitée le
  2026-08-26** (arbitrage humain US-019) — voir Amendement en fin d'entrée & DT-025._
- **Contexte** : Terraform et l'outillage Cloudflare (wrangler) peuvent se
  chevaucher (déploiement, migrations). Sans ligne de partage explicite, l'IaC
  et la CI risquent de se marcher dessus.
- **Décision** :
  - **Terraform** (provider Cloudflare) = **ressources d'infra déclaratives** :
    DNS, projet Pages, Worker, base **D1**, namespaces **KV**, bucket **R2**,
    domaines custom.
  - **wrangler + GitHub Actions** = **déploiement du code du Worker** et
    **migrations de schéma D1**. Ce n'est **pas** le rôle de Terraform.
- **Alternatives écartées** : tout piloter par Terraform (y compris déploiement
  code et migrations) — écarté : Terraform gère mal le cycle de vie applicatif et
  les migrations de schéma.
- **Conséquences** : responsabilités claires (infra vs applicatif). À respecter dès
  la mise en place du dépôt et des workflows. **Précisé par DT-017** (double chaîne
  de build) et **DT-018** (empreinte Terraform du Worker limitée à son domaine).
- **Amendement 2026-08-26 (`tech-lead` — arbitrage humain US-019, assouplissement délimité)** :
  l'intention initiale reste la **règle par défaut** (la CI/CD applicative ne touche
  jamais à l'infra ; `ci.yml`/`cd.yml` restent cantonnés à build/test et au code +
  migrations wrangler). Le stakeholder a **explicitement tranché** (backlog US-019)
  d'ouvrir une **exception unique et cadrée** : un **seul** workflow GitHub Actions,
  à **déclenchement manuel strict (`workflow_dispatch` uniquement)**, est désormais
  **autorisé à exécuter `terraform plan` ET `terraform apply`**. La conception du
  workflow est gravée en **DT-025** ; les **garde-fous durs** sont :
  - **Aucun trigger automatique** — pas de `push`/`pull_request`/`schedule`/merge ;
    `workflow_dispatch` seul (garde-fou voulu).
  - **`plan` avant `apply`** — le plan est produit, **archivé** et **lisible**
    (logs/summary + artefact) avant toute application ; l'`apply` **rejoue le plan
    archivé** (pas de re-plan implicite non revu).
  - **Confirmation humaine explicite** entre plan et apply — matérialisée par un
    **GitHub Environment protégé** (required reviewers), pas d'enchaînement silencieux.
    _(Matériel du gate amendé le 2026-08-28 — cf. DT-025 Amendement : sur dépôt privé
    Free, la confirmation passe d'un Environment protégé à un checkpoint au niveau du
    workflow ; l'exigence « confirmation humaine explicite entre plan et apply »
    demeure.)_
  - **Traçabilité** — auteur du dispatch + sorties plan/apply archivées (critère US-019).
  - **Pas de `terraform destroy`** exposé (hors périmètre, risque élevé).
  - **Prérequis dur** — **backend d'état distant R2 acté (DT-019)** ; sans lui, un
    `apply` en CI repartirait d'un **state vide** et recréerait tout → **interdit**.
  Frontière **inchangée pour tout le reste** : ce workflow gère **l'infra Terraform**,
  **distinct** de la CD applicative wrangler (`cd.yml`) ; DT-017/DT-018/DT-024 restent
  intactes.

### [DT-004] Persistance des données — tout Cloudflare
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : la composante B (gestion d'équipe) impose une vraie persistance
  relationnelle multi-utilisateurs ; la vitrine impose un stockage de contenu et
  de médias. Le tout doit tenir sur le free tier Cloudflare et rester en UE (DT-006).
- **Décision** :
  - **D1** (SQLite serverless, relationnel) : comptes & rôles, référentiel
    (catégories / équipes / joueurs), convocations, présence, sélection, **et le
    contenu éditable de la vitrine**. **Location hint = Europe** (UE).
  - **KV** : sessions / jetons d'auth, cache, configuration.
  - **R2** : médias et assets lourds (images vitrine, etc.).
- **Alternatives écartées** : BaaS externe (Supabase / Firebase) — écarté par le
  choix tout-Cloudflare et la contrainte UE (DT-006) ; KV comme store principal —
  écarté car non relationnel / cohérence éventuelle, inadapté aux données d'équipe.
- **Conséquences** : modèle relationnel centralisé dans D1 (évite les silos que
  DF-001 veut supprimer). Free tier très confortable vu la volumétrie (DT-005).

### [DT-005] Authentification maison sur Hono/D1
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : le free tier Cloudflare n'offre pas d'auth clé-en-main adaptée à
  des comptes membres grand public (Cloudflare Access est plafonné à ~50
  utilisateurs et pensé pour du gating interne). Les 4 cercles de droits de DF-001
  doivent être portés par l'application.
- **Décision** :
  - **Auth maison** implémentée dans le back **Hono/D1**.
  - **Parcours de comptes** : **auto-inscription** du membre, puis **attribution du
    rôle par le bureau-admin** parmi les 4 cercles : `public` / `membre-joueur` /
    `coach-staff` / `bureau-admin`.
  - **Sessions** : cookie signé + stockage en **KV**.
  - **Volumétrie cible** : ~**10 connexions/jour** (dizaines d'utilisateurs) →
    D1/KV très largement sur-dimensionnés, aucun risque de quota.
- **Alternatives écartées** : Cloudflare Access (plafond ~50 users, mauvais fit
  self-service) ; provider d'auth externe free tier (dépendance externe + risque
  de résidence hors-UE, cf. DT-006).
- **Conséquences** : contrôle total du parcours et des données d'identité, en UE.
  **Dette / risque assumé** : la **sécurité de l'auth repose entièrement sur
  l'implémentation maison** (hachage des mots de passe, gestion des sessions,
  protection des routes) — à traiter avec soin et à couvrir par les gates de revue.

### [DT-006] RGPD & localisation des données — tout en UE
- 2026-08-09 · `tech-lead` · Statut : actée (contrainte dure DF-001)
- **Contexte** : DF-001 impose la conformité RGPD dès le MVP et la protection des
  données de mineurs. Le stakeholder tranche : **tout le stockage en UE**.
- **Décision** :
  - **Toute donnée persistée l'est en UE** : location hint **D1 = Europe** ;
    **aucun service / stockage hors-UE** admis (écarte de fait tout provider
    n'offrant pas de résidence UE).
  - **Cloisonnement des 4 cercles appliqué côté API Worker** — jamais uniquement
    côté front. Le front ne fait pas foi pour l'autorisation.
  - **Données personnelles de mineurs jamais servies au cercle `public`.**
- **Alternatives écartées** : tolérance d'un stockage hors-UE (ex. free tier US) —
  écartée par le stakeholder ; contrôle d'accès uniquement côté front — écarté
  (contournable, non conforme).
- **Conséquences** : contrainte structurante sur tout choix de service futur
  (filtre UE obligatoire). L'autorisation devient une responsabilité serveur
  transverse à toutes les stories de la composante B et au référentiel.

### [DT-007] Rendu de la vitrine — SPA pure, contenu au runtime
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : la vitrine (composante A, DF-001) est un canal d'acquisition, donc
  le SEO compte. Angular est nativement une SPA (rendu client, SEO brut plus
  faible). Le TechLead avait recommandé un **prerender/SSG au build** (HTML généré
  en CI, 0 €, sans SSR) pour préserver le SEO. Le stakeholder tranche autrement.
- **Décision** :
  - **SPA Angular pure** : **ni SSR, ni prerender/SSG**.
  - Le **contenu de la vitrine est servi au runtime** via l'**API Worker (Hono)**
    depuis **D1** → **publication instantanée** à l'édition, **aucun rebuild**
    déclenché par une modification de contenu.
  - **SEO plus faible assumé** explicitement par le stakeholder.
- **Alternatives écartées** : **prerender/SSG au build** (reco initiale du TechLead)
  — meilleur SEO, toujours 0 €, sans SSR ; écartée par le stakeholder au profit de
  la simplicité (pas de chaîne de rebuild sur édition) et de la publication
  instantanée. SSR — écarté par le stakeholder (« aucun SSR »).
- **Conséquences** : chaîne de contenu simplifiée (édition → D1 → lecture runtime,
  pas de rebuild). **Dette / limite assumée** : indexation moteur plus faible sur
  le canal d'acquisition ; réévaluable ultérieurement (le prerender reste
  réactivable sans changer le reste de l'archi si le besoin SEO se fait sentir).

### [DT-008] Environnements — sandbox unique pour l'instant
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : phase de test/adoption par les bénévoles (DF-001), sur un domaine
  déjà possédé. Pas d'exploitation en production formelle à ce stade.
- **Décision** : **un seul environnement (sandbox)** de test pour l'instant. **Une
  production séparée est une décision différée** (non gravée à ce stade).
- **Alternatives écartées** : deux environnements (sandbox + prod) dès le départ —
  différé : surcoût de mise en place injustifié en phase de test.
- **Conséquences** : IaC et CI ciblent un seul environnement au démarrage. La
  séparation prod/sandbox devra être instruite avant une bascule en exploitation
  réelle (point à rouvrir).

### [DT-009] PWA & support mobile obligatoire
- 2026-08-10 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : le stakeholder érige l'usage **mobile** et le format **PWA**
  (Progressive Web App) en **condition obligatoire** du produit, plus un
  nice-to-have. Le public cible (parents, licenciés, staff au bord du terrain) est
  majoritairement sur mobile. US-003 exigeait déjà une vitrine « responsive et
  lisible sans zoom » ; la contrainte **généralise** cette exigence à **toute
  l'application** (vitrine composante A + espace de gestion composante B).
- **Décision** :
  - L'application est une **PWA installable** : **manifest web** + **service
    worker** + icônes / écran d'accueil, le tout servi en statique par
    **Cloudflare Pages** (DT-002).
  - **Mobile-first / responsive obligatoire** : toute story livrant de l'UI doit
    être pleinement utilisable sur mobile. C'est une **exigence transverse de la
    Definition of Done** (partie technique), pas une story isolée.
  - **Périmètre initial du service worker = app shell + cache des assets statiques
    buildés** (JS/CSS/fonts/icônes). Objectif : **fiabiliser le chargement et
    l'installabilité**, sans promettre d'usage hors-ligne des données.
  - **Compatibilité DT-007 (SPA pure) — confirmée, sans tension** : une SPA
    client-rendu est le terrain **naturel** d'une PWA (l'app shell **est** le bundle
    SPA). Une PWA **n'implique ni SSR ni prerender** → **aucune contradiction avec
    DT-007**. Le **contenu de la vitrine reste servi au runtime via l'API
    Worker/D1** (DT-007) et **n'est pas** figé dans le cache du service worker par
    défaut → la **publication instantanée** de DT-007 est préservée. La stratégie de
    fraîcheur du contenu runtime face au cache reste à cadrer (**PO-T4**).
  - **Compatibilité DT-002 (free tier) — confirmée** : manifest, service worker et
    icônes sont de **simples assets statiques** servis par Cloudflare Pages (bande
    passante illimitée en free tier) → **coût nul, aucun dépassement de quota**,
    aucun service payant requis.
- **Alternatives écartées** : non instruites — contrainte dure posée par le
  stakeholder (impondérable), le TechLead construit le cadre autour.
- **Conséquences** : le responsive/mobile devient une **exigence transverse de DoD**
  (renforce et généralise US-003, s'applique à toute UI future, y compris les écrans
  de gestion de la composante B). Introduit un **cycle de vie de cache** à gouverner
  (invalidation du service worker à chaque déploiement) pour éviter de servir un app
  shell périmé — à cadrer techniquement et à couvrir en revue. **Points non tranchés
  renvoyés en ouvert** : périmètre offline réel et stratégie de fraîcheur du contenu
  runtime (**PO-T4**).

### [DT-010] Material comme bibliothèque visuelle par défaut
- 2026-08-10 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : le stakeholder impose **Material** comme **bibliothèque visuelle
  par défaut**. La stack front étant **Angular** (DT-001), cela pointe naturellement
  vers l'implémentation officielle **Angular Material**.
- **Décision** :
  - **Angular Material** (Material Design pour Angular, du même éditeur que le
    framework) est la **librairie de composants UI par défaut** du front.
  - **Cohérent avec DT-009** : Angular Material fournit des composants **responsive**
    et un socle d'**accessibilité** (a11y + Angular CDK) qui servent directement
    l'exigence mobile-first / PWA.
  - **Compatibilité DT-001 / DT-002 — confirmée** : Angular Material s'ajoute via le
    schematic officiel `ng add`, s'intègre au monorepo **Nx** (DT-001) et est servi
    en statique par **Cloudflare Pages** (DT-002) → **coût nul**.
  - **Défaut, pas exclusivité** : Material est le choix **par défaut** ; un écart
    ponctuel (composant sur-mesure là où Material ne couvre pas le besoin) reste
    possible mais doit être **justifié en revue**.
- **Alternatives écartées** : non instruites — contrainte dure posée par le
  stakeholder (impondérable), le TechLead construit le cadre autour.
- **Conséquences** : uniformise l'UI et réduit la charge de design pour un
  mainteneur solo (composants prêts, accessibles, thématisables). Ajoute une
  dépendance front à maintenir alignée avec la version d'Angular (DT-001). **Point
  non tranché renvoyé en ouvert** : **thématisation** (palette/branding aux couleurs
  du club, densité, dark mode éventuel) — **PO-T5**.

### [DT-011] Worker Hono unique (résout PO-T1)
- 2026-08-16 · `tech-lead` · Statut : actée · _Tranche PO-T1 au découpage du Sprint 1
  ([`exec-plan.md`](../sprint/exec-plan.md))._
- **Contexte** : au découpage de l'`exec-plan.md`, il faut fixer la structuration du
  back : un Worker unique ou plusieurs Workers séparés (ex. auth vs métier).
- **Décision** : **un seul Worker Hono** (`apps/api`) porte auth, référentiel et
  contenu vitrine. Organisation interne en `routes/` + `middleware/`.
- **Alternatives écartées** : Workers séparés (auth / métier) — écartés : surcoût de
  déploiement et de coordination injustifié pour un mainteneur solo à volumétrie
  faible (~10 conn./jour, DT-005). Réversible si un besoin précis apparaît.
- **Conséquences** : un seul artefact déployé et une seule frontière de sécurité à
  gouverner. Le middleware d'autorisation (DT-006) y est appliqué de façon centrale.

### [DT-012] Hachage des mots de passe — PBKDF2 via WebCrypto
- 2026-08-16 · `tech-lead` · Statut : actée
- **Contexte** : l'auth maison (DT-005) s'exécute dans un **Cloudflare Worker** (edge).
  Les libs Node natives de hachage (bcrypt natif) n'y sont pas disponibles ; il faut
  un mécanisme compatible runtime edge.
- **Décision** : **PBKDF2 via l'API WebCrypto** (native aux Workers, zéro dépendance),
  avec sel par utilisateur et nombre d'itérations élevé. Les paramètres précis
  (itérations, longueur de sel/dérivée) sont fixés par la tâche `US001-BACK` et
  **validés en gate** (code-quality + architecture, R3).
- **Alternatives écartées** : bcrypt natif (indisponible en edge) ; bcrypt/argon2 en
  WASM (dépendance et poids de bundle non justifiés vu la volumétrie et la robustesse
  suffisante de PBKDF2 correctement paramétré).
- **Conséquences** : hachage sans dépendance externe, aligné sur le runtime.
  **Dette assumée** : PBKDF2 est moins résistant que argon2 au matériel dédié — jugé
  acceptable au vu du volume et du modèle de menace ; réévaluable (migration de
  schéma de hachage possible ultérieurement).

### [DT-013] Structure du monorepo Nx & frontières de modules
- 2026-08-16 · `tech-lead` · Statut : actée
- **Contexte** : le socle greenfield doit poser des frontières claires entre front,
  back, contrats partagés et IaC pour éviter les couplages et les silos (DF-001).
- **Décision** : arborescence `apps/web` (SPA Angular+Material+PWA), `apps/api`
  (Worker Hono unique), `libs/shared-contracts` (types/DTO, énum des 4 cercles, codes
  d'erreur), `infra/terraform` (IaC Cloudflare), `migrations/` (schéma D1),
  `.github/workflows/` (CI/CD). **Règle** : `web` et `api` ne partagent **que** via
  `shared-contracts` ; aucun import croisé app↔app.
- **Alternatives écartées** : dépôts séparés (perte du partage de types, DT-001) ;
  contrats dupliqués de part et d'autre (dérive front/back).
- **Conséquences** : contrat d'API typé et partagé, frontières nettes, une
  responsabilité par unité. À respecter dès la tâche de bootstrap `SOCLE-T01`.
  **Précisé par DT-015** : les frontières sont **techniquement** portées par les
  tags Nx (`enforce-module-boundaries`), le layout étant « integrated classique ».

### [DT-014] Stratégie de cache du service worker (proposée, conditionnée à US-003)
- 2026-08-16 · `tech-lead` · Statut : **proposée** (conditionnée au tirage d'US-003 ;
  à confirmer/escalader avant démarrage — cf. A5/R6 du sprint-plan) · _Instruit PO-T4._
- **Contexte** : si la vitrine US-003 est tirée, il faut concilier la **publication
  instantanée** du contenu runtime (DT-007) avec le cache du service worker (DT-009).
- **Décision proposée** : **network-first** sur les appels API de contenu (fraîcheur
  garantie, publication instantanée préservée) ; **cache-first sur les assets
  versionnés** (JS/CSS/fonts/icônes) ; **invalidation du service worker à chaque
  déploiement**. Pas d'usage hors-ligne des données au-delà de l'app shell.
- **Alternatives écartées** : cache-first sur le contenu (casserait la publication
  instantanée DT-007) ; offline complet des données (hors périmètre DT-009).
- **Conséquences** : app shell fiable et installable sans figer le contenu éditable.
  **Statut non définitif** : décision potentiellement structurante — à **acter ou
  escalader à l'humain** (E1 de l'`exec-plan.md`) uniquement si US-003 entre
  effectivement en dev. **Précision T02** : l'invalidation à chaque déploiement est
  assurée par le **mécanisme standard `@angular/service-worker`** (regénération de
  `ngsw.json` avec hashes de contenu à chaque build de prod), sans dispositif ad hoc
  — sous réserve que Cloudflare Pages ne cache pas agressivement `index.html`/
  `ngsw.json` (à vérifier en config réelle, cf. DT-020 / T05).

### [DT-015] Layout Nx « integrated classique » & approbation des build scripts pnpm
- 2026-08-16 · `tech-lead` · Statut : actée (consolidation SOCLE-T01)
- **Contexte** : Nx 23 propose par défaut le setup « TS solution » (project
  references), mais **@nx/angular ne le supporte pas** (« The Angular framework
  doesn't support a TypeScript setup with project references »). Par ailleurs, pnpm
  v11 **bloque par défaut** l'exécution des build scripts des dépendances.
- **Décision** :
  - Monorepo en **layout Nx « integrated classique »** : un `package.json` racine,
    projets décrits par `project.json`, partage via chemins `tsconfig.base.json`
    + **tags Nx** (les projets ne sont **pas** des packages pnpm indépendants).
  - **Approbation explicite** des build scripts via `pnpm-workspace.yaml →
    allowBuilds: { <pkg>: true }`. Le champ `onlyBuiltDependencies` **n'est pas
    honoré** dans ce contexte. Toute nouvelle dépendance à build script (ex.
    `esbuild`, `@swc/core`, `unrs-resolver`, `workerd`, …) **doit** y être ajoutée.
- **Alternatives écartées** : layout « TS solution » (incompatible @nx/angular) ;
  dépôts/packages pnpm séparés (perte du partage de types, contraire à DT-001/DT-013).
- **Conséquences** : les frontières de modules sont portées par les **tags Nx +
  `enforce-module-boundaries`** (DT-013), pas par des packages pnpm. Vigilance
  transverse : toute tâche ajoutant une dépendance à post-install doit penser à
  `allowBuilds`, sinon l'install passe en silence mais casse à l'exécution.

### [DT-016] Stratégie de test du monorepo — Vitest partout, Worker via `app.request()`
- 2026-08-16 · `tech-lead` · Statut : actée (consolidation SOCLE-T01/T03)
- **Contexte** : besoin d'une histoire de test **cohérente** sur front (Angular),
  back (Worker Hono) et libs. `@nx/node` ne câble pas Vitest nativement.
- **Décision** :
  - **Vitest** = unique runner de test du monorepo. Front via
    `@analogjs/vitest-angular` ; `apps/api` en `@nx/node` avec **Vitest câblé
    manuellement** (`vitest.config.mts` + `tsconfig.spec.json`).
  - Tests du Worker via **`app.request()` de Hono** en environnement Vitest
    **`node`** (Hono est runtime-agnostique ; les bindings sont **mockés** et passés
    en 3ᵉ argument `app.request(path, init, env)`).
- **Alternatives écartées** : **`@cloudflare/vitest-pool-workers`** (workerd réel +
  vrais bindings D1/KV) — plus fidèle mais lourd, **écarté au socle** ; **à
  réévaluer par US001-BACK** si l'auth exige des tests d'intégration D1/KV réels.
  Jest (hétérogénéité inutile avec le front Vitest).
- **Conséquences** : une seule chaîne de test, feedback rapide, zéro infra de test
  spécifique. **Dette assumée** : les tests unitaires n'exercent pas le runtime
  workerd réel ; la fidélité d'intégration D1/KV est déléguée aux tests locaux
  `wrangler` et, si besoin, à un pool-workers ciblé introduit ultérieurement.

### [DT-017] Double chaîne de build du Worker — précision de DT-003
- 2026-08-16 · `tech-lead` · Statut : actée (précise DT-003)
- **Contexte** : `nx build api` (esbuild) et le bundling `wrangler` produisent deux
  artefacts distincts ; sans règle claire, risque de confondre « lequel est déployé ».
- **Décision** : `nx build api` (esbuild) ne sert qu'au **typecheck / gate CI** ;
  l'artefact Worker **réellement déployé est bundlé par `wrangler`** (`dev`/`deploy`).
  `main.ts` exporte `default` (format module Worker) consommé par wrangler. Conforme
  à la frontière **DT-003** (wrangler = cycle de vie applicatif).
- **Alternatives écartées** : n'avoir que le build wrangler (perte du gate typecheck
  rapide en CI) ; déployer l'artefact esbuild Nx (non conçu pour le runtime Worker).
- **Conséquences** : gate CI de typecheck découplé du bundling de prod. Vigilance :
  la sortie `dist` Nx de `api` **n'est pas** l'artefact déployable.

### [DT-018] Empreinte Terraform du Worker limitée à son domaine custom — précision de DT-003
- 2026-08-16 · `tech-lead` · Statut : actée (précise DT-003)
- **Contexte** : le provider `cloudflare` v5 **exige le code du script** pour
  déclarer un `cloudflare_workers_script` — ce qui ferait piloter le déploiement de
  code par Terraform, **contraire à DT-003**.
- **Décision** : Terraform ne déclare du Worker **que son domaine custom**
  (`cloudflare_workers_custom_domain`, référençant le service `pumas-api-sandbox` via
  l'attribut `service`), **pas** le `workers_script`. La création du service et le
  code restent gérés par **wrangler/CI** (le premier `wrangler deploy` crée le service).
- **Alternatives écartées** : `cloudflare_workers_script` en Terraform (violerait
  DT-003 en couplant IaC et cycle de vie du code applicatif).
- **Conséquences** : séquence d'`apply` : socle (domaines off) → **premier `wrangler
  deploy`** (crée le service) → activation du domaine custom (`apply` avec
  `enable_custom_domains`). Pages de même en **direct-upload** (pas de `source`
  Terraform). Documenté dans `infra/terraform/README.md`. **Réaligné par DT-024**
  (route de chemin same-origin au lieu d'un domaine custom séparé).

### [DT-019] Backend d'état Terraform — R2 distant verrouillé
- 2026-08-16 · `tech-lead` · Statut : **proposée** — décision structurante escaladée à
  l'humain (go + bootstrap) · **ACTÉE le 2026-08-26** (arbitrage humain US-019 — voir
  Amendement en fin d'entrée) · _Instruit le point ouvert PO-T6._
- **Contexte** : le socle T04 tourne en backend d'état **local** (dry-run). Un état
  local ne permet ni collaboration ni `apply` en CI sans risque de corruption /
  divergence. Il faut un **backend distant verrouillé** avant tout `apply` partagé.
- **Décision (recommandation du TechLead)** : backend **R2** (S3-compatible) —
  cohérent **tout-Cloudflare** (DT-002/DT-004), zéro service tiers, résidence **UE**
  (DT-006). Verrouillage d'état via le **lockfile natif du backend S3** (`use_lockfile`,
  Terraform ≥ 1.10 — la version outillée T04 est **1.10.5**), **sans DynamoDB**.
- **Alternatives écartées** : rester en état local (pas de collaboration/CI sûre) ;
  Terraform Cloud / backend hors-UE (contraire au tout-Cloudflare et à DT-006) ;
  backend S3 AWS (introduit un fournisseur hors périmètre).
- **Conséquences / escalade** : **bootstrap chicken-and-egg** — le bucket d'état R2
  doit **préexister** (créé hors du state qu'il héberge) et requiert des credentials
  Cloudflare (E4). En tant que décision **structurante**, elle est **remontée à
  l'humain** : à confirmer, et à **acter (bascule local → R2) AVANT le premier `apply`
  partagé/CI**. Tant que non tranché : `apply` **uniquement en local par l'humain**,
  **jamais en CI**. La compatibilité exacte R2 ↔ verrouillage natif S3 est à valider
  au moment de la bascule.
- **Amendement 2026-08-26 (`tech-lead` — arbitrage humain US-019) — Statut : ACTÉE** :
  le stakeholder tranche la **version complète avec `apply` en CI** (US-019), ce qui
  **acte le backend d'état R2 distant**. La recommandation ci-dessus passe de
  « proposée / à confirmer » à **actée**. **Backend concret** — `backend "s3"`
  compatible R2 (le bloc est **statique**, valeurs sensibles fournies hors dépôt) :
  ```hcl
  # infra/terraform/versions.tf  (remplace backend "local" {})
  # Bloc STATIQUE : Terraform n'interpole PAS de variable dans un `backend`.
  # Les valeurs ci-dessous sont non sensibles et committées ; l'ENDPOINT (qui
  # contient l'ACCOUNT_ID) est fourni HORS BLOC — voir la rectification ci-dessous.
  backend "s3" {
    bucket = "pumas-tfstate-sandbox"          # bucket R2 DÉDIÉ à l'état (≠ pumas-media-sandbox)
    key    = "sandbox/terraform.tfstate"      # clé/chemin de l'objet d'état
    region = "auto"                            # R2 n'a pas de région AWS → "auto"
    # endpoints.s3 : VOLONTAIREMENT ABSENT du bloc — fourni hors dépôt via
    #   AWS_ENDPOINT_URL_S3 (contient l'ACCOUNT_ID, jamais committé). Cf. infra.
    use_lockfile                = true         # verrouillage d'état NATIF S3 (Terraform >= 1.10), SANS DynamoDB
    skip_credentials_validation = true         # R2 ≠ AWS STS
    skip_metadata_api_check     = true         # pas d'IMDS EC2
    skip_region_validation      = true         # "auto" n'est pas une région AWS connue
    skip_requesting_account_id  = true         # pas d'appel STS GetCallerIdentity
    skip_s3_checksum            = true         # R2 rejette les checksums AWS additionnels
    # use_path_style = true                    # à activer si l'endpoint R2 l'exige (à valider à la bascule)
  }
  ```
  - **Rectification 2026-08-26 (réconcilie F-US019-1 / gate architecture & documentation
    avec le HCL livré US019-T01)** : l'exemple initial ci-dessus plaçait `endpoints`
    **dans** le bloc `backend "s3"`. Le HCL **réellement livré** l'en **omet
    volontairement** — un bloc `backend` est **statique/non interpolable** et
    l'`endpoints.s3` contient l'**ACCOUNT_ID**, qui **ne doit pas être committé**.
    L'endpoint est donc fourni **hors bloc**, via la variable d'environnement standard
    du SDK AWS **`AWS_ENDPOINT_URL_S3`** :
    - **En local** : `export AWS_ENDPOINT_URL_S3="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"`
      avant `terraform init` (documenté au README §Backend d'état). Alternative
      équivalente : `terraform init -backend-config=backend.hcl` (fichier **git-ignoré**
      portant `endpoints = { s3 = "https://<ACCOUNT_ID>...." }`).
    - **En CI** (`deploy-infra.yml`, DT-025) : l'endpoint est **dérivé du secret
      `CLOUDFLARE_ACCOUNT_ID`** (`AWS_ENDPOINT_URL_S3=https://$CLOUDFLARE_ACCOUNT_ID.r2.cloudflarestorage.com`),
      jamais loggé. Le gate architecture a jugé cette approche **plus saine** que le
      texte gravé initialement — l'intention (backend R2 acté) est inchangée, seule la
      **matérialisation de l'endpoint** est rectifiée (hors bloc, jamais committée).
  - **Credentials du backend ≠ token provider** : le backend S3 s'authentifie avec
    des **R2 Access Keys** (Access Key ID + Secret Access Key R2), passées par les
    variables d'environnement **`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`**
    (secrets de dépôt, **jamais loggés**). Le provider Cloudflare, lui, garde son
    `cloudflare_api_token`. Deux jeux de secrets distincts.
  - **Bucket d'état dédié** `pumas-tfstate-sandbox`, **séparé** du bucket média
    `pumas-media-sandbox` (DT-004), et **hors du state qu'il héberge** (bootstrap E-B).
    Résidence **UE** (`weur`/`eeur`, DT-006).
  - **Réserve sur le verrouillage (lock natif S3 ↔ R2)** : `use_lockfile` repose sur
    les **écritures conditionnelles S3** (If-None-Match) pour poser un objet
    `<key>.tflock`. R2 supporte les écritures conditionnelles, **mais** son API S3
    n'est pas 100 % identique à AWS (d'où les `skip_*`). **Gestion du risque** :
    (a) on **active `use_lockfile`** et on **valide le lock réel** au moment de la
    bascule (test d'un second `apply` concurrent) ; (b) **contexte solo** — un seul
    opérateur, `workflow_dispatch` strict + **`concurrency` GitHub** (un seul run
    infra à la fois, cf. DT-025) rendent le risque d'`apply` concurrent **résiduel** ;
    si `use_lockfile` s'avérait non fiable sur R2, on **accepte temporairement le
    risque** en s'appuyant sur ces garde-fous (dette assumée, réévaluable).
  - **Bootstrap (E-B, chicken-and-egg)** : le bucket d'état **préexiste** — créé à la
    main (dashboard/`wrangler r2 bucket create`) **hors** de ce state — **avant** la
    bascule `backend "local"` → `backend "s3"` via `terraform init -migrate-state`.
  - **PO-T6 clos** ; prérequis dur de **DT-003 (amendé)** et **DT-025** satisfait.

### [DT-020] Conventions CI/CD GitHub Actions
- 2026-08-16 · `tech-lead` · Statut : actée (consolidation SOCLE-T05)
- **Contexte** : convergence du socle en **CI** (`nx affected`) + **CD** (Pages,
  `wrangler deploy`, migrations D1) alors que les secrets Cloudflare ne sont pas
  encore fournis (E4). _(MàJ factuelle US-018/US018-T01, 2026-08-24 : la branche
  par défaut du repo a été **renommée `master` → `main`** par l'humain ; les
  workflows et l'IaC ont été alignés en conséquence — voir Décision ci-dessous.)_
- **Décision** :
  - **SHAs `affected`** dérivés par `nrwl/nx-set-shas@v4` avec
    **`main-branch-name: main`** (évite de modifier `nx.json`, fichier partagé).
    _(Initialement `master` ; ajusté à `main` après le renommage humain de la
    branche par défaut, cf. MàJ factuelle US-018.)_
  - **Dégradation propre du CD sans secrets** : jobs de déploiement gardés par
    `if: secrets.CLOUDFLARE_API_TOKEN != '' && secrets.CLOUDFLARE_ACCOUNT_ID != ''`
    → **`skipped`** (jamais rouge) tant que E4 non fourni.
  - **Ordre de déploiement** : migrations D1 (`--remote`) **avant** `wrangler deploy`
    du Worker (schéma à jour avant le nouveau code) ; front (`pages deploy`)
    **indépendant/parallèle**. Réutilise les targets Nx `api:deploy` /
    `api:d1-migrate-remote` de T03 (pas de duplication). Conforme **DT-003**.
  - **Pas de GitHub Environments** : un seul env `sandbox` (DT-008) → secrets de repo
    simples. Secrets attendus (noms standard wrangler) : `CLOUDFLARE_API_TOKEN`,
    `CLOUDFLARE_ACCOUNT_ID`. **Node 24** en CI (engines `@angular/cli`).
- **Alternatives écartées** : modifier `nx.json` `defaultBase` (fichier partagé, hors
  périmètre) ; GitHub Environments (sur-ingénierie pour un env unique) ; confier
  migrations/déploiement à Terraform (violerait DT-003).
- **Conséquences** : CI **100 % fonctionnelle sans secret** ; CD prêt, activé par la
  seule création des 2 secrets (après `apply` Terraform + report des ids réels D1/KV
  dans `wrangler.toml`). Réévaluable si `prod` est instruit (DT-008 différé).
  _**Nuance introduite par DT-025 (2026-08-26)** : le « Pas de GitHub Environments »
  ci-dessus concerne la **CD applicative** (`cd.yml`) ; le **workflow d'infra**
  `deploy-infra.yml` (US-019), lui, **utilise un GitHub Environment protégé** comme
  point de confirmation humaine du `plan`→`apply` — ce n'est pas de la
  multi-environnement mais un **gate d'approbation**._

### [DT-021] Topologie de déploiement front↔back — same-origin (actée)
- 2026-08-17 · `tech-lead` (proposée) → **arbitrée par l'humain** (chef d'orchestre actant l'escalade) · Statut : **actée — cible same-origin confirmée** · _Consolide F1 du gate architecture US-001 ; reliée à E4 et à DT-018._
- **Arbitrage humain (2026-08-17)** : le stakeholder a tranché **same-origin** (recommandation du TechLead retenue). Cible confirmée : **une seule origine publique** — `example.com/*` → Pages (front), `example.com/api/*` → Worker (back) via route Cloudflare. `API_BASE_URL` reste **relatif** (`''`) et le cookie reste **`SameSite=Lax`** ; **pas de CORS**. **DT-018 est à réaligner** sur cette cible avant la première CD réelle (le domaine custom du Worker doit être monté en route sous l'origine du front, pas en sous-domaine séparé). PO-T8 clos ; aucune bascule cross-domaine ne sera instruite.
- **Contexte** : deux hypothèses **same-origin** ont été posées, cohérentes mais implicites, par US-001. Côté front, `apps/web/src/app/core/auth/api-base-url.ts` fixe `API_BASE_URL` par défaut à `''` → requêtes **relatives same-origin**. Côté back, le cookie de session est `SameSite=Lax`. Les deux tiennent tant que le front (Pages) et l'API (Worker) sont servis sur la **même origine**, et **basculent ensemble** si les domaines sont séparés (ex. Pages `example.com` vs Worker `api.example.com`) : il faudrait alors surcharger `API_BASE_URL`, activer **CORS `credentials`** et passer le cookie en **`SameSite=None; Secure`**. **Tension latente** : DT-018 provisionne déjà un **domaine custom** pour le Worker, ce qui pointerait vers une topologie cross-origin — en contradiction avec l'hypothèse same-origin du front.
- **Décision (recommandation, non tranchée seule)** : **cible recommandée = same-origin** — servir l'API et le front sous la **même origine publique** (ex. `example.com/*` → Pages, `example.com/api/*` → Worker via une route Cloudflare), ce qui conserve `API_BASE_URL` relatif et `SameSite=Lax` et **évite CORS**. Le choix effectif de la topologie d'URL publique **engage le stakeholder** (structure d'adressage du produit) et interagit avec DT-018 → **à confirmer / escalader à l'humain AVANT le premier déploiement réel** (E4). Tant que non tranché : hypothèses same-origin conservées par défaut ; **toute bascule cross-domaine doit être instruite d'un bloc** (`API_BASE_URL` + CORS `credentials` + `SameSite=None; Secure`), jamais à moitié.
- **Alternatives écartées / à instruire** : **cross-origin** (Pages + Worker sur sous-domaines distincts) — plus proche de DT-018 en l'état, mais impose CORS `credentials` + `SameSite=None; Secure` + surcharge d'`API_BASE_URL` ; à ne retenir que si le stakeholder privilégie des domaines séparés. **Mélange des deux hypothèses** (domaine séparé en gardant `SameSite=Lax` + requêtes relatives) — écarté : cookies non émis et requêtes mal routées.
- **Conséquences** : aucune action code aujourd'hui (le défaut same-origin est déjà la cible actée). **Action de suivi** : réaligner **DT-018** (Worker monté en route sous l'origine du front) et l'IaC Terraform/CI en conséquence, dans la même passe que PO-T7 et E4 (première CD réelle). PO-T8 clos.

### [DT-022] Budget de bundle front — `maximumWarning` porté à 510 kB + règle anti-dérive
- 2026-08-17 · `tech-lead` · Statut : **actée** (note de gouvernance) · _Consolide F2 du gate US-001 (décision 6 de US001-FRONT)._
- **Contexte** : l'ajout des écrans login/inscription (Reactive Forms + Angular Material, tous deux lazy) a porté le bundle **initial** de `apps/web` à **502,07 kB**, au-delà de l'ancien `maximumWarning` de 500 kB. Root cause investiguée (`--stats-json` esbuild) : un **couplage interne** entre Angular Material et Angular Forms (exports partagés non annotés `/* @__PURE__ */` sur certains `forwardRef()` du fesm2022) rend ces symboles **non éliminables par tree-shaking** et les fait remonter dans le bundle initial, même quand le code applicatif est correctement lazy-loadé. Non corrigeable côté application sans renoncer à Reactive Forms + Material (**contraire à DT-010**). Deux mitigations déjà appliquées : suppression de `withFetch()` (inutile) et remplacement des NgModule agrégateurs Material par les directives standalone ciblées.
- **Décision** : `apps/web/project.json` — `maximumWarning` **porté de 500 à 510 kB** ; `maximumError` **inchangé à 1 Mo**. **Règle anti-dérive** : le seuil 510 kB n'est **pas un blanc-seing** (réel 502,07 kB, marge ~8 kB). Priorité aux **mitigations** (lazy-loading, imports Material standalone ciblés) avant tout nouveau relèvement. **Tout relèvement ultérieur du seuil doit être justifié explicitement en revue** (gate code-quality) et **escaladé** s'il traduit une dérive de fond — jamais absorbé silencieusement.
- **Alternatives écartées** : renoncer à Angular Material / Reactive Forms pour tenir 500 kB — écarté (contraire à DT-010) ; désactiver le budget — écarté (perte du garde-fou de dérive).
- **Conséquences** : garde-fou de poids conservé et resserré. **Dette assumée** : ~2 kB résiduels imputables au couplage librairie, hors de portée d'une correction applicative ; réévaluable si un correctif upstream (annotations `@__PURE__`) libère de la marge. Point de vigilance récurrent pour les prochaines stories UI.

### [DT-023] `MIN_PASSWORD_LENGTH` — à centraliser dans `shared-contracts` (dette, story ultérieure)
- 2026-08-17 · `tech-lead` · Statut : **actée** (dette technique tracée ; **pas** de modification de `shared-contracts` à la clôture) · _Consolide F3 du gate US-001 (décision 5 de US001-FRONT / US001-BACK)._
- **Contexte** : la longueur minimale de mot de passe (**8**) est **dupliquée en dur** côté front (`apps/web/src/app/pages/register/register.ts`, validation UX) et côté back (`apps/api/src/routes/auth.ts`, validation faisant foi), sans être exportée par le contrat partagé. C'est un **écart à DT-013** (source de vérité unique via `libs/shared-contracts`) : risque de dérive front/back si l'une des deux valeurs change.
- **Décision** : **acter le principe de l'export** de `MIN_PASSWORD_LENGTH` (et, si pertinent, des règles de validation associées) depuis `libs/shared-contracts`, à consommer par le front (UX) **et** le back (validation faisant foi). **Non traité maintenant** : le TechLead ne modifie ni le code ni `shared-contracts` à la clôture d'US-001. Inscrit comme **dette technique** de faible ampleur, à traiter dans une **story ultérieure** (auth / référentiel). La validation **serveur** reste la seule faisant foi (DT-006) ; le front demeure purement UX.
- **Alternatives écartées** : report **sans** traçabilité (laisserait la duplication dériver en silence) ; correction immédiate à la clôture (hors périmètre TechLead — ne modifie pas le code).
- **Conséquences** : duplication tolérée à court terme (risque faible, valeur stable), **dette explicitée** et rattachable à une story (voir PO-T9). À lever en centralisant la constante dans le contrat lors du prochain passage sur l'auth.


### [DT-024] Réalignement de l'empreinte Terraform du Worker sur la topologie same-origin — route sous le sous-domaine dédié (réaligne DT-018 sous DT-021)
- 2026-08-24 · `tech-lead` · Statut : **actée** (réaligne DT-018 ; met en œuvre l'action de suivi de DT-021) · _Instruit US-018 ; clôt le « reste à faire » de PO-T8._
- **Contexte** : DT-021 a acté la cible **same-origin** (une seule origine publique : `<origine>/*` → Pages, `<origine>/api/*` → Worker via route Cloudflare) et a explicitement laissé en **action de suivi** le réalignement de DT-018. Or DT-018 provisionne le Worker via `cloudflare_workers_custom_domain` sur un **hostname séparé** (`api_hostname`, ex. `api.example.fr`) — c'est le modèle **cross-origin**, en contradiction avec DT-021. US-018 (mise en ligne sur un **sous-domaine dédié**) force à trancher maintenant. Constat de code confirmant la tension : le front fixe `API_BASE_URL=''` (requêtes relatives à la racine, ex. `/auth/login`) et le Worker Hono monte ses routes à la racine (`app.route('/', …)`, `/health`) — aucun préfixe `/api` n'existe encore.
- **Décision** :
  - **IaC** : sur le sous-domaine dédié `app_hostname`, le Worker est monté en **route Cloudflare** — `cloudflare_workers_route` de pattern **`${app_hostname}/api/*`** (attribut `script`/`service` = `pumas-api-sandbox`, `zone_id`) — et **non plus** via `cloudflare_workers_custom_domain`. Le front (Pages) porte le sous-domaine dédié via `cloudflare_pages_domain` (hostname = `app_hostname`) et sert `${app_hostname}/*` sauf `/api/*` (interception par la route Worker).
  - **Code applicatif — préfixe de chemin `/api`** : Worker Hono passe en **`basePath('/api')`** (les routes `/api/health`, `/api/auth/*`, `/api/users/*` sont alors servies) ; front pose **`API_BASE_URL='/api'`** (le token d'injection prévu à cet effet), gardant des requêtes relatives same-origin. **Cookie `SameSite=Lax` conservé, aucun CORS** (conforme DT-021).
  - **Non-empiètement sur un Cloudflare Tunnel existant** : ce Terraform **ne déclare aucune ressource `cloudflare_tunnel` / `cloudflare_zero_trust_tunnel_cloudflared`** → il n'a **aucune emprise** sur un tunnel provisionné hors dépôt. **Contrainte dure** : `app_hostname` (sous-domaine dédié) **DOIT être distinct** du FQDN servi par le tunnel existant et du site existant — seule situation où une collision DNS serait possible (voir Conséquences). _(⚠️ L'affirmation initiale « ni aucun `cloudflare_record` autonome » a dû être **révisée** : un record DNS spécifique s'est révélé **nécessaire** pour l'emporter sur un wildcard préexistant — voir Amendement 2026-08-28 en fin d'entrée.)_
- **Alternatives écartées** : conserver `cloudflare_workers_custom_domain` sur un sous-domaine séparé (`api.<...>`) — modèle **cross-origin**, contraire à DT-021 ; imposerait de surcharger `API_BASE_URL`, d'activer **CORS `credentials`** et de passer le cookie en **`SameSite=None; Secure`**. ~~Déclarer un `cloudflare_record` explicite — inutile (route + custom domain Pages suffisent) et augmenterait la surface de collision DNS.~~ **Invalidé par le réel** (Amendement 2026-08-28) : un `cloudflare_dns_record` spécifique du sous-domaine est en fait **requis** pour l'emporter sur le wildcard `*.totoshomelab.com` → Tunnel préexistant ; sans lui, `app_hostname` est capté par le wildcard (→ 404).
- **Conséquences** :
  - **DT-018 réaligné** : l'empreinte Terraform du Worker devient une **route de chemin** sous l'origine du front, plus un domaine custom dédié. Frontière **DT-003 intacte** (Terraform = routage/infra ; wrangler/CI = code + migrations ; le premier `wrangler deploy` crée toujours le service avant l'`apply` de la route).
  - **Ordre d'`apply`** inchangé dans l'esprit : socle (domaines off) → **premier `wrangler deploy`** (crée `pumas-api-sandbox`) → `apply` avec `enable_custom_domains=true` + `app_hostname` (Pages domain + Worker route).
  - **Interaction tunnel = nulle** tant que `app_hostname ≠ hostname du tunnel`. Le tunnel (objet Zero-Trust) n'est jamais dans le state de ce dépôt (backend R2 démarrant vide, DT-019) → **jamais importé, jamais écrasé, jamais supprimé** par l'`apply`. Le seul risque résiduel est une **collision de nom DNS** si `app_hostname`/`web_hostname` réutilisait le FQDN du tunnel — écarté par la contrainte de sous-domaine dédié distinct.
  - **Dette / suivi** : les tests front (chemins) et back (`basePath`) sont à mettre à jour dans la même passe. La séparation prod/sandbox (DT-008/PO-T3) reste différée. **PO-T8 clos** (le « reste à faire » — réaligner DT-018 — est traité ici).

- **Amendement 2026-08-28 (`tech-lead` — réconciliation avec l'infra réellement déployée ; réconcilie F-RETRO-1) — un `cloudflare_dns_record` spécifique du sous-domaine est REQUIS (contredit la LETTRE de la décision, pas son ESPRIT)** :
  - **Fait constaté au déploiement réel** : la zone `totoshomelab.com` porte un **wildcard préexistant** `*.totoshomelab.com` → **Cloudflare Tunnel**. Sans enregistrement **plus spécifique**, `${app_hostname}/` est **capté par le wildcard** et routé vers le Tunnel (→ **404**, le front Pages n'est jamais servi). La décision initiale (« la route + le custom domain Pages suffisent, aucun record autonome ») était donc **fausse dans ce contexte de zone**.
  - **Correctif acté (déjà en place dans le code)** : `infra/terraform/pages.tf:47` déclare `cloudflare_dns_record.app_pages` — un **CNAME `proxied` (orange cloud)** `${app_hostname}` → `<pages-project>.pages.dev`, **gated par `enable_custom_domains`**. Un record spécifique **l'emporte** sur le wildcard → la racine du sous-domaine est servie par Pages ; la route Worker `${app_hostname}/api/*` reste prioritaire à l'edge pour l'API. `proxied = true` est **requis** pour que Pages serve le custom domain et pour l'application de la route Worker.
  - **Lettre vs esprit (F-RETRO-1)** : ce record **contredit la lettre** de l'invariant « aucun `cloudflare_record` autonome », mais **pas l'esprit** de DT-024/DT-021 : same-origin **préservé** (une seule origine publique, `/api` relatif, cookie `SameSite=Lax`, aucun CORS) ; empreinte **bounded** (une seule ressource DNS, gated) ; **réversible** (`enable_custom_domains=false` la retire) ; **aucun impact** sur le wildcard ni sur le Tunnel (il n'écrase rien : il ajoute un record plus spécifique). L'écart est **non bloquant**.
  - **Pas de nouvelle escalade humaine** : le same-origin est **déjà arbitré** par DT-021 ; cet amendement ne fait qu'aligner la documentation sur une contrainte technique de la zone. La **contrainte dure E-E** (`app_hostname` distinct du FQDN servi par le Tunnel) demeure — le record `proxied` du sous-domaine dédié coexiste avec le wildcard sans le remplacer.

### [DT-025] Workflow d'`apply` infra sous contrôle humain — `deploy-infra.yml` (`workflow_dispatch` + Environment protégé)
- 2026-08-26 · `tech-lead` · Statut : **actée** (arbitrage humain US-019 ; met en œuvre l'amendement DT-003 sur le backend acté DT-019) · _Instruit US-019._ · _**Gate d'approbation amendé le 2026-08-28** (contrainte dépôt privé Free) — voir Amendement en fin d'entrée._
- **Contexte** : US-019 demande d'**industrialiser et tracer** l'`apply` Terraform via
  un workflow GitHub Actions **manuel**, plutôt qu'un `apply` joué à la main sur le
  poste du mainteneur. Cela nécessite (a) l'**assouplissement délimité de DT-003**
  (fait — voir Amendement DT-003) et (b) un **backend d'état distant** partagé
  (fait — DT-019 actée, R2). Le socle existant fournit déjà le pattern **job `guard`
  lisant les secrets dans une step** et la **dégradation propre en `skipped`**
  (`cd.yml`, DT-020) : `deploy-infra.yml` s'en inspire.
- **Décision** — **un workflow dédié `deploy-infra.yml`, distinct de `cd.yml`** :
  - **Déclenchement** : **`workflow_dispatch` uniquement** (aucun `push`/`pull_request`/
    `schedule`). **`concurrency`** avec `cancel-in-progress: false` → **un seul run
    infra à la fois** (renforce la réserve de lock DT-019).
  - **Deux jobs séquentiels sur un même run** :
    1. **`plan`** — `terraform init` (backend R2), `validate`, `fmt -check`, puis
       **`terraform plan -out=tfplan`** ; **publie le plan** (résumé dans le
       `$GITHUB_STEP_SUMMARY` + **upload du fichier `tfplan` en artefact**).
       **Ne s'exécute que si le job `guard` confirme la présence des secrets**
       (sinon `skipped` propre, jamais rouge — reprise du pattern DT-020).
    2. **`apply`** — `needs: [plan]`, télécharge l'artefact `tfplan` et exécute
       **`terraform apply tfplan`** (rejoue **exactement** le plan revu, pas de
       re-plan). Ce job est **rattaché à un GitHub Environment protégé**
       (`infra-apply`) configuré avec **required reviewers** → GitHub **suspend** le
       run et exige une **approbation humaine explicite** avant de lancer l'`apply`.
       C'est le **point de confirmation** exigé par US-019. _(Matériel du gate
       amendé le 2026-08-28 — voir Amendement : sur dépôt privé Free les protection
       rules d'Environment sont indisponibles ; l'`environment:` est conservé pour la
       seule traçabilité, le gate réel passe au niveau du workflow.)_
  - **Entrée de dispatch** `mode` (`plan-only` | `plan-and-apply`) : `plan-only`
    n'exécute que le job `plan` (utile tant que le stakeholder veut seulement voir le
    diff) ; `plan-and-apply` enchaîne vers le gate d'approbation puis l'`apply`.
  - **Secrets** (secrets de dépôt, **jamais loggés**) : `CLOUDFLARE_API_TOKEN` +
    `CLOUDFLARE_ACCOUNT_ID` (provider) **et** `AWS_ACCESS_KEY_ID` /
    `AWS_SECRET_ACCESS_KEY` (**R2 Access Keys** du backend d'état, DT-019). Le token
    Cloudflare doit porter les **scopes granulaires** (source de vérité : `infra/terraform/README.md` §« Ce que l'humain doit fournir ») — Account → Cloudflare Pages: Edit · Account → Workers Scripts: Edit · Account → Workers KV Storage: Edit · Account → D1: Edit · Account → Workers R2 Storage: Edit · Zone → DNS: Edit · Zone → Workers Routes: Edit. Le
    `terraform.tfvars` n'est pas committé : les valeurs passent par `TF_VAR_*`
    (secrets) ou un `tfvars` matérialisé à la volée depuis un secret.
  - **Traçabilité** : `github.actor` (auteur du dispatch), horodatage du run, et
    artefacts `plan`/sortie `apply` archivés → **qui / quand / quoi** retraçables
    (critère US-019).
  - **Périmètre** : **pas de `terraform destroy`** exposé (US-019 l'exclut). Le
    workflow gère **l'infra** (Terraform) et reste **distinct de `cd.yml`** (code +
    migrations wrangler) — frontière DT-003 (amendée) respectée.
- **Alternatives écartées** :
  - **Un seul job plan→apply enchaîné sans gate** — écarté : violerait le garde-fou
    « confirmation humaine explicite entre plan et apply » (US-019).
  - **Confirmation par une saisie tapée (`inputs.confirm == "APPLY"`)** au lieu d'un
    Environment protégé — écarté comme **gate principal** (contournable, non traçable
    en approbation) ; le **GitHub Environment à required reviewers** est le mécanisme
    natif d'approbation, auditable. (Un input de confirmation peut rester en défense
    en profondeur, non suffisant seul.)
  - **Re-`plan` implicite dans le job apply** — écarté : l'`apply` doit **rejouer le
    plan archivé** pour garantir que l'humain a approuvé **exactement** ce qui sera
    appliqué.
  - **Étendre `cd.yml`** — écarté : mélangerait cycle de vie **infra** et **code**,
    brouillant la frontière DT-003 et les déclencheurs (cd.yml tourne sur `push main`).
- **Conséquences** :
  - **DT-003 opérationnalisée** : l'exception « `workflow_dispatch` peut `apply` »
    existe désormais concrètement, **bornée** par plan-avant-apply + Environment
    protégé + no-destroy + backend R2 obligatoire.
  - **Dépendance dure** : le workflow **ne doit pas `apply`** tant que le backend R2
    (DT-019) n'est pas **effectivement basculé** (sinon state vide → recréation). Un
    **garde-fou** vérifie que le backend est bien `s3`/R2 (pas `local`) — sinon échec
    explicite avant `apply`.
  - **Escalades humaines** (bootstrap R2, R2 Access Keys, token Cloudflare à droit R2,
    création du **GitHub Environment `infra-apply`** avec required reviewers, première
    migration `local`→R2) listées dans l'`exec-plan.md` US-019 (§US19.5).
  - **Réversibilité / sécurité** : `plan-only` par défaut recommandé au premier run ;
    l'approbation d'Environment laisse une **trace d'audit** GitHub. La séparation
    prod/sandbox (DT-008/PO-T3) reste différée (workflow mono-env `sandbox`).
  - **Pilotage de l'activation same-origin par Variables de dépôt** : le workflow
    lit `vars.TF_ENABLE_CUSTOM_DOMAINS` (défaut `false`) et `vars.TF_ZONE_ID`
    (onglet GitHub **Variables**, **pas** Secrets — `zone_id` n'est pas sensible)
    pour passer `TF_VAR_enable_custom_domains`/`TF_VAR_zone_id`. **Tant que ces
    Variables ne sont pas posées, le domaine custom Pages, le record
    `cloudflare_dns_record.app_pages` (DT-024 amendée) et la route Worker restent
    gated OFF** — l'`apply` ne provisionne que le socle data-only. Procédure
    d'activation : runbook US-019 §E-G.

- **Amendement 2026-08-28 (`tech-lead` — arbitrage humain, contrainte plan privé Free) — le gate d'approbation quitte le GitHub Environment protégé pour un checkpoint au niveau du workflow** :
  - **Cause** : le dépôt est **privé sur plan Free**. Les **protection rules
    d'Environment** (notamment *required reviewers*) n'y sont **pas disponibles**
    (réservées aux dépôts publics ou aux plans payants Pro/Team/Enterprise). Le
    mécanisme d'approbation natif gravé initialement (§Décision : job `apply`
    rattaché à `infra-apply` avec required reviewers → GitHub suspend le run) **ne
    peut donc pas s'appliquer**. L'humain a arbitré : **remplacer ce gate par un
    checkpoint à coût nul, au niveau du code**, préservant autant que possible
    l'esprit « relire le plan AVANT d'appliquer ».
  - **L'intention reste inchangée** : plan produit, **archivé** et **lisible** AVANT
    tout apply ; apply qui **rejoue** le plan revu (pas de re-plan implicite) ;
    **confirmation humaine explicite** entre les deux ; **no-destroy** ; **backend R2
    obligatoire** (anti state-vide) ; **`workflow_dispatch` strict** ; **`concurrency`
    = un seul run infra**. **Seul le _matériel_ du gate d'approbation change.**
  - **Mécanisme retenu (tranché par le TechLead) — séparation plan/apply en deux runs
    + rejeu par run-id, doublée d'une confirmation tapée** :
    1. **Deux runs distincts** (au lieu de deux jobs d'un même run) : un run
       **`plan-only`** produit l'artefact `tfplan` et **affiche de façon copiable
       l'identifiant du run** (`github.run_id`) ; un run **`apply`** prend en
       **entrée ce run-id** (`plan_run_id`), **télécharge l'artefact `tfplan` de CE
       run précis** (download cross-run via `github.token`, `permissions: actions:
       read`) et l'applique **sans re-plan**. C'est un vrai « relire le plan (run 1)
       PUIS appliquer le plan relu (run 2) » : l'humain inspecte le plan d'un run
       terminé, puis, dans un second dispatch délibéré, désigne explicitement ce plan
       à rejouer.
    2. **Confirmation tapée en défense en profondeur** : le run `apply` exige un input
       **`confirm` == `APPLY`** (en plus de `mode == 'apply'` et d'un `plan_run_id`
       non vide). Une valeur absente/incorrecte fait **échouer explicitement** le job
       (rouge lisible), pas un skip silencieux → anti-apply accidentel.
    - **Garantie de rejeu fidèle renforcée** : `terraform apply tfplan` **refuse un
      plan périmé** (lineage/serial d'état divergents) → si l'état ou le code a bougé
      entre les deux runs, l'apply **échoue proprement** au lieu d'appliquer autre
      chose que ce qui a été relu. Le run `apply` doit être dispatché sur **la même
      ref** que le run `plan-only`.
  - **`environment: infra-apply` — CONSERVÉ** (décision TechLead), mais
    **recontextualisé** : il **n'est plus le gate** (il ne peut pas l'être sur privé
    Free) ; il est gardé pour (a) la **traçabilité** (Deployment history : qui/quand
    par apply — critère US-019 #5) et (b) la **compat ascendante** — si le dépôt passe
    public ou en plan payant, réactiver *required reviewers* redevient un simple
    réglage, le workflow le référence déjà. Sans protection rule, la présence de
    `environment:` est **inoffensive** (le job démarre sans suspension). Le
    **commentaire du workflow doit dire explicitement que ce n'est PAS** le point de
    confirmation.
  - **Dette / limite assumée** : le checkpoint repose sur la **discipline de
    l'opérateur** (dispatch délibéré du run apply + saisie `APPLY` + désignation du
    run-id relu), non sur un contrôle d'accès natif infalsifiable. En contexte **solo
    sur sandbox**, c'est **proportionné** : le vrai contrôle d'accès reste que **seul
    le mainteneur peut `workflow_dispatch`**. **Réévaluable** si le dépôt devient
    public/payant → retour au gate natif *required reviewers*, déjà câblé via
    `environment:`.
  - **Renommage de la valeur d'input `mode` (réconciliation journal, F-US020-2)** : le
    corps d'origine de cette entrée décrit un mode **`plan-and-apply`** ; l'implémentation
    US-020 le **renomme en `apply`**. Raison : avec la séparation en deux runs, le run
    `apply` **ne planifie plus** — il ne fait que **rejouer le `tfplan`** d'un run
    `plan-only` antérieur, **désigné par `plan_run_id`**. Le libellé `plan-and-apply`
    (qui sous-entendait un plan+apply enchaînés dans le même run) devenait trompeur ;
    la valeur retenue est donc **`mode: plan-only | apply`**. Le texte d'origine
    ci-dessus (mention `plan-and-apply`) est **conservé pour l'historique** et se lit
    à la lumière de cette note.
  - **Impact escalade E-D** : la création de l'Environment `infra-apply` **avec**
    required reviewers devient **sans objet en tant que gate**. L'Environment peut
    rester créé (traçabilité), **sans** required reviewers ; sa présence n'est plus un
    **prérequis** au premier `apply`.
  - **Mise en œuvre** : `.github/workflows/deploy-infra.yml` +
    `docs/sprint/runbook-workflow-infra-us019.md` (spec détaillée hors journal, portée
    par la story de durcissement **US-020**).

### [DT-026] Déploiement de PREVIEW par PR sur Cloudflare — `deploy-pr.yml` (extension gouvernée de la topologie CI/CD)
- 2026-09-04 · `tech-lead` (acté par l'orchestrateur sur escalade de la gate architecture — voir note d'attribution) · Statut : **actée** · _Tâche infra hors sprint ; gates review verts (code-quality + architecture, non-bloquants)._
- **Contexte** : DT-020 décrit la topologie CI/CD (CI `affected` sur PR/`push main` ; CD applicative `cd.yml` sur `push main`) et ne prévoyait **aucun déploiement déclenché par PR**. Le besoin : donner à chaque pull request une **preview vivante** sur l'environnement Cloudflare **sans toucher la prod** (`main`). L'ajout de `.github/workflows/deploy-pr.yml` crée donc une **nouvelle surface CI/CD** — extension durable de la topologie qui doit être **gravée** pour ne pas devenir une « troisième façon de déployer » non gouvernée (finding F2 de la gate architecture).
- **Décision** : acter le pattern **« deploy preview par PR »** comme extension bornée de DT-020, sous les garde-fous suivants (tous présents dans l'implémentation) :
  1. **Front → Cloudflare Pages en preview de branche** (`wrangler pages deploy --branch=<branche-PR>` → URL d'alias `https://<branche>.pumas-web-sandbox.pages.dev`).
  2. **Worker → version de PREVIEW** via `wrangler versions upload` (**et non** `wrangler deploy`) : nouvelle version publiée **sans promotion** de la version active — la prod du Worker n'est **jamais** modifiée par ce workflow. Écart assumé au pattern DT-020 (`cd.yml` déploie le Worker via la target Nx `api:deploy`) car `api:deploy` = promotion prod, non voulue ici ; invocation `wrangler` directe (dette mineure F4, à encapsuler éventuellement en target Nx `api:versions-upload`).
  3. **Frontière DT-003 intacte** : déploiement de **code existant uniquement**, **aucun** provisioning d'infra ; bindings D1/KV/R2 **consommés** depuis `wrangler.toml`, pas créés.
  4. **Migrations D1 volontairement HORS du flux PR** : jouer un schéma d'une PR non mergée contre la base **sandbox partagée** est risqué (impact global). Les migrations restent l'apanage de `cd.yml` sur `push main` (cohérent DT-003/DT-008).
  5. **Dégradation propre sans secrets** : réutilise le pattern **job `guard`** (secrets lus en step, `has_secrets` en output) → jobs de déploiement `skipped`, **jamais rouge** (DT-020). Fork PR = secrets retirés → `skipped` (sûr).
  6. `on: pull_request` (hors brouillon), `concurrency` par numéro de PR + `cancel-in-progress`, `permissions` minimales (`contents: read`, `pull-requests: write`), commentaire sticky durci contre l'injection (`toJSON`).
- **Partage infra sandbox assumé (F3, risque connu)** : une version preview lit **et écrit** les mêmes D1/KV/R2 que la prod (sandbox unique, DT-008) — un code de PR buggé peut corrompre des données partagées. Trade-off explicite de DT-008 (environnement de test), documenté en tête du workflow ; disparaîtra à la séparation prod/sandbox (PO-T3, différé). À surveiller si le volume de PR concurrentes croît.
- **Suivi / escalade ouverte (F1 — posture sécurité, décision humaine)** : le workflow utilise le **même** `CLOUDFLARE_API_TOKEN` que `cd.yml` (scopes prod, dont capacité de promotion), sur du **code de PR interne non encore revu**. `deploy-pr.yml` n'appelle jamais `deploy`, mais le rayon d'explosion d'un token partagé prod+preview justifie d'envisager un **token dédié preview à scopes réduits**. **Non tranché ici** — laissé en décision humaine.
- **Note d'attribution (frontière d'écriture)** : entrée de **domaine technique** (normalement écrite par le `tech-lead`). Elle a été **actée par l'orchestrateur** dans le worktree `ci/deploy-pr-preview` (= `main`) car le hook `guard-writes` scope les sous-agents au worktree principal (branche sprint en cours, edits non commités sur ce fichier) : y router le `tech-lead` aurait posé une décision destinée à `main` sur la mauvaise branche. Contenu conforme aux verdicts des deux gates.
- **Mise en œuvre** : `.github/workflows/deploy-pr.yml` (commit `feat(ci): deploiement de preview par PR sur Cloudflare`).

---

## Points ouverts / différés (non gravés comme décidés)

- **PO-T1 · Structuration du Worker (unique vs séparés)** : **RÉSOLU → DT-011**
  (Worker Hono unique, acté au découpage du Sprint 1).
- **PO-T2 · US-013 relais réseaux sociaux (Facebook/Instagram)** : **Should à risque
  externe** (API Meta — auth, app review, permissions ; stories éphémères
  incertaines). Approche pressentie : **module côté Worker (fetch + cache KV)**,
  **hors chemin critique du MVP** — ne doit pas bloquer la démo. Faisabilité et
  mécanisme à instruire au moment de la story.
- **PO-T3 · Production séparée** (cf. DT-008) : à rouvrir avant exploitation réelle.
- **PO-T4 · Périmètre offline & stratégie de cache du service worker** (cf. DT-009) :
  **instruit par DT-014** (proposée, network-first sur le contenu / cache-first sur
  les assets versionnés / invalidation au déploiement). **Reste à acter ou escalader
  avant démarrage d'US-003** (E1) — non gravé tant que la story n'est pas tirée. Le
  périmètre offline au-delà de l'app shell demeure ouvert.
- **PO-T5 · Thématisation Angular Material** (cf. DT-010) : définition de la
  **palette/thème aux couleurs du club**, densité, éventuel dark mode, et niveau de
  personnalisation vs thème par défaut. À cadrer avec l'apport design/branding — non
  tranché. **Sprint 1 : thème Material par défaut `azure-blue`** (décision A4 du
  sprint-plan, posé par SOCLE-T02, réversible).
- **PO-T6 · Backend d'état Terraform distant** (cf. DT-019) : **RÉSOLU (2026-08-26)** —
  l'humain a tranché la version US-019 complète, **actant le backend R2 distant
  verrouillé** (`backend "s3"` compatible R2, `use_lockfile`, R2 Access Keys). Voir
  l'**Amendement de DT-019**. Bootstrap (bucket d'état préexistant + R2 Access Keys,
  E-B) et bascule `local`→R2 à réaliser avant le premier `apply` partagé/CI.
- **PO-T7 · Report des ids réels D1/KV dans `apps/api/wrangler.toml`** (opérationnel,
  pas une décision d'archi) : `wrangler.toml` porte des **ids placeholder** (posés par
  T03) ; les valeurs réelles proviennent de l'`apply` Terraform (outputs T04) et
  doivent être reportées **avant le premier déploiement CD réel**. **Aucune tâche du
  plan ne porte explicitement cette étape** — à confier à l'humain ou à une micro-tâche
  (arbitrage orchestrateur/humain).
- **PO-T8 · Topologie de déploiement front↔back** (cf. DT-021) : **RÉSOLU (2026-08-17)** —
  l'humain a tranché **same-origin**. API et front sous la même origine publique
  (`example.com/*` → Pages, `example.com/api/*` → Worker) ; `API_BASE_URL` relatif et cookie
  `SameSite=Lax` conservés, pas de CORS. **Reste à faire** : réaligner **DT-018** (monter le
  Worker en route sous l'origine du front, pas en sous-domaine séparé) avant la première CD (E4). **RÉSOLU (2026-08-24) → DT-024** : réalignement acté (route `${app_hostname}/api/*`, basePath `/api`, `API_BASE_URL='/api'`), mis en œuvre par US-018.
- **PO-T9 · Centralisation de `MIN_PASSWORD_LENGTH`** (cf. DT-023) : dette tracée — exporter
  la constante depuis `libs/shared-contracts` (consommée front UX + back faisant foi) lors
  d'une story auth ultérieure. **Non traité** à la clôture d'US-001.
