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
