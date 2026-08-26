# Review Architecture — US-018 « Mise en ligne du socle sur sous-domaine dédié same-origin »

- **Reviewer** : gate architecture (bloquant), désigné exec-plan §US18.4.
- **Date** : 2026-08-26.
- **Périmètre** : changements **non commités** de la branche `sprint-2-mise-en-ligne`
  (US018-T01 IaC same-origin, US018-T02 code `/api`, US018-T03 harnais de vérif +
  runbook). Zones : `infra/terraform/*`, `apps/api/src/app.ts` (+ specs),
  `apps/web` (environments + api-base-url + project.json), `scripts/`, docs.
- **Base de conformité** : DT-003, DT-018, DT-019, DT-021, DT-024 (+ DT-002/006/008/
  011/013/015/020), backlog US-018/US-019, exec-plan §US18.

---

## Synthèse

Le réalignement **same-origin (DT-024)** est **fidèle et complet**, de l'IaC jusqu'au
code applicatif : la route `cloudflare_workers_route` (`${app_hostname}/api/*`) et le
`cloudflare_pages_domain` sur `app_hostname` forment une **origine publique unique** ;
le back monte `basePath('/api')` ; le front sert `apiBaseUrl='/api'` en prod via
`environments/` + `fileReplacements` ; le cookie reste `SameSite=Lax` ; **aucun CORS**
n'est introduit. La **frontière DT-003** est intacte (Terraform ne déploie aucun code,
la CI/CD ne crée aucune infra). L'**isolation/réversibilité** vis-à-vis du tunnel et du
site existants est correctement conçue (aucun `cloudflare_record` autonome, aucune
ressource tunnel, state R2 démarrant vide, contrainte de sous-domaine distinct
documentée). Le backend d'état reste **local** (DT-019 non engagé en CI).

Les deux findings majeurs du gate Sprint 1 (F1 branche Pages, F3 borne Terraform) sont
**résolus** dans ce périmètre (`main` cohérent partout, `required_version >= 1.10.0`).

**Aucun finding bloquant.** Trois suggestions (dont deux robustesse/traçabilité) et un
point à consigner par le TechLead (pattern `environments/`). Aucune décision
structurante prise en douce : la topologie same-origin a déjà été **arbitrée par
l'humain** (DT-021) puis mise en œuvre par DT-024.

---

## Findings (plus sévères d'abord)

### F-US018-1 — SUGGESTION · Nouveau pattern de configuration front (`environments/` + `fileReplacements`) à consigner comme DT
- **Localisation** : `apps/web/src/environments/{environment.ts,environment.prod.ts}`,
  `apps/web/project.json` L49-54 (`fileReplacements`), `apps/web/src/app/core/auth/api-base-url.ts`.
- **Constat** : US018-T02 introduit la **convention Angular canonique** de configuration
  par environnement (swap `environment.ts` → `environment.prod.ts` au build `production`),
  là où le repo n'avait jusqu'ici **aucune** notion d'`environments/` (l'`API_BASE_URL`
  était une simple constante par défaut). Le choix est **sain et idiomatique** (Angular/Nx),
  bien testé (`environment.prod.spec.ts`, `api-base-url.spec.ts` via `vi.mock`), et le token
  `API_BASE_URL` **lit** `environment.apiBaseUrl` plutôt qu'une valeur en dur — bonne
  cohésion. **Mais** c'est une **nouvelle façon de faire la configuration** qui deviendra
  le point d'entrée de toute variable d'environnement future (URLs, flags, clés publiques).
- **Impact archi** : faible aujourd'hui, mais **risque de dérive** si une story ultérieure
  introduit une **seconde** mécanique de config (ex. `InjectionToken` ad hoc, variable
  injectée au runtime) sans référence à celle-ci → « troisième façon » de configurer.
- **Recommandation** : **le TechLead consigne une DT légère** actant `environments/` +
  `fileReplacements` comme **mécanisme unique** de configuration front par environnement
  (et son articulation avec DT-008 sandbox unique / futur `prod`). Pas une escalade humaine
  (pattern non contesté), mais une **entrée de journal** pour éviter la divergence future.

### F-US018-2 — SUGGESTION · Aucune garde couplant `enable_custom_domains=true` à `app_hostname`/`zone_id` non vides
- **Localisation** : `infra/terraform/variables.tf` L51-72 (`enable_custom_domains`,
  `zone_id` défaut `""`, `app_hostname` défaut `""`) ; consommé par `pages.tf` L20-26 et
  `worker.tf` L29-35.
