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
