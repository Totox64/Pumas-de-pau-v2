# Plan d'exécution — Pumas-de-pau-v2

Plan d'exécution technique, propriété du `tech-lead`. Document **multi-sprints** :
le plan **actif** (Sprint 2) est en tête ; le plan du **Sprint 1** (LOT 0, US-001,
US-018, US-019) est **archivé** en fin de fichier (§ Archive), le détail complet
restant dans l'historique git. Traduit le [`sprint-plan.md`](sprint-plan.md) et le
[`backlog.md`](backlog.md) en un **plan dispatchable** (approche, tâches, developers
+ modèles, reviewers requis), en cohérence stricte avec les décisions durables
([`DT-001..026`](../decisions/decisions-techniques.md),
[`DF-001..005`](../decisions/decisions-fonctionnelles.md)) et le processus
([`process.md`](../team/process.md)).

---

# LOT « Correctifs de socle » — US-BUG-003 (bouton hamburger inerte hors mobile)

> Correctif de socle UI **comportemental** formalisé par le PO
> (`backlog.md` § « Correctifs de socle »). **Cause racine fournie par
> l'orchestrateur, non re-diagnostiquée ici.** Décision fonctionnelle tranchée par
> le stakeholder : le bouton menu doit **toujours** basculer la visibilité de la
> nav, **desktop inclus**, en **préservant** le comportement mobile (nav fermée par
> défaut en `over`, fermeture après clic sur un lien). Priorité **Should**
> (ergonomie visible, non bloquant). **Aucune décision technique durable** : le
> correctif est borné à la mécanique de signaux du shell — rien à consigner en DT
> (voir L3.6).

## L3.1 Approche technique tranchée

**Symptôme** : `sidenavOpened = isHandset() ? manualOpened() : true` force la nav
ouverte hors `handset` ⇒ `toggleSidenav()` (qui ne bascule que `manualOpened`) est
**ignoré sur desktop** ⇒ bouton inerte, nav toujours affichée.

**Mécanique retenue — `linkedSignal` (Angular 22, primitive stable v19+)** :

1. Remplacer le `signal(false)` figé de `manualOpened` par un
   **`linkedSignal(() => !this.isHandset())`** : signal **inscriptible** dont la
   valeur **par défaut** est calculée depuis `isHandset` — **ouvert par défaut sur
   desktop** (`!false = true`), **fermé par défaut sur mobile** (`!true = false`).
   `toggleSidenav()`/`closeSidenavOnHandset()` continuent d'y **écrire** (override
   utilisateur). Quand le **breakpoint change**, `linkedSignal` **réconcilie**
   automatiquement vers le nouveau défaut — exactement la « réconciliation au
   changement de breakpoint » demandée, **sans effet de bord manuel** ni
   `effect()` écrivant un signal (anti-pattern évité : pas d'écriture de signal
   dans un effect, pas de suivi manuel du `isHandset` précédent).
2. **`sidenavOpened` devient piloté par `manualOpened` sur TOUS les formats** :
   `computed(() => this.manualOpened())` (le ternaire `isHandset() ? … : true` qui
   forçait `true` disparaît). Le bouton est donc **opérant partout**.
3. **`sidenavMode` inchangé** : `computed(() => isHandset() ? 'over' : 'side')`.
   C'est bien la valeur `opened` qui devient pilotable, **pas le mode** (consigne
   respectée : responsive `over`/`side` conservé).
4. **`closeSidenavOnHandset()` inchangé** (referme via `manualOpened.set(false)` en
   `over`) : la fermeture-au-clic mobile reste fonctionnelle. Le template
   `app.html` est **a priori intact** (mêmes bindings `sidenavMode()`/
   `sidenavOpened()`, même `(click)="toggleSidenav()"`) — n'y toucher **que** si un
   ajustement de binding s'avère nécessaire.

**Non-régression couverte (TDD)** :
- **Mobile/handset** : défaut fermé, ouverture au clic menu, fermeture au clic lien
  (tests existants « sidenav responsive » **conservés/ajustés**).
- **Desktop** : le test « en mode side, **toujours ouvert** » (app.spec.ts L102-111)
  **change de sens** — il doit devenir « en mode `side`, **ouvert par défaut** mais
  **le clic menu le replie** (puis le rouvre) ». À **réécrire en place** (pas
  d'amendement).
- **Réconciliation de breakpoint** : ajouter un test qui, après un override manuel,
  vérifie le retour au défaut quand `isHandset` bascule (dans la mesure du
  `FakeBreakpointObserver` — sinon couvrir le défaut par format via deux `configureTestBed`).
- **Non-régression cercles** : la suite « navigation conditionnelle par cercle »
  (US-001) reste **verte inchangée**.

## L3.2 Découpage en tâches — fichiers **disjoints**

Convention de fichier d'avancement : `docs/sprint/progress/US-BUG-003-<task-id>.md`
(ici : `docs/sprint/progress/US-BUG-003-BUG003-T01.md`).

| Story | Task-id | Description | Fichiers cibles (garant developer) | Dépend de |
|-------|---------|-------------|------------------------------------|-----------|
| **US-BUG-003** | **BUG003-T01** | Rendre le hamburger opérant sur **tous les formats** (TDD) : `manualOpened` en `linkedSignal(() => !isHandset())`, `sidenavOpened = computed(() => manualOpened())` (retrait du forçage `true`), `sidenavMode` et `closeSidenavOnHandset()` inchangés ; **réécrire en place** le test desktop « toujours ouvert » → « ouvert par défaut mais repliable au clic », **ajouter** le cas réconciliation de breakpoint, **préserver** les cas mobile et la suite cercles. `app.html` retouché **uniquement si nécessaire**. Critère de fin : `nx test web` **100 % vert**, `nx lint web` vert. | `apps/web/src/app/app.ts`, `apps/web/src/app/app.spec.ts`, `apps/web/src/app/app.html` (si nécessaire) | — |

> **Disjonction** : tâche **unique**, aucun fichier partagé avec un autre LOT en
> cours. Périmètre strictement borné au **shell** (`app.ts`/`app.spec.ts`/`app.html`) ;
> **ne touche pas** `libs/shared-contracts`, ni la couche thème, ni la config dev
> (proxy/`project.json`). Un seul garant developer sur les trois fichiers du shell
> (fortement couplés : logique + test + template du même composant) → pas de
> découpe artificielle.

## L3.3 Developers — modèle imposé & parallélisme

**Règle** : Haiku **interdit** ; Sonnet = tâche standard bien cadrée ; Opus =
complexe/transverse/à fort risque.

| Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|:-------------:|:-----------:|-------------------------|
| **BUG003-T01** | **Sonnet** | **N/A** (tâche unique) | Correctif **borné à un seul composant** : substitution d'un `signal` par un `linkedSignal`, retrait d'un ternaire, ajustement de tests. **Approche déjà tranchée** ci-dessus (mécanique `linkedSignal`, mode responsive conservé). Aucune logique RGPD/sécurité/algorithme, aucun impact transverse. Un unique point de vigilance (réconciliation de breakpoint + réécriture du test desktop) reste **standard et bien cadré**, couvert par le gate code-quality. → **Sonnet suffit**, Opus non justifié. |

**Parallélisme** : **1 seul developer**, tâche unique, rien à paralléliser. Peut
tourner indépendamment des LOTs US-BUG-001/002 (fichiers disjoints) si ceux-ci ne
sont pas encore clôturés.

## L3.4 Reviewers requis (gate) — sélection délibérée

**B** = bloquant.

| Story | code-quality | architecture | documentation | Justification |
|-------|:---:|:---:|:---:|---------------|
| **US-BUG-003** | **B** | — | — | **code-quality B** = le correctif est **purement comportemental** (mécanique de signaux + qualité des tests). Le gate valide : bon usage de `linkedSignal` (pas d'écriture de signal dans un `effect`, pas de suivi manuel du breakpoint précédent), **retrait effectif** du forçage `true`, et surtout la **non-régression prouvée par les tests** (desktop repliable, mobile préservé, fermeture-au-clic, réconciliation de breakpoint, suite cercles verte). C'est l'axe déterminant. **architecture exclu** : aucun impact topologique, de contrat d'API, de dépendance ou de conformité RGPD — `linkedSignal` est une primitive Angular standard, aucune frontière de module bougée, aucune décision structurante. **documentation exclu** : **aucune feature livrée** (bug fix de socle) ; rien à écrire dans `docs/features/`. |

> **doc-writer NON requis** : US-BUG-003 est un **correctif** qui ne livre **aucune
> nouvelle feature** — cohérent avec le traitement d'US-BUG-001/002 (doc-writer
> exclu). Le comportement « hamburger opérant partout » sera reflété, si besoin, dans
> la doc de feature du shell par son garant lors d'une évolution ultérieure, pas ici.

> **Note à l'orchestrateur** : le rendu effectif (repli/réaffichage de la nav au clic
> sur desktop **et** mobile) est une **vérification fonctionnelle PO** à la
> livraison, complémentaire du gate code-quality.