- **Problème** : si un opérateur active `enable_custom_domains=true` **sans** renseigner
  `app_hostname`/`zone_id`, rien n'échoue au `plan` : `cloudflare_pages_domain.name` et le
  `pattern` de la route seraient construits avec des valeurs vides → **échec à l'`apply`**
  (ou, pire, création d'une ressource au nommage dégénéré). Le garde-fou repose aujourd'hui
  **uniquement** sur la vigilance humaine et la doc (README/tfvars.example).
- **Impact archi** : faible (apply joué à la main par l'humain, DT-019 ; l'erreur serait
  visible), mais c'est un **filet manquant** sur une opération qui touche du DNS/routing live.
- **Recommandation** : ajouter une **`precondition`** (bloc `lifecycle` sur la route/le
  domaine) ou une `validation` croisée exigeant `app_hostname != "" && zone_id != ""` quand
  `enable_custom_domains`. Durcissement non structurant, cohérent avec le caractère
  « peu tolérant à l'erreur » de cette IaC.

### F-US018-3 — SUGGESTION (traçabilité) · Ajout de `hono` aux dépendances racine
- **Localisation** : `package.json` L27 (`"hono": "^4.13.2"`).
- **Constat** : l'ajout de `hono` en **dépendance de production racine** est
  **architecturalement correct** dans le layout Nx « integrated » à `package.json` unique
  (DT-015) et cohérent avec la stack (DT-001, Hono/Worker). Il fiabilise le bundling du
  Worker déployé. C'est le nettoyage d'une **dette pré-existante** (dépendance runtime du
  back non déclarée explicitement au niveau racine).
- **Impact archi** : neutre-positif ; **aucune** violation de frontière. Point de vigilance
  déjà cadré par **DT-015** : toute dépendance à build script doit passer par
  `allowBuilds` — `hono` est pure JS, sans post-install, donc non concerné.
- **Recommandation** : simple **traçabilité** — le TechLead peut noter que la déclaration
  de `hono` a été régularisée en US-018 (hors périmètre strict des fichiers T01/T02/T03,
  mais légitime pour un déploiement réel). Rien à corriger.

---

## Conformité aux décisions (vérifications clés)

- **DT-024 / DT-021 Same-origin** — OK, **de bout en bout** :
  - *IaC* : `cloudflare_workers_route.api` pattern `"${var.app_hostname}/api/*"`,
    `script = local.resource_names.worker_api` (`pumas-api-sandbox`), `zone_id`, gated
    par `enable_custom_domains` (`worker.tf`). `cloudflare_pages_domain.web` sur
    `var.app_hostname`, gated (`pages.tf`). **Aucun** `cloudflare_workers_custom_domain`
    résiduel (grep : plus aucune occurrence dans `*.tf`).
  - *Back* : `apps/api/src/app.ts` → `new Hono().basePath('/api')`, routes montées sous
    `/api/health`, `/api/auth/*`, `/api/users/*` ; specs alignées (`health.spec` teste
    `/api/health`, 27 occurrences `/api/*` sur 4 fichiers, **aucune** route non préfixée
    résiduelle).
  - *Front* : `environment.ts` `apiBaseUrl=''` (dev/tests, relatif inchangé),
    `environment.prod.ts` `apiBaseUrl='/api'`, `fileReplacements` sur la config
    `production` de `project.json` ; `auth.service` consomme `${baseUrl}/auth/...` →
    prod `/api/auth/...`, same-origin.
  - *Cookie* : `apps/api/src/auth/cookies.ts` → `sameSite: 'Lax'`, `secure`, `httpOnly`,
    `path: '/'` (envoyé sur `/` **et** `/api/*` de la même origine). **Aucun CORS** (grep :
    zéro middleware/import CORS côté API).
- **DT-003 / DT-018 Frontière IaC** — OK, **intacte**. Terraform déclare le **routage**
  (route + custom domain Pages) et les ressources data (D1/KV/R2/projet Pages) ; **aucun**
  `cloudflare_workers_script`, `pages_project` **sans** `source` (direct-upload). `cd.yml`
  ne fait que déployer (migrations D1 → worker → pages) et build web `--configuration=production`
  (donc le swap `/api` est bien appliqué au build déployé) ; `ci.yml` ne touche ni infra ni
  déploiement. **La CI/CD ne crée aucune infra ; Terraform ne déploie aucun code.**
- **Isolation / réversibilité vs existant** — OK. **Aucun** `cloudflare_record` autonome,
  **aucune** ressource `cloudflare_tunnel`/`zero_trust_tunnel` déclarée (grep `*.tf`
  confirmé). Le custom domain Pages porte seul l'enregistrement DNS du sous-domaine dédié.
  Contrainte dure **`app_hostname` ≠ FQDN tunnel/site** documentée dans `variables.tf`,
  `README.md` (§avertissement collision) et le runbook (§3 contrôle avant/après). State R2
  démarrant vide (DT-019) → création pure, aucun import de l'existant. Réversibilité
  (`enable_custom_domains=false`) documentée. `app_hostname` distinct du FQDN tunnel : **à
  vérifier empiriquement par l'humain** (E-D) — correctement renvoyé en ops, pas tranché en
  code.
- **DT-019 Backend d'état R2** — OK. `versions.tf` → `backend "local" {}`,
  `required_version >= 1.10.0` (borne alignée sur `use_lockfile`). **Le code livré ne
  présuppose aucun `apply` en CI** : aucun workflow `terraform apply` n'est introduit
  (US-019, séparée), `cd.yml` exclut explicitement l'infra. Décision structurante toujours
  **en attente / escaladée** (E-B) — non engagée en douce.
- **DT-002 Free tier** — OK. Route + custom domain Pages sont gratuits ; aucune ressource
  hors free tier ajoutée. Contrôle E-F renvoyé en ops.
- **Cohérence Sprint 1** — les findings **F1 (branche Pages)** et **F3 (borne Terraform)**
  du gate socle sont **résolus** : `main` cohérent (`variables.tf` défaut `main`,
  `tfvars.example`, `cd.yml --branch=main`, `ci.yml main-branch-name: main`, DT-020 mis à
  jour) ; `required_version >= 1.10.0`.

---

## Décisions à escalader

**Aucune escalade humaine nouvelle.** La seule décision structurante du périmètre — la
**topologie same-origin** — a déjà été **arbitrée par l'humain** (DT-021, 2026-08-17) et
n'est ici que **mise en œuvre** (DT-024). Points renvoyés à l'humain, **déjà tracés** dans
l'exec-plan §US18.5 et correctement tenus hors code :

- **E-C / E-D** — nom `app_hostname` et **non-collision** avec le FQDN du tunnel/site
  existant : garde-fou **opérationnel**, à vérifier par l'humain **avant** l'`apply` domaines
  (documenté README + runbook §3). Le code ne le tranche pas — conforme.
- **E-B / DT-019** — bascule backend `local → R2` **avant** tout `apply` partagé/CI :
  toujours escaladé, non engagé ici. À acter avant qu'US-019 n'ouvre l'`apply` en CI (cette
  future story **amendera DT-003/DT-019** — décision structurante à consigner par le TechLead
  le moment venu, hors périmètre US-018).

