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

### [DT-026] Thème club (identité visuelle) — charte graphique inlinée & traduction en thème Angular Material
- 2026-09-04 · `tech-lead` · Statut : **actée** (découpage Sprint 2 ; met en œuvre le versant **technique** d'A6, révise A4 ; **résout PO-T5**) · _Entrée **AUTONOME** : la charte graphique durable du club est **entièrement consignée ici** — c'est la **source de vérité** du design. Aucun fichier externe._
- **Contexte** : DT-010 a acté Angular Material comme librairie visuelle par défaut
  et laissé **PO-T5** ouvert (thématisation aux couleurs du club). Le Sprint 1 a posé
  un **thème Material par défaut** (`azure-blue`, décision A4) via `mat.theme()`
  (**Material 3**) dans `apps/web/src/styles.scss`, avec une **police système** —
  aucune webfont tierce (Roboto via Google Fonts avait été retiré car il transmettait
  l'IP du visiteur hors UE, en tension avec DT-006). Le stakeholder décide (A6) de
  produire la **charte graphique du club** et de l'appliquer avant que les écrans du
  Sprint 2 (US-002-FRONT, US-017, US-003) ne s'accumulent — pour éviter le rework
  d'habillage a posteriori. La charte a été livrée puis **rapatriée intégralement
  dans ce DT** (le fichier de travail est jetable) : **DT-026 porte désormais la
  totalité de la charte durable + sa traduction technique.**
- **Décision** : le **thème du club remplace le thème par défaut `azure-blue`** comme
  cible de tous les écrans (révise A4 — versant technique d'A6). **Thème clair**,
  **Material 3** (on branche la charte dans la structure `mat.theme()` existante, on
  ne réécrit pas le système de thème). La charte complète et sa traduction suivent.

#### A. Principe directeur
- **Base claire, ton institutionnel.** Répartition cible **par écran = 70 % blanc /
  gris clairs · 20 % noir · 10 % or**.
- **L'or est un accent, JAMAIS un fond de page / grande surface.** **Un seul niveau
  d'accent par écran.**

#### B. Couleurs
**Marque**

| Token | Hex | Usage |
| --- | --- | --- |
| `--pumas-gold` | `#C5B358` | Accent officiel du club. Filets, états actifs, soulignés, CTA secondaire, chiffres clés. |
| `--pumas-gold-dark` | `#A5943F` | Survol de l'or, aplats d'or sur fond blanc. |
| `--pumas-gold-text` | `#8F7F2F` | **Seule** variante autorisée pour du texte or sur blanc (contraste 4,6:1). |
| `--pumas-gold-light` | `#E6DDBA` | Bordures et séparateurs teintés. |
| `--pumas-gold-pale` | `#FAF6E8` | Fonds de mise en avant, lignes de tableau surlignées. |
| `--black` | `#0E0E0E` | Barre de navigation, pied de page, CTA principal, cartes de mise en avant. |
| `--white` | `#FFFFFF` | Fond des surfaces (cartes, formulaires, tableaux). |

**Neutres** : `--ink #1A1A1A` (texte courant) · `--grey-700 #4A4A4A` (texte
secondaire) · `--grey-400 #9A9A9A` (texte tertiaire, étiquettes) · `--grey-200
#E2E0DA` (bordures) · `--grey-50 #F2F1EE` (fond de page, en-têtes de tableau).

**Sémantiques (statut UNIQUEMENT, jamais décoratif)** : `--win #2F7D4F`
(victoire / présent) · `--loss #B23B3B` (défaite / absent / erreur de saisie) ·
`--pending #C07A1E` (à confirmer, match à venir) · `--info #2F5F7D` (information
neutre).

**Contrastes validés** : blanc/noir 19,6:1 · or/noir 9,1:1 · `--pumas-gold-text`/blanc
4,6:1 · encre/or 8,5:1.

#### C. Typographie
Deux familles, **auto-hébergées en woff2** avec **`font-display: swap`**. **AUCUN
appel à un CDN tiers** (contrainte RGPD **DT-006** — pas de `<link>` vers Google
Fonts ; généralise le choix du socle) :
- `--font-sans: "Archivo", system-ui, sans-serif` — titres, texte courant,
  interface. Graisses **400 / 500 / 600 / 700**.
- `--font-label: "Archivo Narrow", "Archivo", sans-serif` — **uniquement en
  CAPITALES**, pour sur-titres, étiquettes, en-têtes de tableaux, badges, numéros.
  **Jamais en texte courant.**

**Échelle**

| Rôle | Taille / interligne | Graisse | Détail |
| --- | --- | --- | --- |
| Display | 60 / 62 | 700 | `letter-spacing: -0.03em` |
| H1 | 40 / 44 | 700 | `-0.025em` |
| H2 | 28 / 34 | 600 | `-0.02em` |
| H3 | 20 / 28 | 600 | — |
| Corps | 16 / 26 | 400 | largeur de ligne max 60–65 caractères |
| Légende | 13 / 20 | 500 | `--grey-700` ou `--grey-400` |
| Étiquette | 13 | 700 Narrow | capitales, `letter-spacing: 0.16em` |

**Règles** : maximum **deux graisses** dans un même titre ; **`text-wrap: pretty`**
sur les blocs de texte.

#### D. Grille et espacements
- Grille **12 colonnes**, gouttière **24 px**, largeur de contenu max **1180 px**.
  **Mobile : 4 colonnes, gouttière 16 px.**
- **Échelle d'espacement 4 px** : `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96`.
  **Aucune valeur hors échelle.**
- Respiration entre blocs de page : **64 à 96 px**.
- **Toujours `display: flex` / `grid` + `gap`** pour les groupes d'éléments frères
  (boutons, cartes, filtres, nav). **Pas de marges individuelles** pour espacer une
  série.

**Rayons** : `--radius-input 2px` · `--radius-card 4px` · `--radius-modal 8px` ·
**`999px`** pour les badges et chips.

**Élévation** — par défaut : **bordure `1px solid --grey-200`, pas d'ombre**.
- `--shadow-hover: 0 1px 3px rgba(14,14,14,.10), 0 6px 16px rgba(14,14,14,.06)` —
  survol des cartes cliquables.
- `--shadow-float: 0 8px 32px rgba(14,14,14,.14)` — modales, menus, surfaces
  flottantes.

**Focus** : `--focus-ring: 2px solid var(--pumas-gold)` avec `outline-offset: 2px`.
**JAMAIS `outline: none` sans remplacement visible.**

#### E. Composants
**Boutons** — hauteurs **36 / 46 / 56 px**, rayon 3 px, graisse 600. **Minimum
tactile 44 px sur mobile** (cohérent DT-009).

| Variante | Style | Emploi |
| --- | --- | --- |
| Primaire | fond `--black`, texte blanc ; survol : liseré or 3 px en bas | action principale, **une seule par écran** |
| Or | fond `--pumas-gold`, texte `--ink` ; survol `--pumas-gold-dark` | action secondaire mise en avant |
| Contour | bordure 1,5 px `--ink`, fond transparent ; survol : inversion noir/blanc | action tertiaire |
| Texte | texte `--pumas-gold-text` ; survol fond `--pumas-gold-pale` | liens d'action, « voir tout → » |
| Désactivé | fond `--grey-200`, texte `--grey-400`, `cursor: not-allowed` | — |

**Formulaires** — champ : rayon 2 px, bordure `1px solid #D4D2CA`, fond blanc, texte
15 px, padding 12/14 px.
- Actif : bordure `1.5px solid --pumas-gold`.
- Erreur : bordure `1.5px solid --loss` + message 12 px en `--loss` sous le champ.
- Label toujours au-dessus, 13 px, graisse 600, `--grey-700`.

**Badges et rôles** — pilules `border-radius: 999px`, `--font-label` 12 px capitales,
padding 6/12 px. **Un rôle = un traitement fixe** :
- **Bureau** : fond noir, texte or.
- **Coach** : fond or, texte encre.
- **Joueur** : fond `--pumas-gold-pale`, texte `--pumas-gold-text`, bordure
  `--pumas-gold-light`.
- **Visiteur** : fond `--grey-50`, texte `--grey-400`, bordure `--grey-200`.
- **Présent** / **Absent** : fond `--win` / `--loss`, texte blanc.

_(Correspondance des libellés vers les 4 cercles `shared-contracts` —
`bureau-admin`/`coach-staff`/`membre-joueur`/`public` — triviale, à acter en revue
sur les écrans affichant des rôles.)_

**Onglets et filtres** — Onglets : soulignement `3px solid --pumas-gold` sur l'actif,
texte `--grey-700` sur les inactifs, ligne `--grey-200` sous l'ensemble. Filtres :
chips arrondies, actif en noir/blanc, inactif en `--grey-50` bordé.

**Cartes** — trois traitements, **à ne pas mélanger dans une même rangée sans raison** :
1. **Standard** — fond blanc, bordure `--grey-200`, rayon 4 px. Photo 16:9 en tête,
   sur-titre Narrow or, titre 19 px, texte 14 px.
2. **Mise en avant** — fond noir, sur-titre or, CTA or. **Une par section maximum.**
3. **Teintée** — fond `--pumas-gold-pale`, bordure `--pumas-gold-light`. Boutique,
   encarts pratiques.

**Navigation publique** — barre fond `--black`, hauteur ~62 px. Logotype « PUMAS » en
Narrow 700 or à gauche, items 14 px `#D8D8D8`, item actif blanc souligné
`2px --pumas-gold`. Bouton « Espace membre » en contour clair à droite.

#### F. Données sportives
- **Tableau de résultats** : en-tête `--grey-50` en Narrow capitales `--grey-400` ;
  lignes 15 px séparées par `1px solid #F0EFE9` ; date en `--grey-700`, rencontre en
  graisse 500, score aligné à droite en graisse 700 coloré `--win` / `--loss` ; match
  à venir → heure en Narrow `--pending`. Ligne à souligner : fond `--pumas-gold-pale`.
- **Chiffres clés** : nombre en 34 px graisse 700 `letter-spacing: -0.03em`, libellé
  en Narrow 11 px capitales `--grey-700`.
- **Bloc prochain match** : carte noire, compte à rebours en 44 px or.

#### G. À faire / à éviter
**À faire** : or sur noir ou sur blanc, en **petites surfaces** ; texte courant en
`--ink` sur blanc ; **un seul niveau d'accent par écran** ; photos réelles du club,
cadrage serré, 16:9 ou 4:3 ; espace blanc généreux entre les blocs.

**À éviter** : or en fond de page ou en grande surface ; `#C5B358` en texte sur blanc
(utiliser `--pumas-gold-text`) ; dégradés, biseaux, ombres portées sur le texte ;
plus de deux graisses dans un même titre ; **toute couleur hors palette, y compris
les couleurs par défaut d'Angular Material** ; **emojis dans l'interface** ; le logo
clair sur fond clair (le placer sur une plaque `--black` ou utiliser une version
foncée du mark).

#### H. Tokens — SOURCE UNIQUE DE VÉRITÉ
**Aucune valeur hexadécimale, taille de police ou espacement EN DUR dans un
composant** : tout passe par ces variables.

```css
:root {
  --pumas-gold: #c5b358;
  --pumas-gold-dark: #a5943f;
  --pumas-gold-text: #8f7f2f;
  --pumas-gold-light: #e6ddba;
  --pumas-gold-pale: #faf6e8;

  --ink: #1a1a1a;
  --black: #0e0e0e;
  --grey-700: #4a4a4a;
  --grey-400: #9a9a9a;
  --grey-200: #e2e0da;
  --grey-50: #f2f1ee;
  --white: #ffffff;

  --win: #2f7d4f;
  --loss: #b23b3b;
  --pending: #c07a1e;
  --info: #2f5f7d;

  --font-sans: "Archivo", system-ui, sans-serif;
  --font-label: "Archivo Narrow", "Archivo", sans-serif;

  --radius-input: 2px;
  --radius-card: 4px;
  --radius-modal: 8px;

  --space-1: 4px;  --space-2: 8px;  --space-3: 12px;
  --space-4: 16px; --space-6: 24px; --space-8: 32px;
  --space-12: 48px; --space-16: 64px; --space-24: 96px;

  --shadow-hover: 0 1px 3px rgba(14,14,14,.10), 0 6px 16px rgba(14,14,14,.06);
  --shadow-float: 0 8px 32px rgba(14,14,14,.14);
  --focus-ring: 2px solid var(--pumas-gold);
}
```

#### I. Mapping Angular Material
**Thème clair.** Palette **primary = noir `#0E0E0E`** (`--black`) · **accent = or
`#C5B358`** (`--pumas-gold`) · **warn = `--loss` `#B23B3B`**. **Surcharger les tokens
Material** (variables système M3 `--mat-sys-*` + tokens de composant) **plutôt que
réécrire les styles des composants** ; **typographie Material configurée sur
`--font-sans`**.
- **Baseline M3 conservée** : le vocabulaire « primary / accent / warn » est **M2** ;
  en **M3** (`mat.theme()` déjà en place) il se traduit **primary→primary (noir)**,
  **accent→rôle secondary/tertiary (or)**, **warn→error (`--loss`)**. Le **câblage M3
  exact de l'accent** (secondary vs tertiary) est un **détail d'implémentation à
  confirmer en THEME-T02 + gate architecture** (hex inchangés). **Rester M3** (pas de
  bascule M2) est la cible.
- **INTERDICTION des couleurs par défaut d'Angular Material** (cf. §G) : aucune teinte
  Material par défaut ne doit subsister.

#### J. Séquencement de mise en œuvre (cf. `exec-plan.md` §4, THEME-T01/T02)
**THEME-T01** pose l'**architecture** (couche de thème `apps/web/src/styles/theme/`,
tokens ci-dessus, points d'injection, pipeline d'auto-hébergement woff2), **découplée**
de la livraison des **assets binaires** ; **THEME-T02** branche le mapping Material et
les **fichiers réels** (police **Archivo / Archivo Narrow** en woff2, **logo**) puis
applique le thème aux écrans existants + US-002-FRONT.

- **Alternatives écartées** : garder le défaut `azure-blue` sur les écrans du S2 —
  écartée (A6 : rework d'habillage a posteriori) ; couleurs/typo/espacements en dur
  dans les composants — écartée (tokens = source unique) ; webfont via CDN tiers
  (Google Fonts) — écartée (DT-006, résidence UE / IP visiteur) ; bascule M2 —
  écartée (M3 déjà en place, mapping direct) ; dark mode ce sprint — écarté (thème
  clair uniquement).
- **Conséquences** : **PO-T5 résolu** (architecture + valeurs actées, portées par ce
  DT) ; **plus aucune dépendance à un fichier de charte externe** — DT-026 est la
  **source de vérité durable** du design. Tout écran du Sprint 2 est bâti **sur les
  tokens** (anti-rework R2). **Points restant à confirmer (non tranchés par la charte
  — ne pas inventer)** : (1) **densité Material** chiffrée (`density` de `mat.theme()`)
  non spécifiée → défaut socle `0`, à valider en gate sans contredire les hauteurs/
  tactile §E ; (2) **nom du thème SCSS / des fichiers de tokens** non imposé → choix
  THEME-T01, à confirmer en revue ; (3) **câblage M3 de l'accent or** (`secondary` vs
  `tertiary`) → THEME-T02 + gate architecture (hex inchangés). Non structurants.
  **Reliquat de livraison** (binaires, hors de ce DT) : **fichiers police Archivo
  woff2 + assets logo**. **Rapatriement doc** : les sections **E/F/G** (composants,
  données sportives, do/don'ts) sont opérationnelles pour l'UI ; à la première story
  UI livrée, le `doc-writer` **peut** en dériver un guide d'usage dans
  `docs/features/` (charte d'usage) — mais **DT-026 reste la source durable** tant que
  ce n'est pas fait (aucune perte). Un éventuel versant **fonctionnel** (identité de
  marque comme exigence produit) relève du **PO** (journal fonctionnel), pas de ce
  journal.

### [DT-027] Enveloppe d'erreur d'API unifiée — helper `error()` générique (résout F2 US-002)
- 2026-09-04 · `tech-lead` · Statut : **actée** (tranche le finding F2 des gates US-002 ;
  tâche décrite pour dispatch — le TechLead **ne modifie pas le code**)
- **Contexte** : les routes du référentiel (`apps/api/src/routes/referentiel.ts`) ont
  **cloné un helper d'erreur local** `fail(c, status, code, message)` au lieu de
  réutiliser le helper partagé `error()` de `apps/api/src/http/responses.ts`. **Root
  cause** : `error()` **et** l'enveloppe `ErrorResponse` (dans
  `libs/shared-contracts/src/lib/auth.ts`) étaient **typés en dur sur `AuthErrorCode`**,
  donc inutilisables tels quels avec un `ReferentielErrorCode`. Résultat : **deux
  helpers** produisant la **même enveloppe** `{ error: { code, message } }` — duplication
  structurelle et **risque de dérive** de l'enveloppe (contraire à DT-013, source de
  vérité unique du contrat via `shared-contracts`). Les deux unions de codes
  (`AUTH_ERROR_CODES`, `REFERENTIEL_ERROR_CODES`) ne sont que des littéraux `string`.
- **Décision** : **unifier maintenant** — l'enveloppe d'erreur est un **contrat
  transverse** partagé par toutes les routes ; la garder dupliquée laisserait deux
  définitions diverger. On **généralise par le type de code**, sans agréger les unions
  (pas de couplage inter-modules, pas d'import circulaire `auth ↔ referentiel`) :
  - `ErrorResponse` devient **générique et code-agnostique** :
    `ErrorResponse<Code extends string = string> { error: { code: Code; message: string } }`.
    Comme elle n'est plus spécifique à l'auth, elle est **relogée dans un module neutre**
    `libs/shared-contracts/src/lib/errors.ts` (source unique de l'enveloppe d'API),
    **re-exportée par le barrel `index.ts` sous le même nom** → aucun consommateur
    existant de `@pumas/shared-contracts` n'est cassé. `auth.ts` la **ré-exporte ou
    l'importe** (ne la redéfinit plus).
  - `error()` de `http/responses.ts` devient **générique** :
    `error<Code extends string>(c, status, code: Code, message): Response`. Le code est
    **inféré à l'appel** — les appels d'auth continuent d'inférer `AuthErrorCode`, ceux
    du référentiel `ReferentielErrorCode`. **Signature (c, status, code, message)
    inchangée** → les appelants d'auth ne bougent pas.
  - Le clone local **`fail()` est supprimé** de `referentiel.ts` ; ses appels passent à
    `error()` (remplacement **mécanique**, signature identique).
- **Alternatives écartées** :
  - **Statu quo (garder `fail()`)** — écarté : duplication d'un contrat transverse,
    dérive possible de l'enveloppe, dette qui grossit à chaque nouveau domaine (vitrine,
    etc.).
  - **Union agrégée** `ApiErrorCode = AuthErrorCode | ReferentielErrorCode` typant une
    enveloppe non générique — écarté : force `auth.ts`/`errors.ts` à **connaître tous les
    domaines** (couplage + risque d'import circulaire, `referentiel.ts` importe déjà
    `auth.ts`), et chaque nouveau domaine imposerait de rouvrir le type central. La
    **généricité** est plus découplée (chaque route apporte son propre type de code).
  - **Laisser `ErrorResponse` dans `auth.ts` en la généralisant** — acceptable mais
    trompeur (une enveloppe code-agnostique n'a pas sa place dans le module auth) ; le
    module neutre `errors.ts` est plus honnête et évite le couplage sémantique.
- **Conséquences** : **une seule** définition de l'enveloppe et **un seul** helper pour
  toute l'API (auth, référentiel, futurs domaines) ; contrat aligné sur DT-013.
  Changement **rétro-compatible** (pur élargissement de type + relocalisation
  ré-exportée). **Tâche dispatchable** : voir `exec-plan.md` §5bis (`US002-TD-T01`,
  developer **Sonnet**, gates code-quality + architecture). Fichiers touchés — tous de
  garant **developer** (code) : `libs/shared-contracts/src/lib/errors.ts` (nouveau) +
  `auth.ts` + barrel `index.ts` ; `apps/api/src/http/responses.ts` ;
  `apps/api/src/routes/referentiel.ts`. **Tests** : la suite référentiel existante +
  `responses`/auth doivent rester vertes (aucun changement de comportement runtime,
  l'enveloppe JSON émise est identique).

### [DT-028] Fake D1 de test dupliqué (référentiel ↔ socle) — dette tracée, consolidation différée (F3 US-002)
- 2026-09-04 · `tech-lead` · Statut : **actée (dette technique tracée)** — **pas** de
  consolidation à la clôture d'US-002
- **Contexte** : `apps/api/src/referentiel/testing/fake-referentiel-d1.ts` (~300 l.)
  **duplique la logique** du fake D1 en mémoire du socle
  (`apps/api/src/testing/fake-bindings.ts`, ~150 l.) : tous deux sont des doubles D1
  **par reconnaissance de motifs** (pas un moteur SQL générique, DT-016), et le fake
  référentiel ré-embarque en plus la table `users` pour amorcer une session. La
  duplication a été **assumée pendant US-002** pour **éviter un conflit de garant** :
  `fake-bindings.ts` est un fichier **socle partagé** que US002-BACK ne pouvait pas
  s'approprier sans bloquer les developers parallèles (règle « un fichier, un garant »).
- **Décision** : **tracer comme dette**, **ne pas consolider maintenant**. La
  résorption est **rattachée à une future story qui touche légitimement `testing/`**
  (nouveau domaine back nécessitant des doubles D1, ou tâche de refactor dédiée).
  **Plan de consolidation** : extraire un **noyau commun** de fake D1 en mémoire
  (moteur de reconnaissance de motifs + registre de tables) dans `apps/api/src/testing/`,
  puis faire **dériver** les deux fakes (socle + référentiel) de ce noyau — un seul
  garant sur `testing/` lors de cette passe, plus de conflit parallèle. La dette est
  **cantonnée aux tests** (aucune dépendance de production à créer).
- **Alternatives écartées** :
  - **Consolider à la clôture d'US-002** — écarté : imposerait à ce plan de rouvrir
    `fake-bindings.ts` (socle) hors périmètre, sans valeur fonctionnelle, en réintroduisant
    précisément le conflit de garant que la duplication a évité.
  - **Laisser la duplication non tracée** — écarté : elle dériverait en silence (deux
    doubles D1 à maintenir en parallèle).
- **Conséquences** : **double maintenance** temporaire des deux fakes (risque **faible** :
  périmètre test, motifs stables, fidélité D1 réelle déjà déléguée à `wrangler`, DT-016).
  Dette **explicitée et rattachable** ; à lever lors de la prochaine story touchant
  `testing/`. Notée aussi en suivi dans `exec-plan.md` §10 (Dette).

---

### [DT-029] Topologie dev locale front↔back — `apiBaseUrl='/api'` partout + proxy dev-server vers `wrangler dev` (fidélité same-origin)
- 2026-09-04 · `tech-lead` · Statut : **actée** · _Corrige US-BUG-002 ; raffine le volet **dev** de DT-021/DT-024 (same-origin). Ne modifie pas la cible de déploiement, déjà same-origin._
- **Contexte** : l'API monte tout sous `basePath('/api')` (`apps/api/src/app.ts`, DT-024). En **prod**, `environment.prod.ts` fixe `apiBaseUrl:'/api'` (same-origin, testé) → OK. En **dev**, `environment.ts` fixe `apiBaseUrl:''` → `AuthService` appelle `/auth/login` (nu) et reçoit **404** : la requête part sur l'origine du dev-server Angular (`nx serve web`, `@angular/build:dev-server`, port 4200) qui **répond** (SPA fallback / 404) mais **ne connaît pas** les routes API — d'où un 404 (et non un connection-refused). **Aucun proxy** n'était configuré (`apps/web/project.json` serve sans `proxyConfig`, aucun `proxy.conf.json`), et `wrangler dev` ne sert **que** le Worker (pas d'`[assets]`/`[site]` dans `wrangler.toml`) : le front et l'API sont donc sur **deux origines** en dev. Le simple passage `apiBaseUrl:'/api'` **ne suffit pas** : `/api/auth/login` continuerait de frapper le dev-server (4200) → 404.
- **Décision** :
  1. **Aligner `environment.ts` (dev) sur `apiBaseUrl:'/api'`** — la valeur devient identique à la prod ; `/api` est un chemin **absolu same-origin** (relatif à l'origine du front), fidèle à DT-021.
  2. **Ajouter un proxy dev-server** : `apps/web/proxy.conf.json` mappe `/api` → `http://127.0.0.1:8787` (cible `wrangler dev`, `nx run api:dev`), **sans réécriture de chemin** : `/api/auth/login` est transmis **tel quel** à `http://127.0.0.1:8787/api/auth/login` (le Worker porte déjà `basePath('/api')`). Câblé via `options.proxyConfig` sur le target `serve` de `apps/web/project.json`.
  3. **Topologie dev retenue (documentée)** : deux process — `nx run api:dev` (Worker `wrangler dev`, :8787) **et** `nx serve web` (front, :4200) ; le dev-server proxifie `/api/*` vers le Worker → **même origine perçue** par le navigateur, reproduisant la topologie same-origin de prod.
  4. **Mode de lancement dev en une commande — `pnpm dev` orchestre les deux process** : cette topologie à deux process simultanés est démarrée par une **commande unique `pnpm dev`** qui les lance **en parallèle**, **sans nouvelle dépendance** (pas de `concurrently`/`npm-run-all` — absents, et DT-002/DT-022 poussent à ne pas alourdir). Mécanisme = **target nx `nx:run-commands`** `web:serve-stack` (`parallel: true`, `commands: ["nx run api:dev", "nx run web:serve"]`, `continuous: true`), déclarée dans `apps/web/project.json` ; le **script racine `"dev"`** du `package.json` appelle `nx run web:serve-stack`. nx gère les deux process (streaming des logs, propagation du SIGINT à l'arrêt), reste **cross-plateforme** et **zéro dépendance**. Le prérequis « Worker up » (voir Conséquences) devient ainsi **automatique** ; démarrer les process séparément (deux terminaux) reste possible. Portée **dev-only**, aucun impact runtime/prod (n'entre pas dans le build, ne modifie ni `environment*.ts` ni le proxy). Tâche d'implémentation : **BUG002-T03** (exec-plan, LOT Correctifs de socle).
- **Anti-régression (non négociable)** : **jamais** de double préfixe `/api/api/…`. Le proxy **ne réécrit pas** le chemin et l'`apiBaseUrl` n'ajoute `/api` **qu'une fois** ; le Worker applique `basePath('/api')` **une fois**. La prod est **inchangée** (build via `fileReplacements` → `environment.prod.ts`, déjà `/api` ; le proxy est **dev-only**, ignoré au build).
- **Alternatives écartées** :
  - **`apiBaseUrl:'/api'` seul (sans proxy)** — écarté : ne route rien vers le Worker en dev, le 404 persiste.
  - **Servir le front depuis `wrangler dev` (assets Worker) pour une origine unique réelle** — écarté : sortirait le dev de la chaîne Angular dev-server (HMR, sourcemaps) et alourdirait `wrangler.toml` sans bénéfice pour ce correctif.
  - **Garder `apiBaseUrl:''` en dev et proxifier `/auth`,`/users`,… séparément** — écarté : divergence dev/prod (préfixe absent en dev) et énumération fragile des racines de routes.
  - **Orchestrer `pnpm dev` via `nx run-many -t dev,serve`** — écarté : `api` **possède aussi** un target `serve` (`@nx/js:node`), donc `run-many` sur les targets `dev`+`serve` lancerait **`api:serve` en plus** (process parasite). Le composite `run-commands` **énumère explicitement** les deux commandes voulues → pas de parasite. `concurrently`/`npm-run-all` également écartés (dépendances absentes, DT-002/DT-022).
- **Conséquences** : dev fidèle à la prod (un seul `apiBaseUrl`, une seule règle de proxy). **Prérequis d'usage** : le Worker (`nx run api:dev`) doit tourner pour que l'auth réponde en dev (sinon 502 du proxy, comportement attendu et diagnosticable — plus de 404 muet) ; `pnpm dev` (point 4) rend ce prérequis automatique en démarrant les deux process d'un coup. Les specs front qui asseraient l'URL nue (`/auth/login`, `/auth/register` dans `auth.service.spec.ts`) doivent être **mises à jour** vers `/api/…` (périmètre du developer, TDD). Port `8787` = défaut `wrangler dev` ; à ajuster dans `proxy.conf.json` si le port est surchargé localement.

### [DT-030] Police d'icônes Material auto-hébergée — Material Icons (classique) woff2 locale via le pipeline `@font-face` du thème (RGPD DT-006)
- 2026-09-04 · `tech-lead` · Statut : **actée** · _Corrige US-BUG-001 ; applique DT-006 (auto-hébergement, zéro CDN) et s'insère dans la couche de thème DT-026._
- **Contexte** : `<mat-icon>menu</mat-icon>` (`apps/web/src/app/app.html`) — et les autres `<mat-icon>` du référentiel (`edit`, `delete`) — rendent leur **ligature en texte littéral** (« menu » rogné en « M »). Cause : **aucune police d'icône** n'est chargée ; le pipeline `@font-face` (`apps/web/src/styles/theme/_typography.scss`, `$club-font-faces` → mixin `generate-font-faces` / `apply-font-faces`) ne déclare qu'Archivo / Archivo Narrow, et `index.html` ne charge **volontairement aucun CDN** de police (DT-006 : Google Fonts retiré car l'IP du visiteur partait hors UE).
- **Décision** :
  1. **Police retenue = Material Icons « classique »** (et non Material Symbols Outlined). Motif décisif : Angular Material utilise **par défaut** le font-set `.material-icons` avec la famille `'Material Icons'` → **aucun câblage TypeScript** (`MatIconRegistry` / `MAT_ICON_DEFAULT_OPTIONS`) requis, changement minimal. Empreinte faible (~128 kB woff2, sous-set) → compatible budget de bundle (DT-022) et free tier. Ligatures `menu`/`edit`/`delete` couvertes. Licence **Apache-2.0** (auto-hébergeable).
  2. **Auto-hébergement local, zéro CDN (DT-006)** : le binaire `.woff2` est **vendu** sous `apps/web/public/theme/fonts/material-icons/` (servi en statique par Cloudflare Pages, résidence UE), **exactement comme Archivo** (binaires committés, pas de dépendance runtime). **Aucune** requête `fonts.googleapis.com` / `fonts.gstatic.com`, aucun `<link>` tiers dans `index.html`.
  3. **Démarche d'obtention (offline/reproductible)** : récupérer le woff2 depuis une source **Apache-2.0 hors-ligne au build** (paquet npm `material-icons`/`@fontsource`/dépôt Google Material Icons), **extraire** le `.woff2` + la **LICENSE Apache-2.0** dans le dossier ci-dessus. **Ne pas** introduire de dépendance de production, **ne pas** charger la police au runtime depuis un CDN.
  4. **Insertion dans le pipeline du thème** : ajouter une entrée `@font-face` (famille `'Material Icons'`) dans `$club-font-faces` (`_typography.scss`) → réutilise `generate-font-faces`. La **règle CSS `.material-icons`** (font-family, ligatures `font-feature-settings:'liga'`, réglages de rendu) qu'attend `<mat-icon>` est posée dans un fichier dédié de la couche de thème (`apps/web/src/styles/theme/_icons.scss`, **une responsabilité par fichier**) et incluse depuis `styles.scss`.
- **Alternatives écartées** :
  - **Material Symbols Outlined** — écarté ici : famille/classe `.material-symbols-outlined` **non** défaut de `<mat-icon>` (exigerait un câblage `fontSet` global) et fonte variable plus lourde ; bénéfice nul pour les icônes utilisées.
  - **SVG icons (`MatIconRegistry.addSvgIcon`)** — écarté : refonte de tous les usages `<mat-icon>ligature</mat-icon>`, surdimensionné pour un correctif de socle.
  - **Charger la police via un CDN Google** — **interdit** par DT-006 (fuite d'IP hors UE).
- **Conséquences** : les `<mat-icon>` à ligature rendent leur glyphe, auto-hébergés et RGPD-conformes, via le pipeline existant. Périmètre du developer thème (fichiers `styles/theme/**` + `public/theme/fonts/**`), disjoint du correctif US-BUG-002. Le fichier `apps/web/public/theme/fonts/README.md` doit mentionner le binaire + sa licence (auto-hébergement DT-006). Léger ajout au poids servi (~128 kB, hors bundle JS — asset statique) ; surveiller le budget si Material Symbols est un jour préféré.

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
- **PO-T5 · Thématisation Angular Material** (cf. DT-010) : **RÉSOLU (2026-09-04) →
  DT-026** — la charte graphique durable du club est **inlinée dans DT-026** (palette,
  typo **Archivo** auto-hébergée woff2, grille, composants, tokens `:root`, mapping
  Material : thème **clair**, primary=noir/accent=or/warn=`--loss`, tokens = source
  unique). Remplace le thème par défaut `azure-blue` du Sprint 1 (A4). Reliquats non
  structurants (densité chiffrée, nom du thème, câblage M3 de l'accent) tranchés en
  THEME-T02 + gate.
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