## L3.5 Reprise sur coupure & clôture

- Fichier d'avancement jetable : `docs/sprint/progress/US-BUG-003-BUG003-T01.md`.
  **Relire avant de relancer** le developer (reprise depuis l'état, pas de zéro).
- **Clôture** (gate code-quality vert + PO accepte) : suppression de
  `docs/sprint/progress/US-BUG-003-BUG003-T01.md` **par le developer** (handoff
  orchestrateur → developer), **jamais** par l'orchestrateur.

## L3.6 Décision technique durable

**Aucune.** `linkedSignal` est une primitive Angular standard employée pour un
correctif d'UI borné : pas d'architecture, de techno ni de compromis durable à
consigner → **rien à écrire dans `decisions-techniques.md`**. (Si un developer
proposait néanmoins une décision durable dans son fichier d'avancement, le tech-lead
la consoliderait à la clôture.)

---

# LOT « Correctifs de socle » — US-BUG-002 & US-BUG-001 (plan actif)

> Plan des deux correctifs de socle formalisés par le PO (`backlog.md` § « Correctifs
> de socle »). **Diagnostic (cause racine) fourni par l'orchestrateur, non
> re-diagnostiqué ici.** Décisions techniques durables consignées :
> **[DT-029](../decisions/decisions-techniques.md#dt-029)** (topologie dev + proxy) et
> **[DT-030](../decisions/decisions-techniques.md#dt-030)** (police d'icônes
> auto-hébergée). Ce lot est **prioritaire** sur le reste du Sprint 2 : US-BUG-002 est
> **Must/bloquant** (aucune auth en dev), US-BUG-001 est **Should**.

## L0.1 Approche technique tranchée

### US-BUG-002 — 404 auth en dev (préfixe `/api`) → **DT-029**
Le fix « évident » (`environment.ts` → `apiBaseUrl:'/api'`) **seul est
insuffisant** : sans proxy, `/api/auth/login` frappe encore le dev-server Angular
(:4200) → 404. Topologie dev réelle : **deux origines** (front `nx serve web` :4200,
Worker `wrangler dev` :8787 ; `wrangler.toml` n'a pas d'`[assets]`/`[site]`, donc le
Worker ne sert **que** l'API). **Correctif retenu = option (b)** :
1. `environment.ts` → `apiBaseUrl:'/api'` (aligné prod, `/api` = chemin absolu
   same-origin).
2. **`apps/web/proxy.conf.json`** (nouveau) : `/api` → `http://127.0.0.1:8787`,
   **sans réécriture** (le Worker porte déjà `basePath('/api')`) → **jamais** de
   double `/api/api/…`.
3. Câblage `options.proxyConfig` sur le target `serve` de `apps/web/project.json`.
4. Mise à jour des specs qui asseraient l'URL nue (`auth.service.spec.ts` :
   `/auth/login`, `/auth/register` → `/api/…`).
5. **Réalignement mécanique des specs consommant `API_BASE_URL`** : la bascule
   `apiBaseUrl:'/api'` est consommée par le **token partagé `API_BASE_URL`**, donc
   **aussi** par `ReferentielService` (code US-002 présent dans l'arbre de travail)
   et les guards/routes. Les **vrais** appels deviennent correctement `/api/…`
   (US-002 portait le **même 404 latent en dev**, corrigé au passage) ; seules **les
   specs** attendent encore les URLs nues → il faut préfixer par `/api` les
   `expectOne('/…')`. **Réalignement mécanique, pas un bug applicatif.**
6. **Commande unique `pnpm dev`** (mode de lancement dev de DT-029) : la topologie
   dev à deux process (Worker :8787 + front+proxy :4200) est démarrée d'un coup par
   `pnpm dev` → target nx `nx:run-commands` **`web:serve-stack`** (`parallel:true`,
   `continuous:true`, `commands:["nx run api:dev","nx run web:serve"]`) dans
   `apps/web/project.json`, appelé par le script racine `"dev": "nx run web:serve-stack"`
   du `package.json`. **Sans nouvelle dépendance** (`concurrently`/`npm-run-all`
   écartés — absents, DT-002/DT-022 ; `nx run-many` écarté — `api` a aussi un target
   `serve` → process parasite `api:serve`). **Dev-only, aucun impact runtime/prod.**

**Non-régression prod** : build via `fileReplacements` → `environment.prod.ts`
(déjà `/api`), proxy **dev-only** ignoré au build. Détail et alternatives : DT-029.

### US-BUG-001 — icônes Material absentes → **DT-030**
`<mat-icon>` rend la ligature en texte (« M ») faute de police d'icône. **Police
retenue = Material Icons « classique »** (famille `'Material Icons'`, classe
`.material-icons`) : c'est le **font-set par défaut** d'Angular Material → **zéro
câblage TS**, empreinte ~128 kB, ligatures `menu`/`edit`/`delete` couvertes,
licence Apache-2.0. **Auto-hébergée woff2 locale** sous
`apps/web/public/theme/fonts/material-icons/` (comme Archivo, binaire committé,
**zéro CDN** — RGPD DT-006). Insertion via le **pipeline `@font-face` existant** :
entrée dans `$club-font-faces` (`_typography.scss`) + règle CSS `.material-icons`
dans un fichier dédié `apps/web/src/styles/theme/_icons.scss`, incluse par
`styles.scss`. Démarche d'obtention offline/reproductible et alternatives : DT-030.

## L0.2 Découpage en tâches — fichiers **disjoints**

Convention : `docs/sprint/progress/<story-id>-<task-id>.md`.

| Story | Task-id | Description | Fichiers cibles (garant developer) | Dépend de |
|-------|---------|-------------|------------------------------------|-----------|
| **US-BUG-002** | **BUG002-T01** | Fix 404 auth dev (DT-029) : `apiBaseUrl:'/api'` + proxy dev + câblage serve + maj specs URL | `apps/web/src/environments/environment.ts`, `apps/web/proxy.conf.json` (nouveau), `apps/web/project.json`, `apps/web/src/app/core/auth/auth.service.spec.ts` | — |
| **US-BUG-002** | **BUG002-T02** | **Réalignement mécanique des specs** consommant `API_BASE_URL` (effet de bord DT-029) : préfixer par `/api` toutes les URLs attendues (`expectOne('/categories'|'/teams'|'/players'|'/auth/me'|…)` → `/api/…`). **Aucune logique, aucun code applicatif touché** — specs uniquement. Critère de fin : `nx test web` **100 % vert** (104/104 attendus). | `apps/web/src/app/app.routes.spec.ts`, `apps/web/src/app/core/referentiel/referentiel.service.spec.ts`, `apps/web/src/app/pages/referentiel/categories/categories.spec.ts`, `apps/web/src/app/pages/referentiel/players/players.spec.ts`, `apps/web/src/app/pages/referentiel/effectif/effectif.spec.ts`, `apps/web/src/app/pages/referentiel/teams/teams.spec.ts` | **BUG002-T01** (la bascule `apiBaseUrl:'/api'` doit être en place) |
| **US-BUG-002** | **BUG002-T03** | **Commande `pnpm dev`** (mode de lancement dev DT-029) : ajouter le target nx `web:serve-stack` (`nx:run-commands`, `parallel:true`, `continuous:true`, `commands:["nx run api:dev","nx run web:serve"]`) dans `apps/web/project.json` ; ajouter le script racine `"dev": "nx run web:serve-stack"` dans `package.json`. **Dev-only, zéro dépendance, aucun impact runtime/prod.** Critère de fin : `pnpm dev` démarre les deux process ; `nx lint web`/`nx build web` inchangés. | `package.json` (racine), `apps/web/project.json` | **BUG002-T01** (partage `apps/web/project.json` — pas de parallèle avec T01) |
| **US-BUG-001** | **BUG001-T01** | Fix icônes Material (DT-030) : woff2 Material Icons auto-hébergée + `@font-face` via pipeline + règle `.material-icons` | `apps/web/src/styles/theme/_typography.scss`, `apps/web/src/styles/theme/_icons.scss` (nouveau), `apps/web/src/styles.scss`, `apps/web/public/theme/fonts/material-icons/**` (nouveau : woff2 + LICENSE), `apps/web/public/theme/fonts/README.md` | — |

> **Disjonction vérifiée** : BUG002-T01 = config front (`environments/`, `proxy.conf.json`,
> `project.json`) + 1 spec auth. BUG002-T02 = **exactement 6 fichiers de specs**
> référentiel/routes, **rien d'autre** — aucun recouvrement avec T01 (`environments/`,
> `proxy.conf.json`, `project.json`, `auth.service.spec.ts`) ni avec T03
> (`package.json` racine, `apps/web/project.json`). BUG002-T03 = 1 target nx +
> 1 script racine → **partage `apps/web/project.json` avec BUG002-T01** (donc **NON
> parallèle avec T01** ; disjoint de T02). BUG001-T01 = couche de thème
> (`styles/theme/**`, `styles.scss`) + assets police (`public/theme/fonts/**`). La
> police BUG001-T01 est vendue en binaire, **pas ajoutée en dépendance** (cf. DT-030) ;
> `package.json` racine n'est touché **que** par T03 (script `"dev"`). Cohérence
> garant thème : BUG001-T01 reste dans le périmètre `styles/theme/**` +
> `public/theme/fonts/**` (mêmes fichiers que THEME-T01/T02), point d'insertion =
> le pipeline `_typography.scss`.
>
> **Note garant BUG002-T02** : ces 6 fichiers de specs relèvent nominalement du
> périmètre **US-002-FRONT** (code non commité). Ici on n'y touche **que le
> réalignement d'URL** imposé par DT-029 ; le developer reste strictement borné à
> cette substitution mécanique et ne modifie **aucune logique de test** ni le code
> référentiel. **Note garant BUG002-T03** : `package.json` racine n'avait pas de
> garant actif → le developer en devient garant. **Recommandation** : confier T03 au
> **même developer que T01** (déjà garant de `apps/web/project.json`), ou le séquencer
> **après** T01 ; T02 ‖ T03 reste possible une fois T01 en place.

## L0.3 Developers — modèles imposés & parallélisme

**Règle** : Haiku **interdit** ; Sonnet = tâche standard bien cadrée ; Opus =
complexe/transverse/à fort risque.

| Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|:-------------:|:-----------:|-------------------------|
| **BUG002-T01** | **Sonnet** | **Oui** (‖ BUG001-T01 — fichiers disjoints) | Correctif **borné** : bascule d'une constante + 1 fichier proxy + câblage + maj mécanique de specs. **Décision d'archi déjà tranchée (DT-029)** ; aucune logique sensible (ni RGPD, ni sécurité, ni algorithme). Vigilance non-régression (double `/api`) couverte par le gate architecture. → Sonnet. |
| **BUG002-T02** | **Sonnet** | **Oui** (‖ BUG002-T03 — fichiers disjoints ; **après** BUG002-T01) | **Substitution mécanique** d'URLs dans 6 fichiers de specs, **sans logique** (ni RGPD, ni sécurité, ni algorithme). Bien cadré, prouvé par `nx test web` vert. Haiku interdit → Sonnet. |
| **BUG002-T03** | **Sonnet** | **Non vs T01** (partage `apps/web/project.json`) ; **Oui vs T02** | **Config d'outillage bornée** : 1 target nx + 1 script racine, **dev-only, zéro dépendance**, décision d'archi déjà tranchée (DT-029). Aucune logique applicative → Sonnet. |
| **BUG001-T01** | **Sonnet** | **Oui** (‖ BUG002-T01 — fichiers disjoints) | Suit le **pattern Archivo existant** : vendre un woff2 + 1 entrée `@font-face` + 1 règle CSS. **Décision déjà tranchée (DT-030)** ; pas de logique applicative. Point de vigilance = conformité RGPD (auto-hébergement, zéro CDN) couverte par le gate architecture. → Sonnet. |

**Parallélisme** : **2 developers simultanés** en première vague (BUG002-T01 **Sonnet**
‖ BUG001-T01 **Sonnet**), zones de fichiers disjointes, **aucun état partagé** (ni
`libs/shared-contracts`, ni fichier de thème commun aux deux). **BUG002-T02** et
**BUG002-T03** viennent **après BUG002-T01** (dépendance à la bascule `apiBaseUrl:'/api'`
en place) : T02 ‖ T03 possibles entre eux (fichiers disjoints), mais **T03 n'est pas
parallèle à T01** (partage `apps/web/project.json`) — d'où la recommandation de
confier T03 au même developer que T01, ou de le séquencer après.

## L0.4 Reviewers requis (gates) — sélection délibérée

**B** = bloquant. `doc-writer` **non requis** : ces correctifs de socle ne livrent
**pas de nouvelle feature** (`docs/features/`) ; la note d'auto-hébergement va dans
`public/theme/fonts/README.md` (garant = developer), la topologie dev est consignée
en DT (garant = tech-lead).

| Story | code-quality | architecture | documentation | Justification |
|-------|:---:|:---:|:---:|---------------|
| **US-BUG-002** | — | **B** | — | **architecture B** = le cœur du correctif est **topologique** (proxy dev, fidélité same-origin DT-021/DT-024/DT-029) et **à risque de non-régression prod** (interdiction du double préfixe `/api/api`). C'est l'axe déterminant → gate archi. Le reviewer architecture valide **l'ensemble T01+T02+T03 en une passe** : non-régression `/api`/pas de double `/api/api`, cohérence de l'`apiBaseUrl` unique consommé partout (dont les 6 specs de T02), et pour T03 le lancement effectif des **deux** process du prérequis DT-029 (dev-only, zéro dépendance). **code-quality exclu** : pas de logique (config + maj mécanique de specs), la correction est prouvée par les tests mis à jour ; gain marginal. **documentation exclu** : aucune feature ; topologie dev et mode de lancement `pnpm dev` déjà gravés en DT-029. |
| **US-BUG-001** | — | **B** | — | **architecture B** = **conformité RGPD DT-006** (police **auto-hébergée**, **zéro CDN** Google, résidence UE) + insertion correcte dans le **pipeline `@font-face`** du thème DT-026 + interdiction des défauts Material (§G DT-026) : contrôle de compliance/structure, cohérent avec le gate archi retenu pour THEME. **code-quality exclu** : SCSS/CSS mécanique sans logique, pattern verrouillé (Archivo) → gain marginal. **documentation exclu** : pas de feature ; la note licence/auto-hébergement dans le README fonts est validée dans le même gate archi (compliance DT-006). |

> **Note à l'orchestrateur** : le rendu visuel effectif (glyphe hamburger affiché,
> plus de « M ») et le parcours d'auth en dev (register/login sans 404) sont des
> **vérifications fonctionnelles PO** à la livraison, complémentaires des gates
> archi ci-dessus.

## L0.5 Reprise sur coupure & clôture

- Fichiers d'avancement jetables : `docs/sprint/progress/US-BUG-002-BUG002-T01.md`,
  `docs/sprint/progress/US-BUG-002-BUG002-T02.md`,
  `docs/sprint/progress/US-BUG-002-BUG002-T03.md`,
  `docs/sprint/progress/US-BUG-001-BUG001-T01.md`. **Relire avant de relancer** un
  developer (reprise depuis l'état, pas de zéro).
- **Clôture** (gates verts + PO accepte) : suppression des `progress/US-BUG-00*-*`
  **par le developer** (handoff orchestrateur → developer), pas par l'orchestrateur.
  Le tech-lead **consolide** en DT toute décision technique proposée par les
  developers dans leurs fichiers d'avancement (DT-029/DT-030 déjà posées).

---

# SPRINT 2 « Référentiel & identité visuelle » — plan actif

> **État du dépôt** : **socle vivant en place** (fin S1). Monorepo Nx+pnpm,
> `apps/web` (Angular + Material **3** + PWA), `apps/api` (Worker Hono unique,
> `basePath('/api')`, D1/KV/R2), `libs/shared-contracts`, Terraform Cloudflare
> (sandbox, same-origin DT-024), CI/CD, US-001 déployée en ligne. **On ne repart
> pas de zéro** : ce plan référence explicitement les patterns et frontières déjà
> posés (voir §2).

> **Portée** : **engagé** = habilitant **THEME** (thème club) + **US-002**
> (référentiel) portant le **volet mineurs d'US-010** (projection RGPD). **Stretch
> délestable** = **US-017** (admin comptes & rôles) et **US-003** (vitrine v2). Le
> `doc-writer` s'exécute **systématiquement** pour toute story livrant une feature
> (hors sélection de gates).

---

## 1. Approche technique & ordre de bataille

### 1.1 Principe directeur

Deux pistes **découplées démarrent immédiatement, en parallèle** :

- **Piste métier (chemin critique)** — **US-002-BACK** : CRUD référentiel +
  **projection RGPD mineurs côté API**. **Aucune dépendance à la charte** → part
  tout de suite, fige le **contrat d'API** que consommeront les fronts.
- **Piste identité visuelle** — **THEME-T01** : **préparation technique** du thème
  (architecture des tokens, points d'injection, pipeline de police auto-hébergée)
  **sans aucune valeur concrète** (placeholders). Se construit **pendant** que le
  stakeholder produit la charte hors-bande.

Les deux convergent ensuite sur les **fronts** (US-002-FRONT, puis stretch
US-017/US-003), qui **dépendent** à la fois du **contrat d'API** et du **thème
club appliqué** (THEME-T02, qui attend la charte).

> **Anti-rework (R2)** : tout écran livré ce sprint est bâti **sur les tokens du
> thème** (`--mat-sys-*` / variables de thème), **jamais** sur des couleurs/typos
> en dur. THEME-T01 pose ces tokens **avant** les écrans pour éviter d'habiller
> après coup.

### 1.2 Ordre de bataille

```
[CHARTE GRAPHIQUE]  ── input design EXTERNE (hors-bande, stakeholder)
   produite EN PARALLÈLE                       │ dépendance entrante
        │                                      ▼
        │                         THEME-T02 (branchement charte → tokens + application écrans)
        │                                      │ conditionne les FRONTS
   ═════╪══ EN PARALLÈLE, sans dépendance charte ═══════════════════════════
        │
   ┌────┴─────────────────────┐        ┌──────────────────────────────────┐
   │ THEME-T01                │        │ US-002-BACK  (chemin critique)     │
   │ prépa tokens/points      │        │ CRUD référentiel + projection RGPD │
   │ d'injection/police (SANS │        │ mineurs (US-010) + contrat d'API   │
   │ valeurs — placeholders)  │        └──────────────┬───────────────────┘
   └──────────────────────────┘                       │ bloque US-002-FRONT (contrat)
        │ (T01 + T02)                                  │
        ▼                                              ▼
   ┌───────────────────────────────────────────────────────────────────┐
   │ US-002-FRONT (écrans bureau-admin référentiel)                      │
   │ US-017 admin comptes & rôles   [stretch]                            │
   │ US-003 vitrine v2              [stretch]                            │
   └───────────────────────────────────────────────────────────────────┘
```

**Chemin critique** : `US-002-BACK → (THEME-T02 après charte) → US-002-FRONT`.
Tout retard sur la charte consomme d'abord le stretch (US-017, puis US-003).

### 1.3 Ce qui est faisable AVANT la charte (réponse à O3 du sprint-plan)

| Faisable sans la charte (démarre de suite) | Nécessite la charte (bloqué en application) |
|--------------------------------------------|---------------------------------------------|
| **US-002-BACK** (tout) | **THEME-T02** (valeurs palette/typo/logo → écrans) |
| **THEME-T01** (architecture des tokens, points d'injection, pipeline police auto-hébergée, refactor `styles.scss` en couche de thème, **placeholders marqués**) | **US-002-FRONT** (habillage final ; sa *logique* peut se construire sur les tokens, mais le rendu conforme attend T02) |
| **US-002-FRONT** (échafaudage/logique sur tokens, en anticipation) | **US-017-FRONT**, **US-003-FRONT** (habillage) |
| **US-003-BACK**, **US-017-BACK** (aucune dépendance charte) | — |

---

## 2. Structure, patterns & frontières (existant — à réutiliser, pas à refonder)

### 2.1 Frontières de modules (DT-013, en place)

`apps/web` (SPA Angular+Material3+PWA) ↔ `apps/api` (Worker Hono unique) **ne
partagent que via** `libs/shared-contracts`. Persistance : **D1** (relationnel, UE),
**KV** (sessions), **R2** (médias). Migrations D1 **additives numérotées**, jouées
par **wrangler/CI** (jamais Terraform — DT-003).

### 2.2 Points d'ancrage concrets du code existant

| Besoin S2 | Où s'ancrer (existant) | Convention |
|-----------|------------------------|------------|
| Contrat d'API US-002 | `libs/shared-contracts/src/lib/` (+ barrel `index.ts`) | nouveau fichier `referentiel.ts`, sur le modèle de `auth.ts` (DTO, types, codes d'erreur, gardes de type) |
| Schéma D1 US-002 | `migrations/` (`0002_auth.sql`) | nouvelle migration **`0003_referentiel.sql`**, DDL **additif** |
| Endpoints US-002 | `apps/api/src/routes/` (`users.ts`, `auth.ts`) | nouveau(x) router(s) `routes/referentiel.*`, montés dans `app.ts` (`app.route('/', …)` sous `basePath('/api')`) |
| Autorisation | `apps/api/src/middleware/auth.ts` → `requireCircle('bureau-admin')` | **réutilisé tel quel** (DT-006) — le front ne fait jamais foi |
| Accès données | `apps/api/src/auth/users.ts` (`UserRepository`, `toUserDto`) | même pattern **repository + `toDto`** pour catégories/équipes/joueurs |
| Réponses/erreurs | `apps/api/src/http/responses.ts` (`error(c, status, code, msg)`) | réutilisé |
| Tests back | Vitest via `app.request(path, init, env)`, bindings mockés (DT-016) | réutilisé ; TDD strict sur la projection RGPD |
| Thème front | `apps/web/src/styles.scss` (**Material 3** `mat.theme()`, police **système** — pas de webfont tierce, DT-006) | **refactor** en couche de thème dédiée (voir §3 THEME) |
| Routing/gardes front | `apps/web/src/app/app.routes.ts`, `core/auth/circle.guard.ts` | réutilisés pour les nouveaux écrans bureau-admin |

### 2.3 Exigences transverses de DoD (toute tâche livrant UI/API — sprint-plan §7)

Mobile-first/PWA (DT-009) · **UI sur tokens du thème club** (DT-010/DT-026, **plus**
le défaut `azure-blue`) · **cloisonnement 4 cercles côté API** + données UE (DT-006)
· **zéro donnée personnelle de mineur servie au `public`** (US-010, projection
serveur, testée) · **RGPD droits des personnes = process manuel bureau documenté**
(DF-004, à **mentionner** dans la doc de feature) · zéro coût récurrent, **escalade
avant tout dépassement free tier** (DT-002).

---

## 3. Contrat d'API US-002 + volet mineurs US-010 (le cœur du sprint)

> Le contrat est **fixé ici** (R5) et **publié dans `libs/shared-contracts`** par
> US-002-BACK **avant** que le front s'y branche. Ce qui suit est la **cible
> normative** ; les noms exacts de champs/routes sont ajustables par le developer
> tant que la **sémantique** (protection mineurs, effectif sans re-saisie) est
> tenue et validée en gate architecture + PO.

### 3.1 Modèle de données (D1 — `0003_referentiel.sql`, additif)

- **categories** : `id` (UUID), `name`, `created_at`, `updated_at`.
- **teams** : `id`, `category_id` (FK → categories), `name`, `created_at`,
  `updated_at`.
- **players** : `id`, identité + **données personnelles** (dont **date de
  naissance**, elle-même donnée personnelle), `created_at`, `updated_at`. Le
  **statut mineur** est **dérivé de la date de naissance** au moment de la lecture
  (âge < 18 ans) — pas un booléen figé qui dériverait dans le temps.
- **rattachement joueur ↔ équipe** : appartenance matérialisée (table de liaison
  `player_team` **ou** FK `team_id` sur `players`). **Décision de conception
  laissée au developer** : le plus simple qui satisfait « le joueur apparaît dans
  l'effectif **sans re-saisie** » (CA2). Recommandation : table de liaison si l'on
  veut préparer le roster multi-équipes (US-008), sinon FK simple — **ne pas
  sur-concevoir** (YAGNI).

### 3.2 Endpoints

**Écriture/lecture protégées `bureau-admin`** (`requireCircle('bureau-admin')`) :

- `GET|POST /api/categories`, `GET|PUT|DELETE /api/categories/:id`
- `GET|POST /api/teams`, `GET|PUT|DELETE /api/teams/:id`
- `GET|POST /api/players`, `GET|PUT|DELETE /api/players/:id`
- rattachement : `PUT /api/players/:id/team` (ou `POST /api/teams/:id/players`)
- effectif : `GET /api/teams/:id/effectif` (roster complet, rôles autorisés)

**Lecture publique projetée** (démontre le volet mineurs, alimente la vitrine
US-003) :

- `GET /api/public/teams`, `GET /api/public/teams/:id/effectif` — **projection
  RGPD appliquée** (voir §3.3). C'est la surface qui rend la **démonstration
  RGPD testable** (sprint-plan démo #2 : « depuis un accès `public`, aucune donnée
  personnelle de mineur »).

### 3.3 Règle de projection mineurs (US-010 / DT-006 — côté API, jamais front-only)

- **Fonction de projection serveur unique** appliquée à **toute** lecture, en
  fonction du **cercle du demandeur** : `projectForCircle(entity, circle)`.
- **Pour le cercle `public`** : **aucune donnée personnelle d'un joueur mineur**
  n'est émise. La **classification « donnée personnelle »** (quels champs) et la
  **politique exacte** (omission du joueur mineur vs. redaction de ses champs
  personnels ; sort des **majeurs** en public) sont **à figer par US-002-BACK et
  validées par le gate architecture + le PO** — c'est une **décision RGPD à
  conséquence**, pas un détail d'implémentation. Le principe non négociable :
  **rien de personnel sur un mineur ne franchit l'API vers `public`**.
- **Test serveur dédié obligatoire** (TDD) : une requête `public` sur un effectif
  contenant un mineur **ne contient aucune donnée personnelle** de ce mineur.
- **DTO** : `shared-contracts` distingue la **représentation interne complète**
  (`PlayerDto`, rôles autorisés) de la **représentation publique projetée**
  (`PublicPlayerDto` / effectif public), avec un `isMinor: boolean` exposé.

---

## 4. Habilitant « thème club » (THEME) — structure + valeurs (DT-026)

> **CHARTE INTÉGRÉE (2026-09-04)** : la charte graphique durable est **entièrement
> consignée dans [DT-026](../decisions/decisions-techniques.md#dt-026)** (palette, typo Archivo/Archivo
> Narrow, échelle, grille, composants, tokens `:root`, mapping Material) — **c'est la
> source de vérité du design** (aucun fichier externe). **THEME-T01** pose la
> structure (couche de thème + pipeline police) ; **THEME-T02** branche les **valeurs
> de DT-026** et les assets binaires. Les entrées C1–C5 du §8 sont **résolues**
> (voir §8). **Rien n'est inventé** : toutes les valeurs viennent de DT-026.

### 4.1 Décisions de structure (sans valeurs)

- **Baseline = Material 3** (**conservé**) : le socle utilise déjà `mat.theme()`
  (M3). On **branche la charte dans la structure M3 existante**, on ne réécrit pas
  le système de thème. **Mapping acté** ([DT-026](../decisions/decisions-techniques.md#dt-026) §I) : **primary = noir
  `#0E0E0E`**, **accent = or `#C5B358`**, **warn = `--loss` `#B23B3B`** ; on
  **surcharge les tokens Material** (pas de réécriture des composants), typo Material
  sur `--font-sans`. Le vocabulaire « primary/accent/warn » est M2 ; en M3 l'accent
  se câble sur `secondary`/`tertiary` (rôle exact **à confirmer en THEME-T02 + gate**,
  hex inchangés). **Interdiction des couleurs par défaut d'Angular Material**
  ([DT-026](../decisions/decisions-techniques.md#dt-026) §G/§I).
- **Couche de thème dédiée** : extraire la thématisation de `styles.scss` vers une
  couche isolée (ex. `apps/web/src/styles/theme/` : `_palette.scss`, `_typography.scss`,
  `_tokens.scss`, `_theme.scss`), **une responsabilité par fichier**. `styles.scss`
  se contente d'`@use` la couche. Les écrans consomment **exclusivement** les
  variables système (`--mat-sys-*`) et les tokens exposés — **jamais** de valeur
  en dur.
- **Valeurs = DT-026 (plus de placeholders de valeurs)** : les valeurs concrètes
  (hex, échelle, rayons, ombres, focus) sont **actées dans [DT-026](../decisions/decisions-techniques.md#dt-026) §H**
  (bloc `:root`). THEME-T01 **structure** ces tokens dans la couche de thème ;
  THEME-T02 branche le mapping Material + assets. Seuls restent en attente les
  **assets binaires** (police woff2, logo).
- **Typographie = auto-hébergée obligatoire (RGPD, DT-006)** : polices actées
  ([DT-026](../decisions/decisions-techniques.md#dt-026) §C) = **Archivo** (`--font-sans`, graisses 400/500/600/700) et **Archivo
  Narrow** (`--font-label`, **capitales uniquement**), **auto-hébergées en woff2**
  avec **`font-display: swap`**, **AUCUN CDN tiers** (pas de `<link>` Google Fonts).
  THEME-T01 pose le **pipeline d'auto-hébergement** (emplacement des fichiers woff2,
  `@font-face`, `font-display`) ; THEME-T02 y branche les fichiers Archivo réels.
- **Logo & assets** : points d'usage [DT-026](../decisions/decisions-techniques.md#dt-026) §E « Navigation publique » (logotype
  « PUMAS » Narrow 700 or sur barre `--black`) + contrainte §G (jamais logo clair sur
  fond clair → plaque `--black` ou mark foncé). THEME-T01 structure les emplacements
  (app-bar, favicon, manifest PWA) ; les **fichiers réels** viennent du stakeholder.
- **Clair/sombre** : **thème CLAIR uniquement** (acté — [DT-026](../decisions/decisions-techniques.md#dt-026) §I). **Pas de dark
  mode** ce sprint.
- **Densité Material / nom du thème SCSS** : **non spécifiés par la charte** →
  **points à confirmer** en THEME-T01/T02 + gate (défaut densité socle `0` ; nom à
  choisir). Non structurants.

### 4.2 Tâches THEME

| Task-id | Description | Fichiers cibles | Dépend de | Critère de fin |
|---------|-------------|-----------------|-----------|----------------|
| **THEME-T01** | **Préparation technique (sans charte)** : refactor de `styles.scss` en couche de thème isolée ; définition de l'**architecture des tokens** (palette/typo/densité) et des **points d'injection** ; **pipeline de police auto-hébergée** (`@font-face`, RGPD DT-006) ; **placeholders explicitement marqués** « À FOURNIR (charte) » ; règle « écrans sur tokens, jamais de valeur en dur ». Aucune valeur concrète. | `apps/web/src/styles.scss`, `apps/web/src/styles/theme/*` (nouveau), assets police/logo placeholder | — (part de suite, ‖ charte & US-002-BACK) | Build front vert ; `mat.theme()` alimenté par la couche de tokens ; app rendue avec placeholders (hérités socle) ; **zéro webfont tierce** ; doc de structure + liste des valeurs charte attendues. |
| **THEME-T02** | **Branchement du thème** : injecter le mapping Material + tokens de DT-026 (§H/§I) et les assets binaires (police/logo) dans la couche de T01 ; **appliquer** le thème aux écrans existants (login/register/home/espaces) **et** aux écrans US-002-FRONT ; poser le nom de thème ; traiter clair/sombre si la charte le demande. | mêmes fichiers que T01 + assets réels police/logo | **THEME-T01** + valeurs [DT-026](../decisions/decisions-techniques.md#dt-026) + assets binaires (police woff2 + logo) | Écrans rendus au thème club (démo #3 : plus le défaut `azure-blue`) ; police auto-hébergée réelle ; conforme charte ; responsive/PWA préservés. |

---

## 5. Découpage en tâches — récapitulatif & dépendances

Convention : story-id ∈ {`THEME`, `US002`, `US017`, `US003`} ; fichier d'avancement
jetable = `docs/sprint/progress/<story-id>-<task-id>.md`.

| Story | Task-id | Description courte | Fichiers cibles | Dépend de |
|-------|---------|--------------------|-----------------|-----------|
| THEME | **THEME-T01** | Structure des tokens + pipeline police (placeholders, sans charte) | `apps/web/src/styles/**` | — |
| THEME | **THEME-T02** | Branchement charte + application écrans | `apps/web/src/styles/**` + écrans | THEME-T01 + **charte** |
| US-002 | **US002-BACK** | Schéma D1 `0003` + contrat `shared-contracts` + CRUD `bureau-admin` + **projection RGPD mineurs** + lecture publique projetée + tests TDD | `migrations/0003_referentiel.sql`, `libs/shared-contracts/src/lib/referentiel.ts` (+ barrel), `apps/api/src/routes/referentiel.*`, `apps/api/src/referentiel/*` (repos), `apps/api/src/app.ts` | — (chemin critique) |
| US-002 | **US002-FRONT** | Écrans bureau-admin : CRUD catégories/équipes/joueurs, rattachement, vue effectif ; mobile-first ; **sur tokens du thème** | `apps/web/src/app/pages/referentiel/**`, `apps/web/src/app/app.routes.ts`, service HTTP | **US002-BACK** (contrat) + **THEME** (tokens ; rendu conforme après T02) |
| US-017 *(stretch)* | **US017-BACK** | **Ajout `GET /api/users` (liste comptes+rôles, `bureau-admin`)** — n'existe pas encore ; complète `PUT /users/:id/role` | `apps/api/src/routes/users.ts` (+ spec), `apps/api/src/auth/users.ts`, `libs/shared-contracts` (DTO liste) | — |
| US-017 *(stretch)* | **US017-FRONT** | Écran admin comptes & rôles (liste + changement de rôle) ; garde `bureau-admin` | `apps/web/src/app/pages/admin-comptes/**`, `app.routes.ts` | **US017-BACK** + **THEME** + patterns US-002-FRONT |
| US-003 *(stretch)* | **US003-BACK** | Schéma D1 contenu vitrine + endpoints **publics runtime** (DT-007), **zéro donnée perso**, réutilise la projection | `migrations/0004_vitrine.sql`, `apps/api/src/routes/vitrine.*`, `shared-contracts` | — (mais **E2/DT-014** avant démarrage) |
| US-003 *(stretch)* | **US003-FRONT** | Pages vitrine publiques responsive, reprise contenus v1, PWA, **thème club** | `apps/web/src/app/pages/vitrine/**` | **US003-BACK** + **THEME** + **E2/DT-014** |

> **Correction de périmètre US-017 (à acter par l'orchestrateur)** : le backlog
> et le sprint-plan supposent « back déjà livré (S1) → coût front only ». **Constat
> code** : seul `PUT /users/:id/role` existe ; **lister les comptes (CA1) exige un
> nouvel endpoint `GET /api/users`** (liste + rôles, réservé `bureau-admin`).
> US-017 n'est donc **pas** strictement front-only → j'ajoute **US017-BACK**
> (petite tâche). Point signalé à l'orchestrateur.

---

## 5bis. Dette technique US-002 (findings des gates) — tâche de résorption

Deux findings de dette remontés par les gates d'US-002 ont été tranchés (voir
[`DT-027`](../decisions/decisions-techniques.md#dt-027) et
[`DT-028`](../decisions/decisions-techniques.md#dt-028)).

- **F2 — helper d'erreur dupliqué → UNIFIER maintenant** (DT-027). Une **tâche
  dispatchable** est ajoutée ci-dessous.
- **F3 — fake D1 de test dupliqué → dette tracée, PAS de résorption ce sprint**
  (DT-028). Reportée à une future story touchant `testing/` ; suivi en §10.

### Tâche (dette F2)

| Story | Task-id | Description | Fichiers cibles (garant developer) | Dépend de |
|-------|---------|-------------|------------------------------------|-----------|
| US002-TD | **US002-TD-T01** | **Unifier l'enveloppe d'erreur d'API** (DT-027) : rendre `ErrorResponse` **générique** et la reloger dans un module neutre `errors.ts` (ré-exporté par le barrel sous le même nom) ; rendre `error()` **générique** ; **supprimer le clone local `fail()`** et rebrancher ses appels sur `error()`. Remplacement mécanique, signature `(c, status, code, message)` inchangée, **enveloppe JSON émise identique**. | `libs/shared-contracts/src/lib/errors.ts` (nouveau) + `auth.ts` + barrel `index.ts` ; `apps/api/src/http/responses.ts` ; `apps/api/src/routes/referentiel.ts` | US-002 (livrée) |

### Developer & modèle

| Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|:-------------:|:-----------:|-------------------------|
| **US002-TD-T01** | **Sonnet** | **Non** (1 seul developer possède **tous** ces fichiers de code ; refactor cohésif à faire d'un bloc — pas de parallélisation, éviterait sinon un conflit de garant) | Refactor **borné et rétro-compatible** : élargissement de type + relocalisation ré-exportée + remplacement mécanique d'appels. **Aucune logique sensible** (ni RGPD, ni sécurité, ni algorithme). Bien cadré → Sonnet (Haiku interdit). |

> **Reprise sur coupure** : fichier d'avancement jetable
> `docs/sprint/progress/US002-TD-T01.md`. Relire avant de relancer le developer.

### Reviewers requis (gate) — sélection délibérée

**B** = bloquant. Story de dette **interne** (pas de nouvelle feature) → **pas de
`doc-writer`** (aucune doc de feature à produire ; l'enveloppe reste un détail
d'implémentation interne, le contrat public JSON est inchangé).

| Story | code-quality | architecture | documentation | Justification |
|-------|:---:|:---:|:---:|---------------|
| **US002-TD** | **B** | **B** | — | **code-quality B** = cœur du finding (déduplication, conception du helper générique, suppression propre de `fail()`, non-régression des tests). **architecture B** = le changement touche **`libs/shared-contracts`** (contrat transverse, DT-013) : valider le **placement** dans un module neutre et **l'absence d'import circulaire** `auth ↔ referentiel`/`errors`. **documentation exclue** : aucune feature ni contrat public modifié (enveloppe JSON identique), gain nul. |

---

## 6. Plan des developers — vagues, parallélisation & modèles

**Règle NON négociable** : **Haiku interdit**. **Sonnet** = tâche standard bien
cadrée ; **Opus** = complexe / transverse / à fort risque (sécurité, RGPD,
structurant).

| Vague | Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|-------|:-------------:|:-----------:|-------------------------|
| **A** | **US002-BACK** | **Opus** | Oui (‖ THEME-T01, ‖ US003-BACK/US017-BACK stretch) | **Projection RGPD « zéro donnée mineur en public » (R3)** + première **modélisation de données personnelles de joueurs** + contrat d'API structurant (R5). Surface à plus forte conséquence du sprint. TDD strict. |
| **A** | **THEME-T01** | **Sonnet** | Oui (‖ US002-BACK) | Échafaudage SCSS **borné** : architecture de tokens + pipeline police, **sans logique sensible ni valeurs**. Cadré (M3 existant). Risque = structurel (couvert par gate architecture), pas algorithmique. |
| **A′** *(stretch)* | **US003-BACK** | **Sonnet** | Oui (‖ vague A) | *Stretch.* CRUD de contenu public servi au runtime ; **pas** de données sensibles/sécurité. **Prérequis E2/DT-014** avant démarrage. |
| **A′** *(stretch)* | **US017-BACK** | **Sonnet** | Oui (‖ vague A) | *Stretch.* Un endpoint `GET /users` protégé, **réutilise** `requireCircle` + `UserRepository`. Petit, bien cadré. |
| **B** | **THEME-T02** | **Sonnet** | Non (attend la charte) | Branchement de valeurs fournies + application aux écrans. Standard, mais **transverse à tous les écrans** → vigilance anti-rework en gate. |
| **C** | **US002-FRONT** | **Sonnet** | Oui (‖ fronts stretch) | Écrans CRUD bureau-admin Material, **cadrés par le contrat back** et les tokens du thème. Standard. |
| **C** *(stretch)* | **US017-FRONT** | **Sonnet** | Oui (‖ US002-FRONT) | *Stretch.* Écran liste + changement de rôle, réutilise patterns US-002-FRONT. |
| **C** *(stretch)* | **US003-FRONT** | **Sonnet** | Oui (‖ US002-FRONT) | *Stretch.* Pages publiques responsive standard, sur tokens du thème. |

**Parallélisme maximal** :
- **Vague A (engagé)** : **2 developers** simultanés — **US002-BACK (Opus)** ‖
  **THEME-T01 (Sonnet)**. Zones disjointes (`apps/api`+`migrations`+`shared-contracts`
  vs `apps/web/src/styles`). **+ jusqu'à 2 developers stretch** (US003-BACK,
  US017-BACK) si la capacité le permet.
- **Vague B** : **THEME-T02** seule (branche DT-026 + assets binaires).
- **Vague C** : **US002-FRONT** ‖ (stretch) **US017-FRONT** ‖ **US003-FRONT** —
  après contrat back publié **et** thème appliqué.

**État partagé à respecter** : `libs/shared-contracts` est écrit par les tâches
**BACK avant** que les FRONT s'y branchent → séquençage BACK→FRONT par story.
`apps/web/src/styles/theme` est **propriété de la piste THEME** ; les fronts le
**consomment** (tokens), ne le **réécrivent pas**.

---

## 7. Reviewers requis (gates) — sélection délibérée, pas les trois par défaut

**B** = bloquant (interdit le merge). Le `doc-writer` s'exécute **systématiquement**
sur chaque story livrant une feature (US-002, US-017, US-003, et la doc du thème)
et **n'est pas** un gate.

| Story | code-quality | architecture | documentation | Justification |
|-------|:---:|:---:|:---:|---------------|
| **THEME** | — | **B** | **B** | **architecture B** : **architecture des tokens** (anti-rework R2, sur tout écran futur), **police auto-hébergée = correction RGPD DT-006** (jamais de CDN Google), baseline M3 vs charte. **documentation B** : la doc du thème (structure, **placeholders charte**, règle « sur tokens ») est **durable et prévient le rework** — via `doc-writer`. **code-quality exclu** : échafaudage SCSS sans logique, pattern verrouillé → gain marginal. |
| **US-002** | **B** | **B** | **B** | **Les trois.** **architecture B** = **projection RGPD mineurs** (R3, « un manquement invalide le produit »), modèle de données personnelles, DT-006, free tier D1 (R7). **code-quality B** = logique de projection **neuve et à conséquence** + CRUD + TDD. **documentation B** = feature + **mention du process manuel RGPD (DF-004)**. |
| **US-017** *(stretch)* | **B** | — | **B** | **code-quality B** = touche la **surface auth/comptes** (nouvel endpoint `GET /users` exposant des **données personnelles** de comptes) → correction + tests à conséquence. **documentation B** = feature (écran admin). **architecture exclue** (justifié) : **réutilise** l'autorisation établie (`requireCircle('bureau-admin')`, DT-006), **aucune décision d'archi nouvelle**, **aucune donnée mineur**, pattern déjà revu en US-001. |
| **US-003** *(stretch)* | — | **B** | **B** | **architecture B** = **stratégie de cache SW vs contenu runtime** (PO-T4/DT-007/**DT-014**, E2) + garantie « zéro donnée perso ». **documentation B** = feature vitrine. **code-quality exclu** (comme S1) : front public standard, **sans sécurité ni données sensibles**, pattern verrouillé → gain marginal. |

---

## 8. Entrées de charte — RÉSOLUES (valeurs inlinées dans DT-026)

> **RÉSOLU (2026-09-04)** : la charte graphique durable est **entièrement inlinée
> dans [DT-026](../decisions/decisions-techniques.md#dt-026)** (palette, typo, grille, composants, tokens `:root`,
> mapping Material) — **source de vérité, aucun fichier externe**. Les entrées C1–C5
> ci-dessous sont **pourvues** (colonne « Résolution »). Aucune valeur inventée : tout
> provient de DT-026. **THEME-T02 est débloqué.** Reliquat : **assets binaires**
> (police woff2 + logo) à fournir au branchement.

| # | Entrée | Résolution (source : [DT-026](../decisions/decisions-techniques.md#dt-026)) |
|---|--------|-----------------------------|
| **C1** | Palette du club | **RÉSOLU** — DT-026 §B & §H (tokens `:root`). primary=noir `#0E0E0E`, accent=or `#C5B358`, warn=`--loss` `#B23B3B` ; neutres/sémantiques inlinés. |
| **C2** | Typographie | **RÉSOLU** — DT-026 §C : **Archivo** + **Archivo Narrow**, **woff2 auto-hébergées**, `font-display: swap`, **aucun CDN** (DT-006). |
| **C3** | Logo & assets | **RÉSOLU (règles)** — DT-026 §E (nav) + §G (jamais logo clair/fond clair). **Fichiers réels** (binaires) à fournir au branchement THEME-T02. |
| **C4** | Clair / sombre | **RÉSOLU** — **thème clair uniquement** (DT-026 §I). Pas de dark mode. |
| **C5** | M3/M2 · densité · nom | **M3 conservé** (DT-026 §I) ; **densité Material chiffrée NON spécifiée** et **nom du thème NON imposé** → **à confirmer** en THEME-T02 + gate (non structurant). |

---

## 9. Points d'escalade à l'orchestrateur / l'humain

| # | Escalade | Nature | Moment |
|---|----------|--------|--------|
| **E1** | **Ligne stretch/engagé (O1)** — US-017 et/ou US-003 restent-elles stretch ou montent-elles en engagé ? **Recommandation TechLead** : **garder les deux en stretch délestable** ; engager **US-002 + THEME + volet mineurs**. Si capacité, **tirer US-017 en premier** (moins cher : 1 endpoint + 1 écran, **pas** de décision de cache), **puis US-003** (qui exige E2). | Arbitrage de périmètre (PO/orchestrateur, pas TechLead). | **Après** ce plan. |
| **E2** | **Stratégie de cache SW vs contenu runtime** (PO-T4 / DT-007 / **DT-014**) — **uniquement si US-003 est tirée**. Défaut proposé (reconduit) : **network-first** sur l'API de contenu, **cache-first** sur assets versionnés, invalidation au déploiement. **À confirmer / escalader si structurant.** | Décision potentiellement structurante (A5 reconduit). | Avant de démarrer US-003. |
| **E3** | **Charte (O2)** — **RÉSOLU (2026-09-04)** : charte durable **inlinée dans [DT-026](../decisions/decisions-techniques.md#dt-026)**, THEME-T02 débloqué. Risque R1 (glissement) **levé**. Reste à fournir au branchement : **fichiers police Archivo woff2 + logo** (assets binaires). | Résolu ; reliquat = assets binaires. | Au démarrage de THEME-T02. |
| **E4** | **Free tier Cloudflare** (D1 relationnel pour le référentiel, R7). Attendu : **aucun dépassement** au volume cible (DT-005). Tout dépassement **escaladé avant engagement** (règle dure DT-002). | Contrôle budget. | À la migration/au provisioning. |
| **E5** | **Politique de projection RGPD à figer** — quels champs = « donnée personnelle » d'un mineur, et **omission vs redaction** en `public` (+ sort des majeurs). **Décision RGPD** proposée par US-002-BACK, **validée en gate architecture + PO**. | Décision RGPD à conséquence. | Pendant US-002-BACK, avant merge. |
| **E6** | **Correction de périmètre US-017** (ajout `US017-BACK` — endpoint `GET /users`). À acter si US-017 est tirée. | Ajustement de périmètre. | Au tirage d'US-017. |

---

## 10. Décisions techniques prises à ce découpage (journal DT)

Consignées dans [`decisions-techniques.md`](../decisions/decisions-techniques.md)
(propriété TechLead) :

- **DT-026** — **Thème club — architecture & traduction de la charte en thème
  Angular Material** : le thème du club **remplace** le défaut `azure-blue` (révision
  A4/A6), **construit sur la structure Material 3 existante** ; **thème clair** ;
  mapping **primary=noir `#0E0E0E` / accent=or `#C5B358` / warn=`--loss` `#B23B3B`**,
  **surcharge des tokens Material** ; **tokens = source unique de vérité** (aucune
  valeur en dur) ; **police Archivo/Archivo Narrow auto-hébergée woff2** (RGPD DT-006,
  jamais de CDN Google) ; **interdiction des couleurs Material par défaut**. La charte
  graphique durable (palette, typo, grille, composants, tokens `:root`) est **inlinée
  dans DT-026** — **source de vérité, aucun fichier externe**. **Résout PO-T5.**

**Dette / points de suivi** :
- **DT-023 / PO-T9** (`MIN_PASSWORD_LENGTH` à centraliser dans `shared-contracts`)
  — **opportunité** de résorption **si US-017 est tirée** (touche l'auth), **non
  imposée** ce sprint.
- **DT-014** (cache SW) reste **proposée** ; à acter/escalader **seulement si
  US-003 est tirée** (E2).
- **Projection RGPD** : la politique fine (E5) sera **consolidée en DT** à la
  clôture d'US-002 à partir de la proposition du developer + verdict des gates.
- **DT-027 (F2)** : enveloppe d'erreur d'API **unifiée** — **tâche `US002-TD-T01`
  ouverte** (§5bis), à dispatcher (developer **Sonnet**, gates code-quality +
  architecture).
- **DT-028 (F3)** : fake D1 de test **dupliqué** (`fake-referentiel-d1.ts` ↔
  `fake-bindings.ts`) — **dette tracée, NON résorbée ce sprint** ; consolidation
  (noyau commun de fake D1 sous `apps/api/src/testing/`) rattachée à une **future
  story touchant `testing/`. Aucune tâche ouverte ici.

---

## 11. DoR technique & suivi

- **DoR TechLead remplie** pour **THEME** (T01 dispatchable de suite ; T02 après
  charte), **US-002** (BACK dispatchable **immédiatement**, FRONT après contrat +
  thème). **US-017 / US-003** : DoR complète **sous réserve** — US-017 au tirage
  (+ E6), US-003 au tirage (+ levée E2/DT-014).
- **Fichiers d'avancement** (jetables, `docs/sprint/progress/`) : `THEME-T01`,
  `THEME-T02`, `US002-BACK`, `US002-FRONT`, `US017-BACK`, `US017-FRONT`,
  `US003-BACK`, `US003-FRONT`. **Reprise sur coupure obligatoire** (relire avant
  de relancer un developer).
- **Clôture** : à chaque story terminée (gates verts + PO accepte), suppression
  des `progress/<story-id>-*` par le chef d'orchestre ; le TechLead **consolide**
  dans le journal DT les décisions techniques proposées par les developers.

---
---

# ARCHIVE — SPRINT 1 « Socle vivant » (clôturé)

> Le plan d'exécution détaillé du Sprint 1 (LOT 0 socle, US-001, puis les ajouts
> US-018 « mise en ligne » et US-019 « workflow apply infra ») est **conservé dans
> l'historique git**. Résumé d'état de sortie, point de départ du Sprint 2 :

- **LOT 0 (SOCLE-T01..T05)** — monorepo Nx+pnpm, app shell Angular+Material3+PWA,
  Worker Hono + bindings D1/KV/R2, Terraform Cloudflare (sandbox), CI/CD. Gates
  code-quality + architecture verts. A gravé **DT-011..DT-020**.
- **US-001 (US001-BACK/FRONT)** — auth PBKDF2/WebCrypto, sessions cookie+KV,
  middleware d'autorisation 4 cercles, écrans connexion/inscription + gardes.
  3 gates verts, **PO ACCEPTÉE** (réserve écran admin rôles → US-017, DF-005).
- **US-018 (US018-T01..T03)** — réalignement IaC **same-origin** (**DT-024**),
  code applicatif `/api` (`basePath('/api')`, `API_BASE_URL='/api'`), harnais de
  vérif. 3 gates verts, **PO ACCEPTÉE**.
- **US-019 (US019-T01..T03)** — bascule backend d'état **R2** (**DT-019** actée),
  workflow `deploy-infra.yml` manuel plan→apply gated (**DT-025**, **DT-003**
  assouplie). 3 gates verts, **PO ACCEPTÉE**.
- **US-002 / US-003** étaient **planifiées** au S1 exec-plan mais **non livrées**
  (report S2, périmètre repris et actualisé ci-dessus).