**À consigner par le TechLead (journal DT, pas une escalade)** : le pattern
`environments/` + `fileReplacements` comme mécanisme unique de config front (F-US018-1).

---

## Verdict

**✅ VERT** — merge d'US-018 autorisé du point de vue architecture. Aucun finding bloquant.
Le réalignement same-origin (DT-024) est complet et cohérent front/back/IaC, la frontière
DT-003 est préservée, l'isolation vis-à-vis du tunnel/site existants est correctement
conçue et documentée, et DT-019 n'est pas engagé prématurément. Les 3 suggestions
(F-US018-1 consignation DT, F-US018-2 précondition Terraform, F-US018-3 traçabilité `hono`)
sont des durcissements **non bloquants**. Rappel : la mise en ligne réelle reste
conditionnée aux **ops humaines E-A..E-F** (dont la vérification de non-collision DNS E-D et
l'arbitrage backend R2 E-B), hors périmètre de ce gate de code.

---

# Review Architecture — LOT 0 (socle) · Sprint 1 « Socle vivant »

- **Reviewer** : gate architecture (bloquant), désigné exec-plan §5.
- **Périmètre** : LOT 0 socle (T01→T05), branche `sprint-1-socle-vivant`
  (`master..HEAD`). Zones : monorepo Nx, `apps/web`, `apps/api`,
  `libs/shared-contracts`, `migrations/`, `infra/terraform`, `.github/workflows`.
- **Base de conformité** : DT-001..020, DF-001/004, exec-plan §1/§2, `infra/naming.md`.

---

## Synthèse

Le socle est **fidèle aux décisions gravées**. Les frontières de modules (DT-013)
sont réellement outillées (tags Nx + `enforce-module-boundaries`, double
contrainte type **et** scope), le Worker est unique (DT-011), la frontière
Terraform ↔ wrangler/CI (DT-003/017/018) est tenue avec rigueur, la résidence UE
(DT-006) est verrouillée jusque dans la validation Terraform, et aucun `apply` /
backend distant n'a été engagé prématurément (DT-019 correctement en attente).

Aucun finding **bloquant**. Un finding **majeur** de cohérence CD (branche de
production Pages) à corriger avant activation du déploiement réel (E4). Le reste
est mineur. Aucune décision structurante prise en douce.

---

## Findings (plus sévères d'abord)

### F1 — MAJEUR · Incohérence branche de production Pages (Terraform ↔ CD)
- **Localisation** : `infra/terraform/variables.tf` L41-45 (`pages_production_branch`
  défaut `"main"`), `infra/terraform/terraform.tfvars.example` L23 (`= "main"`),
  `infra/terraform/pages.tf` L10 (`production_branch = var.pages_production_branch`)
  vs `.github/workflows/cd.yml` L145 (`wrangler pages deploy … --branch=master`) et
  DT-020 (branche par défaut du repo = **`master`**).
- **Problème** : le projet Pages est déclaré avec `production_branch = "main"`, mais
  la CD pousse le front avec `--branch=master`. En direct-upload, un déploiement
  dont le `--branch` **diffère** de `production_branch` est traité comme un
  **déploiement *preview***, pas *production*. Conséquence : une fois E4 fourni, le
  front buildé par la CI n'alimenterait **pas** l'URL de production ni le domaine
  custom (`cloudflare_pages_domain.web`), qui pointe la production. Dérive concrète
  vs l'intention DT-020 (tout est aligné sur `master`).
- **Impact archi** : rupture de la chaîne de livraison front (le domaine public ne
  sert pas le dernier build). Non déclenché aujourd'hui (E4 non fourni, CD en
  `skipped`), donc **non bloquant pour le merge du socle**, mais à corriger **avant**
  la première activation CD réelle.
