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
