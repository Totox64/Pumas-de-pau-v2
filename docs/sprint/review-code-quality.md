# Revue qualité de code — LOT 0 (socle) · Sprint 1

- **Gate** : code-quality (**bloquant**, désigné par l'exec-plan §5).
- **Périmètre** : LOT 0 socle (T01→T05), branche `sprint-1-socle-vivant`, diff vs `master`.
- **Reviewer** : `reviewer-code-quality`.
- **Date** : 2026-08-16.

## Preuve d'exécution (faits vérifiés)

`export PATH="/e/workspace/.tools:$PATH"; pnpm exec nx run-many -t lint test build`

```
NX  Successfully ran targets lint, test, build for 3 projects (9/9 tasks, cache hit)
- api        : lint OK · build:production OK · vitest 2 tests passés (health.spec)
- web        : lint OK · build OK (bundle prod généré) · [test câblé, voir note]
- shared-contracts : lint OK · build OK · vitest 1 test passé
```

Constats vérifiés en lecture directe :
- Tests réels et pertinents : `apps/api/src/routes/health.spec.ts` (statut 200 **et** content-type JSON) ; `apps/web/src/app/app.spec.ts` (3 scénarios de sidenav responsive mobile/desktop + titre + lien nav) ; `apps/web/src/app/pages/home/home.spec.ts`. TDD respecté, pas de test décoratif.
- **Frontières DT-013 réellement outillées** : `eslint.config.mjs` pose `@nx/enforce-module-boundaries` (tags `scope:web|api|shared` + `type:app|lib`) ; aucun import croisé `web↔api` ; `apps/web` et `apps/api` ne partagent que via `libs/shared-contracts` (alias `@pumas/shared-contracts`).
- **Bindings cohérents** : `DB`/`SESSIONS`/`CACHE`/`MEDIA` identiques entre `apps/api/src/bindings.ts`, `apps/api/wrangler.toml`, `infra/naming.md` et les ressources Terraform (`locals.tf`).
- **tsconfig strict** (`tsconfig.base.json`) : `strict`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature` — répliqué partout.
- **Hygiène secrets** : aucun secret committé. `.gitignore` couvre `*.tfstate*`, `*.tfvars` (hors `*.example`), `.dev.vars*`. `wrangler.toml` / `terraform.tfvars.example` ne portent que des **placeholders explicites** (E4).
- **Terraform** respecte DT-003 (ni code Worker ni migrations), UE `weur` (DT-006), free tier, domaines custom `gated`.

---

## Findings (par sévérité)

### MAJEUR

**M1 — `secrets` dans un `if` de job : la CD échouera au lieu de « skipper »**
`.github/workflows/cd.yml:62`, `:91`, `:121`
`if: ${{ secrets.CLOUDFLARE_API_TOKEN != '' && secrets.CLOUDFLARE_ACCOUNT_ID != '' }}` est posé au **niveau job**. Le contexte `secrets` **n'est pas disponible dans les `if` de job** (ni de step) sur GitHub Actions — seuls `github`, `needs`, `vars`, `inputs` le sont.
- *Scénario d'échec* : à chaque `push` sur `master` **sans** les secrets E4, le run CD ne se dégrade **pas** en `skipped` ; il part en **erreur** « Unrecognized named-value: 'secrets' ». Cela **contredit directement DT-020** (« CD skipped, jamais rouge ») et le critère de fin de T05 (« pipeline vert de bout en bout »).
- *Confiance* : élevée (limitation documentée de GitHub Actions) mais **non exécutée ici** (workflow non déclenchable, `actionlint` absent) → **à confirmer par un déclenchement réel**.
- *Recommandation* : introduire un **job de garde** qui lit le secret en `env` et l'expose en `output` booléen, puis `if: needs.guard.outputs.enabled == 'true'` sur les jobs de déploiement. `ci.yml` n'est **pas** concerné (aucune référence `secrets`).

**M2 — Branche de production Pages incohérente entre T04 et T05**
`infra/terraform/variables.tf:41-45` (+ `terraform.tfvars.example:23`) fixent `pages_production_branch = "main"`, alors que `.github/workflows/cd.yml:145` déploie `wrangler pages deploy … --branch=master` et que la branche par défaut du repo est `master` (DT-020).
- *Scénario d'échec* : Cloudflare Pages traite tout déploiement dont `--branch` ≠ `production_branch` comme un **preview**. L'URL de **production** du front ne serait **jamais** mise à jour par la CD. Défaut de cohérence T04↔T05.
- *Recommandation* : aligner sur `master` (défaut de la variable + `.example`), ou paramétrer explicitement le `--branch` du déploiement depuis la même source de vérité.

**M3 — Polices Google chargées depuis un service hors-UE (tension DT-006/RGPD)**
`apps/web/src/index.html:10-19` : `preconnect` + `stylesheet` vers `fonts.googleapis.com` / `fonts.gstatic.com`.
- *Problème* : ces requêtes transmettent l'**IP du visiteur** à Google (US). Le projet pose une posture **RGPD stricte / tout-UE** (DT-006 : « aucun service/stockage hors-UE admis »). Accessoirement, ces polices cross-origin ne sont **pas** couvertes par le cache app-shell du service worker (`ngsw-config.json` = globs same-origin).
- *Confiance* : fait vérifié pour le chargement externe ; l'appréciation RGPD est une **recommandation de conformité**, pas un bug d'exécution. Non bloquant au socle (scaffold par défaut, aucune donnée membre en jeu).
- *Recommandation* : **auto-héberger** Roboto + Material Icons (supporté nativement par Angular Material) avant toute mise en public.

### MINEUR

**m4 — `lang="en"` sur une application francophone** — `apps/web/src/index.html:2`. Contenu et `aria-label` en français (`app.html`, `home.ts`). Impact a11y/SEO. → `lang="fr"`.

**m5 — Placeholders « web » dans les métadonnées PWA** — `apps/web/public/manifest.webmanifest:2-3` (`name`/`short_name` = `"web"`) et `apps/web/src/index.html:5` (`<title>web</title>`). Déjà signalé cosmétique en DT-020. → harmoniser en « Pumas de Pau ».

**m6 — Config SW morte** — `apps/web/ngsw-config.json:13` référence `/index.csr.html`, non généré par un build **SPA pur** (DT-007, sans prerender). Inoffensif (glob apparié au manifeste de build) mais trompeur. → retirer ou assumer explicitement.

**m7 — Tests via membres protégés** — `apps/web/src/app/app.spec.ts:73,74,90,100` accèdent à `componentInstance['sidenavMode']()` / `['sidenavOpened']()` en bracket-notation. Pragmatique et acceptable ; à défaut, préférer une assertion via le DOM (`mat-sidenav[mode]`).

---

## Verdict global

## ✅ VERT — aucun bloquant

Le code applicatif livré (web / api / libs / migrations) est **correct, lisible, testé et conforme aux standards** posés en T01 ; lint + test + build passent (9/9, vérifié) ; frontières, bindings, nommage, hygiène des secrets et frontière DT-003 sont respectés.

**Réserves à lever avant de considérer T05 « livré » et avant le 1er déploiement réel (E4)** — non bloquantes pour le merge du socle (CD inerte tant qu'E4 n'est pas fourni) mais à traiter :
- **M1** (CD en erreur au lieu de `skipped`) — à corriger **et vérifier par un déclenchement réel**.
- **M2** (branche Pages `main` vs `master`).

M3 (polices hors-UE) à traiter avant mise en public ; m4→m7 au fil des US.

---
---

# Revue qualité de code — US-018 « Mise en ligne du socle sur sous-domaine dédié » · Sprint 2

- **Gate** : code-quality (**bloquant**, désigné par l'exec-plan US18.4).
- **Périmètre** : US-018 (T01 IaC same-origin, T02 surface d'auth `/api`, T03 harnais smoke, dépendance `hono`). Changements non commités sur `sprint-2-mise-en-ligne` (cf. `git status`/`git diff`).
- **Reviewer** : `reviewer-code-quality`.
- **Date** : 2026-08-26.
- **Réf. décisions** : DT-021, **DT-024** (same-origin, route `${app_hostname}/api/*`, `basePath('/api')`, `API_BASE_URL='/api'`).

## Preuve d'exécution (faits vérifiés / limites)

- **Runtime absent dans l'environnement de review** : ni `node`/`pnpm`/`npx`, ni `terraform`/`tofu`, ni `shellcheck`, ni réseau. Les suites Vitest (api 42/42, web 47/47 annoncées) et `terraform validate`/`plan` **n'ont pas pu être exécutés** → validés **par lecture** (specs, HCL). `bash -n scripts/smoke-us018.sh` = **SYNTAX OK** (vérifié).
- **Cohérence de version `hono`** vérifiée par les artefacts présents : `package.json` `^4.13.2` = `pnpm-lock.yaml` `4.13.2` = `node_modules/.pnpm/hono@4.13.2` (installé, `basePath` présent dans `dist/hono-base.js`).
- **Contrat register** consommé par le smoke + les specs vérifié dans le code : `apps/api/src/routes/auth.ts:91` renvoie `201` ; rôle par défaut `membre-joueur` (auth.spec).
- **Aucune référence résiduelle** aux variables supprimées (`web_hostname`/`api_hostname`/`cloudflare_workers_custom_domain`/`cloudflare_record`) dans du **code** HCL — uniquement dans des commentaires/README (grep vérifié).

## Findings (par sévérité)

### BLOQUANT

Aucun.

### SUGGESTION

**s1 — T01 : attribut `script` de `cloudflare_workers_route` non validable hors-ligne (risque résiduel)**
`infra/terraform/worker.tf:29-35`. La ressource passe `zone_id` + `pattern = "${var.app_hostname}/api/*"` + `script = local.resource_names.worker_api`.
- *Analyse* : sur le provider **`cloudflare/cloudflare 5.23.0`** (lock vérifié), `cloudflare_workers_route` attend bien `zone_id`, `pattern` et **`script`** (l'attribut a été renommé depuis `script_name` du provider v4). Le code est donc **cohérent avec le schéma v5 à ma connaissance**. Je ne peux pas le **prouver** ici : pas de binaire Terraform, pas de schéma provider en cache (`.terraform/` absent), pas de réseau — et il ne faut PAS monter de mirror de provider coûteux.
- *Risque résiduel* : **faible**. À lever au **`terraform plan`** de l'étape ops humaine (E-A/E-C), qui est de toute façon un préalable à l'`apply` (gate naturel avant tout effet DNS live). Si `plan` renvoyait « Unsupported argument: script », substituer par l'attribut attendu par le schéma exact.
- *Confiance* : hypothèse étayée (connaissance du provider v5), **non vérifiée par exécution**.

**s2 — T03 : les comptes de smoke s'accumulent dans la D1 réelle (pas de teardown)**
`scripts/smoke-us018.sh:105-116` crée à chaque exécution un compte `smoke-us018+<epoch>@example.invalid` via `POST /api/auth/register` contre le **back + D1 réels**. Aucune suppression n'est prévue (et l'API n'expose pas d'endpoint de purge).
- *Conséquence* : pollution progressive de la base de production sandbox à chaque passage du harnais. Non bloquant (emails `@example.invalid` non routables, rôle `membre-joueur` sans privilège), mais à **assumer explicitement** ou documenter dans le runbook (nettoyage manuel D1). Le TLD `.invalid` rend ces comptes identifiables pour un `DELETE` ciblé.
- *Piste* : consigner la convention de préfixe `smoke-us018+` dans le runbook, avec la requête SQL de purge.

**s3 — T03 : `json_field` suppose un JSON compact `"clé":"valeur"`**
`scripts/smoke-us018.sh:63-67`. Le `sed` tolère les espaces autour du `:` mais échoue si l'API émet le champ sur un JSON indenté/multiligne ou si la valeur contient un `"` échappé.
- *Analyse* : suffisant pour les réponses **plates et compactes** actuelles (`/api/auth/me`, erreurs `{code,message}`) — Hono `c.json` sérialise en compact par défaut. Robustesse « best effort » assumée par le commentaire du script. Non bloquant ; à garder à l'esprit si le format de réponse évolue.

**s4 — Cohérence de branche : `main` généralisé, mais M1 (Sprint 1) reste non traité dans `cd.yml`**
Le passage `master → main` (`ci.yml`, `cd.yml`, `variables.tf`, `terraform.tfvars.example`, `pages.tf` prod branch) **résout M2 du rapport Sprint 1** de façon **cohérente** (source de vérité unique `main` : variable Terraform = `--branch` wrangler = branche par défaut). Bien.
- En revanche, `cd.yml` a été édité (branche) **sans corriger M1** (`if: ${{ secrets.* }}` au niveau job — cf. rapport Sprint 1). C'est **hors périmètre US-018** et non bloquant ici, mais l'occasion aurait pu être saisie. À garder ouvert pour E-A avant le premier run CD réel.

**s5 — `terraform.tfvars.example` : `app_hostname` décommenté avec une valeur réelle, `zone_id` commenté**
`infra/terraform/terraform.tfvars.example:31-39`. `app_hostname = "pumasdepau.totoshomelab.com"` est posé **actif** dans le fichier d'exemple, alors que `zone_id` reste en commentaire et `enable_custom_domains = false`. Sans effet de plan (variables non consommées tant que le flag est `false`), mais un fichier `.example` gagnerait à rester **entièrement en placeholders commentés** pour éviter qu'un `cp .example .tfvars` hérite d'un hostname en dur incohérent avec la zone. Cosmétique / non bloquant.

## Points vérifiés conformes (faits)

- **T02 back** — `apps/api/src/app.ts` : `new Hono<AppEnv>().basePath('/api')` **avant** le montage des routes (ordre correct pour Hono ; `basePath` doit précéder `route`). Routes servies sous `/api/health|/api/auth/*|/api/users/*`. Conforme DT-024.
- **T02 tests** — specs mécaniquement réalignées sur `/api` et **couvrant réellement le comportement**, pas décoratives : `health.spec` (200 + content-type) ; `auth.spec` (register 201 + rôle `membre-joueur`, email dup 409, corps invalide 400, `/api/auth/me` 401 anonyme / 200 connecté, logout 204 puis 401) ; `users.spec` (401 anonyme, **cercle refusé** : coach 403, admin 200, rôle `public` interdit 400, cible absente 404, **rôle figé au login** re-vérifié). Le **refus public** et l'**application des cercles** exigés par les critères d'acceptation sont couverts.
- **T02 front** — `api-base-url.ts` lit `environment.apiBaseUrl` (plus de valeur en dur) ; `environment.ts` = `''` (dev/tests, `ng serve` = `defaultConfiguration: development`, inchangé) ; `environment.prod.ts` = `/api` ; `project.json` pose le `fileReplacements` sous la config **`production`** (= `defaultConfiguration` du target `build`, et la CD appelle `nx build web --configuration=production`) → le build déployé bascule bien sur `/api`. `api-base-url.spec.ts` isole via `vi.mock` + import dynamique et **prouve** la lecture du token (pas de valeur figée) ; `environment.prod.spec.ts` verrouille `/api`. Cookie `SameSite=Lax` inchangé (pas touché), pas de CORS — conforme DT-021.
- **Dépendance `hono`** — diff **minimal** (une ligne `package.json` + entrée `pnpm-lock`), version **cohérente** (`^4.13.2` ↔ lock/installé `4.13.2`). Ajout en `dependencies` (dép **runtime** du Worker) justifié : `hono` n'était pas déclaré dans `HEAD` (résolu jusqu'ici en dépendance fantôme/transitive) — l'expliciter est une **amélioration** de correction.
- **T03 smoke** — `set -uo pipefail` **sans** `-e` : choix **correct et volontaire** (comptage manuel `FAILURES` + `return` par check, pour dérouler tous les critères et sortir `0/1`). `mktemp` + `trap cleanup EXIT`. Capture du cookie `pumas_session` (HttpOnly/Secure) via jar Netscape `-c`/`-b` : valide (le jar n'est pas soumis aux restrictions navigateur). Toutes les hypothèses (201, `membre-joueur`, `pumas_session`, `UNAUTHENTICATED`) **vérifiées contre le code**. Codes de sortie et parsing sans `jq` corrects pour le périmètre.
- **T01 same-origin** — `cloudflare_workers_custom_domain` (cross-origin) remplacé par `cloudflare_workers_route` `${app_hostname}/api/*` ; Pages domain porté par `app_hostname` ; `account_id` retiré au profit de `zone_id` (route zone-scoped) ; sorties `app_url`/`api_route_pattern` **gardées** par `enable_custom_domains ? … : null` (idiome sûr pour l'indexation `[0]` d'une ressource `count`) ; **échappement `$${…}`** correct dans les `description`/exemples (aucun `${` non échappé dans un texte HCL — grep vérifié). Frontière DT-003 préservée (aucun `cloudflare_workers_script`, aucune migration). Aucun `cloudflare_record`/tunnel déclaré.

---

## Verdict global US-018

## ✅ VERT — aucun bloquant

T01/T02/T03 sont **corrects, lisibles, cohérents avec DT-021/DT-024** et — pour la surface d'auth — **réellement testés** (couverture login / cercles / refus public vérifiée par lecture). La dépendance `hono` est minimale et cohérente. Le harnais smoke est robuste et fidèle au contrat de l'API.

**Limites de ce gate** (à couvrir hors merge, côté ops E-A..E-D) :
- **Exécution non faite** : suites Vitest et `terraform validate/plan` non lançables ici (runtime absent) → totaux 42/42 & 47/47 **validés par lecture, pas par run**. À reconfirmer par la CI sur la PR.
- **s1** (attribut `script` du provider v5) : risque résiduel **faible**, à lever au `terraform plan` — préalable naturel avant l'`apply` (aucun effet DNS live tant que non planifié/appliqué).

**Suggestions à traiter au fil de l'eau** : s2 (purge des comptes smoke en D1), s3 (parsing JSON best-effort), s4 (M1 Sprint 1 toujours ouvert dans `cd.yml`), s5 (hostname en dur dans le `.example`). Aucune n'interdit le merge.

---
---

# Revue qualité de code — US-019 « Workflow manuel de déploiement de l'infrastructure » · Sprint 2

- **Gate** : code-quality (**bloquant**, désigné par l'exec-plan US19.4).
- **Périmètre** : US-019 — `.github/workflows/deploy-infra.yml` (T02), `infra/terraform/versions.tf` (T01), `README.md` + `terraform.tfvars.example` (doc T01). Changements non commités sur `sprint-2-mise-en-ligne`.
- **Reviewer** : `reviewer-code-quality`.
- **Date** : 2026-08-26.
- **Réf. décisions** : **DT-019** (backend d'état R2 verrouillé), **DT-025** (workflow infra plan→apply gated), DT-003 amendée (exception unique CI→apply infra).

## Preuve d'exécution (faits vérifiés / limites)

- **Outils de lint indisponibles dans cet environnement** : `actionlint`, `yamllint`, `terraform` (donc `fmt -check`/`validate`), `pip`/`go`/`npx` **absents du PATH** — vérifié. **Revue manuelle** faite ; la conformité syntaxique YAML/Actions et le `terraform fmt/validate` restent **à confirmer par la CI/poste**. Signalé comme demandé.
- **Grep de sûreté** : aucun `terraform destroy` (les 2 occurrences sont des commentaires d'exclusion) ; aucun `echo`/`set -x` divulguant une valeur de secret (les seuls `echo` écrivent des booléens/messages).
- **Convention d'épinglage d'actions** : le dépôt épingle par **tag majeur** (`checkout@v4`, `setup-node@v4`, `nx-set-shas@v4`) dans `ci.yml`/`cd.yml` ; `setup-terraform@v3` (+ `checkout@v4`, `upload/download-artifact@v4`) est **cohérent** avec ce standard.

## Findings (par sévérité)

### BLOQUANT

Aucun.

### SUGGESTION

**s19-1 — Artefact `tfplan` en clair, téléchargeable par tout compte read (correction/sécurité)**
`deploy-infra.yml:171-180`. Un plan Terraform binaire **n'est pas chiffré** et contient en clair les valeurs planifiées, y compris les attributs marqués `sensitive`. Il est publié en artefact (`retention-days: 5`), donc téléchargeable par tout utilisateur ayant accès **read** au dépôt/aux runs — alors même que `terraform show` masque ces valeurs à l'écran.
- *Scénario d'échec concret* : si une future ressource Terraform reçoit un input sensible (ex. un secret posé comme attribut de ressource), ce secret **fuiterait via l'artefact** téléchargeable, sans jamais apparaître dans les logs.
- *Fait vérifié ici* : le périmètre actuel (D1/KV/R2/Pages/route) **n'alimente aucun attribut sensible** et les credentials provider ne sont **pas** persistés dans un plan → exposition réelle **négligeable aujourd'hui**.
- *Piste* : documenter la contrainte « ne jamais faire transiter un secret en attribut de ressource » ; à défaut, réduire la rétention et/ou restreindre l'accès aux artefacts si le périmètre évolue.

**s19-2 — Duplication `setup`/`env secrets`/garde-fou entre `plan` et `apply` (maintenabilité)**
`deploy-infra.yml:118-148` ↔ `197-226`. Checkout + Setup Terraform + `init` + garde-fou backend≠local, ainsi que le bloc `env:` des 4 secrets, sont copiés à l'identique dans les deux jobs.
- *Risque* : dérive silencieuse — un garde-fou corrigé d'un côté et oublié de l'autre. Duplication **acceptable** vu l'absence d'`include` natif dans Actions, mais une **composite action** locale (`.github/actions/tf-setup`) la supprimerait. Non bloquant.

**s19-3 — Vigilance `region = "auto"` + `skip_region_validation` (lisibilité)**
`versions.tf:36,44`. HCL propre et bien commenté ; simple point de vigilance déjà couvert par la réserve lock S3↔R2 documentée au README. Aucune action requise.

## Points vérifiés conformes (faits)

- **Secrets jamais loggés** — `guard` (`:82-97`) lit les 4 secrets en `env:` de step et ne teste que la **non-vacuité** (`[ -n … ]`), n'émettant que `has_secrets=true|false`. Les jobs `plan`/`apply` passent les secrets par `TF_VAR_*` / `AWS_*` en `env:` de job, jamais échoés. Le résumé s'appuie sur `terraform show` (masque les `sensitive`).
- **`apply` rejoue l'artefact, pas de re-plan** (`:228-240`) — `download-artifact` du `tfplan` puis `terraform apply … tfplan` (binaire archivé) : aucun `-auto-approve` d'un plan neuf, aucun re-plan implicite.
- **`apply` atteignable UNIQUEMENT via `plan-and-apply` + Environment** — `if: needs.guard.outputs.has_secrets=='true' && inputs.mode=='plan-and-apply'` (`:189`) **et** `environment: infra-apply` (`:193`) → suspension GitHub + required reviewers (E-D). `needs: [guard, plan]` garantit l'ordre plan→apply.
- **Garde-fou anti-backend-local robuste** (`:133-148`, `:215-226`) — teste le backend **résolu** via `.terraform/terraform.tfstate` : fichier absent ⇒ `local` ⇒ `exit 1` ; sinon `jq -r '.backend.type // "local"'` avec défaut sûr. Présent dans **les deux** jobs (défense en profondeur). `jq` présent par défaut sur `ubuntu-latest`.
- **`workflow_dispatch` strict** (`:42-52`) — aucun `push`/`pull_request`/`schedule` ; `inputs.mode` en `choice`, défaut sûr `plan-only`.
- **`concurrency` sans cancel** (`:56-58`) — `cancel-in-progress: false`, groupe constant ⇒ sérialisation d'un seul run infra à la fois (DT-025).
- **`permissions` minimales** — `contents: read` au niveau workflow (`:60-61`), hérité par tous les jobs.
- **Aucun `destroy`** exposé — confirmé (grep).
- **versions.tf** — `backend "s3"` R2 propre : `bucket`/`key`/`region="auto"`, `use_lockfile=true`, `skip_*` complets et **chacun justifié** en commentaire ; `required_version >= 1.10.0` **cohérent** avec `use_lockfile` et avec `TF_VERSION 1.10.5` du workflow. Bloc statique correctement documenté (endpoint fourni hors dépôt via `AWS_ENDPOINT_URL_S3`/`-backend-config`).
- **README / tfvars** — procédure `terraform init -migrate-state` **complète et safety-critical** (avertissement « ne migrer qu'un state sain », ATTENDU « No changes » vs recréation massive) ; **séparation nette des 2 jeux de credentials** (R2 Access Keys `AWS_*` pour le backend ↔ token `TF_VAR_cloudflare_api_token` pour le provider) via tableau dédié ; `tfvars.example` rappelle que le backend se configure **par variables d'env** (aucun secret committé). Bootstrap E-B (bucket d'état hors state, anti-cycle) correctement expliqué.

## Verdict global US-019

## ✅ VERT — aucun bloquant

Le workflow `deploy-infra.yml` respecte l'ensemble des garde-fous durs exigés : secrets jamais loggés, `apply` **gated** par Environment `infra-apply` **et** limité à `plan-and-apply`, rejeu de l'artefact `tfplan` **sans re-plan**, garde-fou anti-backend-local robuste (fichier absent géré, `jq` avec défaut sûr), `workflow_dispatch` strict, `concurrency` sans cancel, `permissions` minimales, **aucun `destroy`**, action `setup-terraform` épinglée selon la convention du dépôt. Le HCL du backend R2 (`versions.tf`) et la doc de migration (README/tfvars) sont **propres, cohérents (DT-019) et explicites sur le risque state**. Les 3 suggestions (s19-1 exposition potentielle d'artefact plan, s19-2 duplication inter-jobs, s19-3 vigilance region) sont **non-bloquantes**.

**Limite de ce gate** : `actionlint`/`yamllint`/`terraform fmt -check`/`validate` **non exécutables ici** (outils absents) → conformité **syntaxique** à reconfirmer par la CI/poste avant le premier run réel.

---

### Re-check ciblé — delta `AWS_ENDPOINT_URL_S3` (2026-08-28)

Périmètre **strict** (pas un re-gate complet) : ajout dans l'`env:` des jobs `plan` (`deploy-infra.yml:118-123`) **et** `apply` (`:208-209`) de
`AWS_ENDPOINT_URL_S3: https://${{ secrets.CLOUDFLARE_ACCOUNT_ID }}.r2.cloudflarestorage.com`.

- **Correction (fait)** — `AWS_ENDPOINT_URL_S3` est la variable d'environnement standard (AWS SDK Go v2) lue **nativement** par le backend `s3` de Terraform (≥ 1.6 ; ici CLI épinglée 1.10.5) pour surcharger l'endpoint S3. Elle correspond **exactement** au contrat déjà documenté dans `versions.tf:38` (« endpoints.s3 fourni hors dépôt via `AWS_ENDPOINT_URL_S3`/`-backend-config` »), le bloc `backend "s3"` **omettant** volontairement `endpoints`. Sans elle, `terraform init` viserait AWS S3 et non R2 → le correctif lève ce risque. **Présente dans les deux jobs qui exécutent `init`** (plan + apply) → cohérence plan↔apply.
- **URL bien formée (fait)** — `https://<account_id>.r2.cloudflarestorage.com` est le format d'endpoint S3-compatible R2 attendu.
- **Pas de fuite de secret (fait)** — l'`ACCOUNT_ID` est injecté via `${{ secrets.CLOUDFLARE_ACCOUNT_ID }}`, secret **déjà gardé** par le job `guard` (`:86`, `:91`) → aucun secret supplémentaire introduit. GitHub masque la valeur d'un secret **partout** où elle apparaît dans les logs, y compris interpolée dans une chaîne plus large : le fragment account-id ressortirait `https://***.r2.cloudflarestorage.com`. La valeur n'est de plus jamais `echo`ée explicitement. **Aucune régression** sur le finding « secrets jamais loggés ».
- **Pas d'effet de bord (fait / limite)** — indentation à 6 espaces alignée sur les clés `env:` sœurs (`TF_VAR_*`, `AWS_ACCESS_KEY_ID`, …) ; la valeur est un scalaire YAML *plain* valide (aucune séquence `: ` — deux-points+espace — dans l'URL, donc pas de collision de mapping). Aucune autre clé ni job impacté ; cohérent avec le `guard` qui garde déjà `CLOUDFLARE_ACCOUNT_ID`. **Réserve inchangée** : parseur YAML / `actionlint` absents de cet environnement → la validation syntaxique automatique reste à confirmer côté CI/poste.

**Verdict du delta : ✅ VERT maintenu.** Le correctif est correct (init vise bien R2), sans fuite de secret ni effet de bord. Aucun nouveau finding, aucun bloquant. Le verdict global US-019 reste **✅ VERT**.

---

## US-020 — Durcissement du gate d'approbation `deploy-infra.yml` (2026-08-28)

Gate QUALITÉ DE CODE sur le durcissement du gate d'approbation (DT-025 amendée le
2026-08-28) : passage du GitHub Environment protégé (required reviewers indispo sur
dépôt privé Free) à un **checkpoint au niveau du workflow** = deux runs séparés
(plan-only relu → apply qui rejoue ce plan par `plan_run_id` + `confirm=APPLY`).
Périmètre revu : `.github/workflows/deploy-infra.yml` (T01, safety-critical, exécute
`terraform apply`) + `docs/sprint/runbook-workflow-infra-us019.md` (T02).

**Outillage** : `actionlint`, `yamllint`, `python-yaml`, `node`/`js-yaml`, `pip`
**tous absents** de l'environnement → **aucune validation syntaxique automatique
possible**. Revue **manuelle** ligne à ligne effectuée ; la conformité syntaxique
YAML/actionlint **reste à reconfirmer par la CI/poste** avant le premier run réel
(limite identique au gate US-019).

### Findings

Aucun **bloquant**. Suggestions (non-bloquantes) :

- **s20-1 (suggestion) — `github.actor` interpolé en clair dans un `run:`** —
  `deploy-infra.yml:202`, `:278`, `:336`. Reprend le finding archi **F-US020-3**.
  *Fait vérifié* : `github.actor` est une valeur **managée par GitHub** (login du
  déclencheur), contrainte au charset des logins GitHub (alphanumérique + tirets
  simples, ≤ 39 car.) — **non porteuse de métacaractères shell** et **non
  contrôlable** par un input utilisateur arbitraire. *Évaluation du risque* :
  **très faible / théorique** (pas un vecteur d'injection réaliste, à la différence
  d'un input libre). *Piste* : par cohérence avec le durcissement anti-injection
  déjà appliqué aux inputs libres (`INPUT_CONFIRM`/`INPUT_PLAN_RUN_ID` via `env:`),
  passer `github.actor` par une variable `env:` (ex. `GITHUB_ACTOR` déjà exposée
  nativement par le runner) plutôt qu'en interpolation `${{ }}`. **Sévérité :
  suggestion — ne bloque pas le merge.**

- **s20-2 (suggestion) — nuance de commentaire sur l'échec « si le code a bougé »** —
  `deploy-infra.yml:319-324`. Le commentaire indique que `terraform apply tfplan`
  échoue « si l'état **ou le code** a bougé depuis le plan-only ». *Fait vérifié* :
  l'apply d'un **plan sauvegardé** est **auto-contenu** — il rejoue exactement les
  actions enregistrées et **ne relit pas la configuration** ; le refus « plan
  périmé » repose sur le **lineage/serial de l'état**, pas sur une divergence de
  code. Une dérive de **code seule** (état inchangé) n'échouera donc pas
  nécessairement : elle appliquera fidèlement ce qui a été relu — ce qui est le
  comportement **voulu et sûr** (rejeu fidèle), mais la formulation du commentaire
  est **légèrement inexacte**. *Piste* : reformuler « si l'**état** a bougé » ou
  « rejeu fidèle du plan relu, indépendant du code courant ». **Sévérité :
  suggestion (précision de doc) — ne bloque pas.**

- **s20-3 (suggestion) — fenêtre de rétention 5 jours vs run apply** —
  `deploy-infra.yml:224` (`retention-days: 5`). *Fait vérifié* : l'apply
  télécharge le `tfplan` du run plan-only via `run-id` ; si l'apply est dispatché
  **> 5 jours** après le plan-only, le `download-artifact` **échouera** (artefact
  expiré). Échec propre (pas de risque de sécurité), mais expérience opérateur
  dégradée. *Piste* : mentionner cette fenêtre dans le runbook, ou aligner
  `retention-days` sur le délai d'approbation attendu. **Sévérité : suggestion —
  ne bloque pas.**

- **s20-4 (observation, non-bloquant) — actions épinglées par tag majeur, pas par
  SHA** — `actions/checkout@v4`, `hashicorp/setup-terraform@v3`,
  `actions/upload-artifact@v4`, `actions/download-artifact@v4`. *Fait vérifié* :
  toutes épinglées à un **tag de version majeure** (convention du dépôt, cf. gate
  US-019), pas à un **commit SHA** immuable. Acceptable au regard du standard
  interne ; l'épinglage SHA reste une **défense en profondeur** possible. **Non
  bloquant.**

- **s20-5 (observation, dette assumée DT-025) — `plan_run_id` non vérifié comme
  appartenant à un run `plan-only` de CE workflow** — `deploy-infra.yml:314`. Un
  run-id arbitraire portant un artefact `tfplan` serait téléchargé ; la protection
  réelle est le refus Terraform d'un plan au **lineage/serial** incohérent + la
  discipline opérateur. *Fait vérifié* : c'est la **dette explicitement assumée**
  par DT-025 amendée (« le checkpoint repose sur la discipline de l'opérateur »),
  **proportionnée** en contexte solo/sandbox. **Non bloquant.**

### Points durs vérifiés (faits)

1. **Conditions `if` — mutuellement exclusives, sans chevauchement** *(fait)* :
   `plan` = `needs.guard.outputs.has_secrets == 'true' && inputs.mode == 'plan-only'`
   (`:136`) ; `apply` = `needs.guard.outputs.has_secrets == 'true' && inputs.mode ==
   'apply'` (`:235`). `mode` est un `choice` restreint à `{plan-only, apply}`
   (`:65-70`) → **aucun chevauchement possible**, jamais les deux dans un même run.
2. **Gate = 1er step de `apply`, ROUGE explicite AVANT tout terraform** *(fait)* :
   step « Gate de confirmation » (`:259-278`) **sans `if:`** (donc toujours joué dès
   que le job `apply` s'exécute), placé **avant** `Checkout`/`Setup`/`init`
   (`:280+`). Échoue `exit 1` avec `::error::` si `INPUT_CONFIRM != APPLY`
   **ou** `INPUT_PLAN_RUN_ID` vide (`:267-277`) — **pas de skip silencieux**.
3. **Anti-injection des inputs libres** *(fait)* : `confirm` et `plan_run_id` passés
   **exclusivement** par `env:` (`INPUT_CONFIRM`/`INPUT_PLAN_RUN_ID`, `:262-264`,
   `:330-331`) et référencés `"$INPUT_*"` dans les `run:`. **Aucune** valeur d'input
   arbitraire n'atteint un shell par `${{ inputs.* }}` : `run-id: ${{ inputs.plan_run_id
   }}` (`:314`) est dans un `with:` d'action (pas un shell) ; `${{ inputs.mode }}`
   (`:201`) est un `choice` contraint. Seules interpolations `${{ }}` restantes dans
   des `run:` = `github.actor` (managé, cf. s20-1), `github.run_id` (managé, numérique).
4. **Download cross-run complet** *(fait)* : `actions/download-artifact@v4` (`:306`)
   avec `run-id: ${{ inputs.plan_run_id }}` (`:314`) + `github-token: ${{ github.token
   }}` (`:315`) ; permission `actions: read` **présente** (`:93`). Cohérent.
5. **Secrets jamais loggés** *(fait)* : `guard` teste la seule **non-vacuité**
   (`:122-124`), jamais la valeur ; aucun `echo` de secret ; l'account-id dans
   `AWS_ENDPOINT_URL_S3` est masqué par GitHub (`***`). **Permissions minimales** :
   `contents: read` + `actions: read` uniquement (`:88-93`), aucun `write`, pas
   d'`id-token`.
6. **Garde-fous conservés** *(fait)* : **anti-backend-local** présent dans `apply`
   (`:292-303`, fichier absent géré + `jq` avec défaut `local` sûr) **et** `plan`
   (`:171-186`) ; **aucun `terraform destroy`** exposé ; `apply tfplan` = rejeu du
   binaire archivé (`:325`), pas de re-plan ; `workflow_dispatch` **strict** ;
   `concurrency` `cancel-in-progress: false` (`:84-86`). Actions **épinglées** (tags,
   cf. s20-4).
7. **Cohérence runbook ↔ workflow** *(fait)* : noms d'inputs `mode` /
   `plan_run_id` / `confirm` **identiques** ; valeur de confirmation `APPLY`
   **identique** ; noms de jobs `guard`/`plan`/`apply` **alignés** ; options de mode
   `plan-only`/`apply` **cohérentes** ; `environment: infra-apply` décrit des deux
   côtés comme **traçabilité seule, PAS le gate**. Aucun écart dur détecté.

### Verdict US-020

## ✅ VERT — aucun bloquant

Le durcissement est **correct et sûr** : le gate de confirmation est le **premier
step** du job `apply`, **inconditionnel**, et échoue en **rouge explicite** avant
tout `terraform` si `confirm != APPLY` ou `plan_run_id` vide. Les conditions `if`
sont **mutuellement exclusives** (mode `choice` contraint). L'**anti-injection** est
proprement appliquée : aucun input libre n'atteint un shell par interpolation. Le
**download cross-run** est complet (`run-id` + `github-token` + `actions: read`).
Secrets jamais loggés, permissions minimales, no-destroy, garde-fou anti-backend-local
et rejeu fidèle du `tfplan` **conservés**. Runbook et workflow **cohérents**. Le
finding archi **F-US020-3** (`github.actor` en clair) est un risque **très faible**
(valeur managée, charset contraint) → **suggestion s20-1**, non bloquant.

**Réserve de gate** (non-bloquante) : `actionlint`/`yamllint` **indisponibles** dans
cet environnement → conformité **syntaxique** à reconfirmer par la CI/poste avant le
premier run réel.

**Bloquants à lever : aucun.**

---

## Review rétroactive — lot déploiement (2026-08-28)

Gate qualité de code **rétroactif** sur le lot de correctifs poussés « en direct »
sur `main` pendant la mise en ligne, sans repasser le cycle de gates.
Périmètre exact : `git diff 747fe2d..main` — 8 commits, 7 fichiers.
Contexte : lot déjà validé « sur le terrain » (CI/CD/infra vertes + smoke-test
complet vert). Cette review est une **régularisation qualité a posteriori**.

Fichiers : `.github/workflows/ci.yml`, `.github/workflows/deploy-infra.yml`,
`apps/api/wrangler.toml`, `apps/web/.../api-base-url.spec.ts`,
`infra/terraform/d1.tf`, `infra/terraform/pages.tf`, `infra/terraform/variables.tf`.

### Réserve d'outillage (non-bloquante)
- **Runtime `node`/`vitest`/`nx` indisponible** dans cet environnement de review :
  impossible de **relancer** `api-base-url.spec.ts` localement. Fait vérifié : la
  passe verte est **attestée par la CI** (contexte du lot). Analyse ci-dessous
  purement **statique**. À reconfirmer par la CI avant tout doute.
- `actionlint`/`yamllint` également indisponibles → conformité **syntaxique** YAML
  des workflows reposant sur la CI.

### Findings

#### F-DEP-1 — `api-base-url.spec.ts` : test affaibli, ne prouve plus la lecture depuis `environment` — suggestion
`apps/web/src/app/core/auth/api-base-url.spec.ts:20`
- **Fait.** L'ancien test injectait un **sentinelle** (`vi.mock` →
  `apiBaseUrl: '/sentinel-from-environment'`) et asseyait `toBe('/sentinel-...')` :
  il **prouvait** que la factory `() => environment.apiBaseUrl` **lit** la source
  et n'a pas de valeur en dur. Le nouveau test asserte
  `TestBed.inject(API_BASE_URL)).toBe(environment.apiBaseUrl)`, or en env de test
  `environment.apiBaseUrl === ''`.
- **Scénario d'échec non couvert** : si un développeur remplaçait la factory par
  `factory: () => ''` (valeur figée), `environment.apiBaseUrl` valant aussi `''`,
  **le test passerait toujours** — la régression (retour à une valeur en dur) ne
  serait pas détectée par cette spec. La couverture « lit la source, pas de dur »
  visée par le commentaire de tête n'est donc **plus assurée** par aucun test :
  `environment.prod.spec.ts` ne teste que la **valeur de l'objet** `environment.prod`,
  pas le **branchement** du token dessus.
- **Nuance (atténuant, vérifié)** : le retrait de `vi.mock`/`vi.resetModules` est
  **justifié** — le projet `web` partage un registre de modules inter-fichiers,
  et ces primitives soit ne s'appliquaient pas de façon déterministe, soit
  polluaient les autres specs (reset global). La dette d'isolation est **signalée
  correctement** dans le commentaire de tête. La factory reste **triviale et
  visible** (une ligne), risque de régression réel mais faible.
- **Piste** : rétablir la garantie « pas de valeur en dur » sans `vi.mock` global —
  p.ex. un test qui override le provider du token via `TestBed.configureTestingModule({ providers: [{ provide: API_BASE_URL, useValue: ... }] })` n'aide pas (ne teste pas la factory) ; préférer un test dédié qui **importe la factory** et l'invoque avec un `environment` stubé **localement** (injection de dépendance de la valeur plutôt que mock de module), ou documenter explicitement que la garantie anti-dur est portée par la **revue** et non par un test. À défaut, acter cette réduction de couverture comme **dette de test** assumée.

#### F-DEP-2 — `cloudflare_dns_record.app_pages` : pas de precondition `zone_id != ""` locale — suggestion
`infra/terraform/pages.tf:46`
- **Fait.** La ressource est **gated** par `count = var.enable_custom_domains ? 1 : 0`
  et utilise `zone_id = var.zone_id`, mais ne porte **pas** de `precondition` sur
  `zone_id != ""` (contrairement à `worker.tf` et `cloudflare_pages_domain.web`).
- **Analyse.** Si `enable_custom_domains = true` **et** `zone_id = ""`, le garde-fou
  de `worker.tf` (`condition = var.zone_id != "" && var.app_hostname != ""`)
  **échoue le plan** avant création → le cas dégénéré est **couvert transitivement**.
  Impact réel : nul tant que `worker.tf` coexiste. Couplage implicite fragile si
  `worker.tf` évoluait indépendamment.
- **Piste** : par cohérence/robustesse locale, dupliquer la `precondition`
  `zone_id != ""` (et `app_hostname != ""`) dans un `lifecycle` de `app_pages`,
  ou documenter le fait que le garde-fou est centralisé dans `worker.tf`.

### Points d'attention validés (conformes)

- **`deploy-infra.yml` — `vars.TF_ENABLE_CUSTOM_DOMAINS || 'false'`** : correct.
  Fallback string `'false'` couvre l'absence **et** la chaîne vide (falsy en
  `||` GitHub) ; `TF_VAR_*` bool accepte `"true"/"false"`. **Cohérence plan/apply**
  vérifiée : env **identique** sur les deux jobs. `TF_VAR_zone_id` sans fallback →
  `""` si non défini = défaut Terraform. Aucun **secret** exposé : `zone_id` et
  `enable_custom_domains` ne sont **pas** des secrets (identifiants/flags de conf,
  fournis via *Variables* de dépôt, pas *Secrets*) ; aucune valeur loggée.
- **`deploy-infra.yml` — `working-directory: ${{ github.workspace }}`** sur gate +
  traçabilité : **fix correct et sans effet de bord**. Le gate est le **1er step**
  (avant checkout) → `infra/terraform` n'existe pas encore, le shell échouait à
  démarrer ; la racine du workspace existe **toujours**. La traçabilité en
  `if: always()` peut tourner après un échec pré-checkout → même raison. Aucun de
  ces steps n'exécute de commande `terraform` dépendante du dossier → pas de
  régression fonctionnelle.
- **`ci.yml` — `actions: read`** : ajout **minimal, least-privilege**, justifié
  (`nrwl/nx-set-shas` interroge l'API runs → 403 sans ce droit). Conforme.
- **`d1.tf` — `read_replication = { mode = "disabled" }`** : **bien formé** (objet,
  provider Cloudflare v5) ; règle le rejet API `read_replication => Expected object,
  received null` (7400). **Aligné DT-006** : aucun réplica de lecture hors région
  primaire UE. Conforme.
- **`pages.tf` — `cloudflare_dns_record` v5** : champs corrects pour le provider v5
  (`content` — et non `value` v4 —, `type = "CNAME"`, `proxied = true`, `ttl = 1`
  obligatoire quand `proxied`). Le CNAME plus **spécifique** l'emporte sur le
  wildcard `*.totoshomelab.com` → Tunnel : logique et **cohérente** avec le reste
  (même gating, même `zone_id`/`app_hostname`). Commentaire de justification clair.
- **`variables.tf` — défaut `app_hostname`** : sans effet tant que
  `enable_custom_domains = false` (ressources gated off) ; sert de défaut CI
  (pas de tfvars en CI). Contrainte DT-024 (distinct du FQDN tunnel) préservée dans
  la description. Conforme.
- **`wrangler.toml` — IDs réels D1/KV** : ce sont des **identifiants de ressources**,
  **pas des secrets** (les credentials sont les tokens/account_id, absents d'ici).
  Cohérents avec le commentaire « créé par Terraform (US-019) ». Aucun secret
  introduit. Conforme.

### Verdict — Review rétroactive lot déploiement

## ✅ VERT — aucun bloquant

Le lot est **correct, ciblé et sûr**. Les deux findings sont des **suggestions**
non bloquantes : **F-DEP-1** (réduction de couverture de la spec `api-base-url`,
atténuée par la trivialité de la factory et justifiée par la dette d'isolation
`vi.mock`) et **F-DEP-2** (precondition `zone_id` locale absente mais couverte
transitivement par `worker.tf`). Points safety-critical (`deploy-infra.yml`
fallback/working-directory, HCL v5, absence de secrets) **tous validés**.

**Réserve de gate** (non-bloquante) : `node`/`vitest`/`actionlint` indisponibles en
review → passes tests/lint **attestées par la CI verte** du lot, non rejouées ici.

**Bloquants à lever : aucun.**