- **Recommandation** : aligner sur une seule branche — soit `pages_production_branch`
  = `"master"` (cohérent DT-020), soit `--branch=main`. Recommandé : `"master"`
  partout (variables.tf défaut + tfvars.example), pour une source de vérité unique.
  À rapprocher de PO-T7 (report des ids réels avant premier déploiement).

### F2 — MINEUR · Garde `if: secrets.*` en condition de job (robustesse CD)
- **Localisation** : `.github/workflows/cd.yml` L62, L91, L121.
- **Problème** : la dégradation propre du CD (DT-020) repose sur
  `if: ${{ secrets.CLOUDFLARE_API_TOKEN != '' && … }}` au niveau **job**. L'usage du
  contexte `secrets` dans un `if` de job est un point historiquement fragile de
  GitHub Actions ; à vérifier que le comportement observé est bien « job `skipped` »
  (et non erreur/déclenchement) sur le runner cible.
- **Impact archi** : faible — n'affecte pas les frontières ; touche la promesse
  « CI/CD jamais rouge sans secret » (DT-020). Relève surtout du gate **code-quality**.
- **Recommandation** : valider le skip réel sur un run, ou fiabiliser via un job
  amont exposant un `output` booléen (`secrets` → `env` → `outputs`) consommé par
  les `needs`/`if` avals. Simple durcissement, non structurant.

### F3 — MINEUR · `required_version` Terraform plus laxiste que la cible DT-019
- **Localisation** : `infra/terraform/versions.tf` L3 (`>= 1.9.0`).
- **Problème** : DT-019 conditionne le verrouillage d'état natif S3/R2 à
  Terraform ≥ 1.10 (outillé 1.10.5). La contrainte `>= 1.9.0` autorise une CLI qui
  ne supportera pas `use_lockfile` au moment de la bascule backend distant.
- **Impact archi** : nul aujourd'hui (backend local, dry-run), mais piège latent à
  la bascule R2 verrouillé (PO-T6/E4).
- **Recommandation** : relever à `>= 1.10.0` (ou consigner explicitement le prérequis
  dans le README au moment de trancher DT-019). Non bloquant.

### F4 — MINEUR (observation) · Contrat `shared-contracts` encore placeholder
- **Localisation** : `libs/shared-contracts/src/lib/shared-contracts.ts`
  (`sharedContracts(): string`).
- **Constat** : l'énum des 4 cercles et les codes d'erreur (DT-013) ne sont pas
  encore présents. **Conforme au plan** : le contrat est écrit par US001-BACK avant
  branchement des FRONT (exec-plan §4). La **couture structurelle** existe (path
  `@pumas/shared-contracts`, tag `scope:shared`, frontières actives). **Aucune
  action socle** — noté pour traçabilité.

---

## Conformité aux décisions (vérifications clés)

- **DT-011 Worker unique** — OK. Un seul `apps/api`, `createApp()` unique,
  `routes/` + `middleware/` ; `main.ts` exporte `default` (format module Worker).
- **DT-013/DT-015 Frontières de modules** — OK et **non contournable trivialement** :
  `eslint.config.mjs` applique `@nx/enforce-module-boundaries` avec double garde —
  contrainte de **type** (`type:app` → `type:lib` seulement, bloque app↔app) **et**
  de **scope** (`scope:web`/`scope:api` → `scope:shared` seulement). Tags posés sur
  les 3 `project.json`. Aucun import croisé app↔app détecté (grep vide).
- **DT-003/017/018 Frontière IaC** — OK, stricte. Terraform déclare
  D1/KV/R2/Pages/domaine custom Worker **uniquement** ; `worker.tf` ne crée **pas**
  de `workers_script` (seul `cloudflare_workers_custom_domain`, gated) ; `pages.tf`
  sans `source` (direct-upload). Migrations dans `migrations/`, jouées par
  wrangler/CI. `cd.yml` ne fait que déployer (migrations D1 → worker → pages),
  jamais d'infra. Ordre migrations-avant-worker respecté.
- **DT-004/006 Persistance & UE** — OK. `data_location` défaut `weur` avec
  **validation restreignant à weur/eeur** ; D1 `primary_location_hint`, R2
  `location`. Bindings DB/SESSIONS/CACHE/MEDIA conformes à `naming.md`.
- **DT-002/008 Free tier & sandbox unique** — OK. Un seul env (`var.environment`
  défaut `sandbox`), pas de GitHub Environments, nommage dérivé pour un futur `prod`
  sans duplication. Aucune ressource hors free tier déclarée.
- **DT-019 Backend d'état** — OK. `backend "local" {}` explicite, `*.tfstate*`
  gitignoré, aucun backend distant ni `apply` partagé engagé. La décision reste
  correctement **escaladée / en attente**.
- **DT-020 CI/CD** — OK sur `master` (`nx-set-shas` `main-branch-name: master`,
  `nx affected`, Node 24, secrets de repo). Réserve F1/F2 ci-dessus.
- **US-010 / RGPD (préparation)** — OK structurellement. Le siège du middleware
  d'autorisation (`middleware/`) et l'`AppEnv` (extension `Variables` prévue) sont
  posés sans faille : l'autorisation sera centralisée côté Worker (DT-006), le front
  ne fait pas foi. Aucune route socle n'expose de donnée (health non authentifiée,
  sans binding). Pas de faille structurelle introduite.
- **Secrets** — OK. Aucun secret committé ; `*.tfvars` gitignoré sauf `.example`
  (valeurs factices), token via `TF_VAR_*` / secrets Actions.

---

## Décisions à escalader

**Aucune nouvelle escalade.** Le socle n'introduit **aucune décision structurante
prise en douce**. Les deux points structurants ouverts sont déjà tracés et
correctement tenus en attente :

- **DT-019 / PO-T6** (backend d'état Terraform distant R2 verrouillé) — déjà
  escaladé ; le socle respecte le gel (`apply` local uniquement). Rappel : trancher
  **avant** tout `apply` partagé/CI. F3 (borne `>= 1.10.0`) à intégrer à ce moment.
- **PO-T7 / E4** (report des ids réels D1/KV + credentials) — opérationnel, hors
  archi. **F1 (branche prod Pages) doit être résolu dans la même passe**, avant la
  première CD réelle.

---

## Verdict

**✅ VERT** — merge du LOT 0 autorisé du point de vue architecture. Aucun finding
bloquant. **F1 (majeur)** et F2/F3 (mineurs) sont des corrections à opérer **avant
l'activation réelle du CD (E4)**, sans valeur bloquante pour le merge du socle
(chaîne de déploiement inactive tant que les secrets ne sont pas fournis).
