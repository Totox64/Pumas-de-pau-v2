# Gate documentation — US-018 (mise en ligne du socle, sous-domaine dédié)

> Revue de la documentation livrée pour US-018 (T01/T02/T03), sur les
> changements non commités de `sprint-2-mise-en-ligne`. Focus : le **runbook de
> déploiement** est safety-critical (proximité d'un tunnel/site Cloudflare
> existant en production).

## Périmètre inspecté

- `infra/terraform/README.md`, `variables.tf`, `pages.tf`, `worker.tf`,
  `outputs.tf`, `terraform.tfvars.example`
- `docs/sprint/runbook-deploiement-us018.md` (T03)
- `scripts/smoke-us018.sh`
- `docs/decisions/decisions-techniques.md` (DT-003, DT-018 à DT-024)
- `docs/sprint/backlog.md` (US-018, US-019)
- `docs/sprint/exec-plan.md` (§US18.1 à US18.5)
- `apps/api/src/app.ts`, `apps/web/src/app/core/auth/api-base-url.ts`
- `.github/workflows/ci.yml`, `.github/workflows/cd.yml`
- `docs/sprint/progress/US018-T01/T02/T03.md`, `infra/naming.md`

## Findings

Aucun finding bloquant. Deux remarques mineures (suggestions, non bloquantes) :

### [Suggestion] `infra/terraform/README.md` — mention explicite de `wrangler secret put SESSION_SECRET` absente des prérequis humains
- **Localisation** : section « Ce que l'humain doit fournir avant l'`apply` »
  (lignes 58-81).
- **Constat** : cette section liste account_id, token, activation R2,
  zone_id/app_hostname — mais ne mentionne `SESSION_SECRET` qu'indirectement,
  plus loin, dans la séquence d'`apply` (étape 2). Ce n'est pas un défaut de
  fond (le secret n'est pas une variable Terraform, il est logique qu'il soit
  documenté dans la séquence d'ops plutôt que dans les prérequis d'`apply`),
  mais un lecteur pressé qui ne lit que la section « prérequis » avant de
  lancer les opérations pourrait le manquer.
- **Correction attendue** : ajouter une phrase de renvoi dans la section
  prérequis (« voir aussi l'étape 2 de la séquence d'apply pour
  `SESSION_SECRET`, non géré par Terraform ») — cosmétique, à la discrétion du
  TechLead.

### [Suggestion] `docs/sprint/runbook-deploiement-us018.md` — pas de rappel du critère de sortie du script en cas d'échec partiel du §2
- **Localisation** : §2 « Comment l'exécuter » (lignes 82-94).
- **Constat** : le runbook explique bien que le script sort en code non-zéro
  si un check échoue, mais ne précise pas explicitement la marche à suivre
  opérationnelle si `scripts/smoke-us018.sh` échoue en conditions réelles
  (retry ? escalade ? rollback ?) — contrairement au §3 qui, lui, documente
  clairement la conduite à tenir en cas d'écart (« arrêter immédiatement,
  escalader à l'humain »). Le §2 se contente d'un renvoi vers la consignation
  du résultat dans `progress/US018-T03.md`.
- **Correction attendue** : une ligne du type « en cas d'échec d'un check du
  §2, ne pas activer/laisser activés les domaines tant que la cause n'est pas
  comprise » comblerait l'asymétrie avec le §3. Non bloquant : le contexte
  (checklist de clôture) rend la conduite implicite raisonnablement déductible.

## Points vérifiés — conformes, aucun écart relevé

- **Ordre d'`apply` same-origin** (`infra/terraform/README.md`) : séquence
  exacte et exécutable (socle → report ids/secret → premier `wrangler deploy`
  → build+`pages deploy` → `apply enable_custom_domains=true`), cohérente au
  mot près avec `docs/sprint/exec-plan.md` §US18.1 (la numérotation diffère
  légèrement — le README regroupe report-ids et `SESSION_SECRET` en une seule
  étape — mais l'ordre logique et le contenu sont identiques).
- **Avertissement collision tunnel/site** : présent et correctement mis en
  avant (section dédiée avec ⚠️, contrainte dure `app_hostname` distinct),
  répercuté dans `worker.tf`, `pages.tf`, `terraform.tfvars.example` et le
  runbook §3. L'ancre Markdown utilisée par le runbook pour pointer vers cette
  section (`#️-avertissement--collision-avec-le-tunnel--le-site-existant-dt-024`)
  a été vérifiée manuellement contre l'algorithme de slug GitHub : elle est
  **correcte** malgré son apparence inhabituelle (résidu du sélecteur de
  variation de l'emoji ⚠️, comportement normal du slugger GitHub).
- **Prérequis humains** (zone_id, app_hostname, secrets) : listés, avec la
  bonne distinction entre variables Terraform (`terraform.tfvars`) et secrets
  hors-Terraform (`wrangler secret put`, `TF_VAR_cloudflare_api_token`).
- **Réversibilité** : documentée de façon cohérente à trois endroits
  (README §Ordre d'apply, README §Avertissement, exec-plan) —
  `enable_custom_domains=false` + `apply` retire route et custom domain sans
  effet de bord sur l'existant.
- **Backend d'état local vs R2** : le README indique correctement l'état
  actuel (backend local, non versionné) et le statut réellement **différé/à
  l'humain** de la bascule R2 (DT-019, PO-T6) — pas de doc en avance de phase
  sur une décision non tranchée.
- **HCL livré cohérent avec la doc** : `worker.tf` utilise bien
  `cloudflare_workers_route` (pattern `${app_hostname}/api/*`, plus de
  `cloudflare_workers_custom_domain`) ; `pages.tf` porte `app_hostname` via
  `cloudflare_pages_domain` ; `outputs.tf` expose `app_url`/`api_route_pattern`
  cohérents avec la topologie décrite. Aucun `cloudflare_record` autonome
  déclaré, conforme à la doc.
- **`docs/sprint/runbook-deploiement-us018.md`** : les 5 critères d'acceptation
  d'US-018 sont mappés un à un (§1 navigateur, §2 script, §3 non-régression),
  sans étape manuellement manquante identifiée. Le mode d'emploi du script
  (`bash scripts/smoke-us018.sh`, variable `BASE_URL`) est complet et
  correspond exactement à l'implémentation de `scripts/smoke-us018.sh` (mêmes
  routes, mêmes codes HTTP attendus, même nom de cookie `pumas_session`, même
  rôle par défaut `membre-joueur`). Le critère 5 (non-régression) est
  correctement signalé comme **non couvert par le script** et renvoyé vers la
  procédure manuelle §3, cohérence confirmée en lisant le script lui-même.
- **DT-024** : reflétée de façon cohérente partout où elle doit l'être —
  `infra/terraform/README.md`, `worker.tf`, `pages.tf`, `variables.tf`,
  `terraform.tfvars.example`, le runbook, `apps/api/src/app.ts` (commentaire
  `basePath('/api')`) et `api-base-url.ts` (commentaire same-origin). Aucune
  trace résiduelle de l'ancien modèle cross-origin
  (`cloudflare_workers_custom_domain`, `web_hostname`/`api_hostname`).
- **DT-020 (master → main)** : la décision documente explicitement le
  renommage humain de la branche par défaut et son impact (nx-set-shas,
  `pages_production_branch`). `terraform.tfvars.example` (`main`),
  `variables.tf` (`default = "main"`), `.github/workflows/ci.yml`
  (`main-branch-name: main`) et `.github/workflows/cd.yml`
  (`--branch=main`) sont tous alignés sur `main`, sans incohérence résiduelle.
- **`terraform.tfvars.example`** : `app_hostname = "pumasdepau.totoshomelab.com"`
  bien présent, avec le rappel de la contrainte dure DT-024 en commentaire.
- **US-018/US-019 (backlog)** : les critères d'acceptation d'US-018 sont
  cohérents avec le livré (mapping 1:1 avec le runbook, vérifié ci-dessus). La
  tension DT-003/DT-019 pour US-019 est explicitement signalée dans le backlog
  (section « Dépendances / tension architecturale », avec renvoi correct vers
  DT-003 et DT-019 comme prérequis/amendement nécessaires) — pas d'écart.
- **Aucune référence opérationnelle `master` obsolète** : la seule occurrence
  de `master` en dehors des artefacts de review historiques
  (`review-architecture.md`, `review-code-quality.md`, tous deux antérieurs au
  renommage et hors périmètre de cette revue) et du nom d'agent
  `scrum-master` est dans `decisions-techniques.md` (DT-020), où elle sert
  précisément à documenter l'historique du renommage — usage attendu, pas une
  incohérence.

## Verdict

**✅ VERT**

La documentation livrée pour US-018 — en particulier le runbook de
déploiement et le README Terraform, qui portent l'essentiel de la valeur
safety-critical de la story — est cohérente avec le code livré (HCL, back,
front), avec les décisions actées (DT-024, DT-020, DT-021), et avec le
backlog. L'ordre d'`apply`, l'avertissement de collision tunnel/site, les
prérequis humains et la réversibilité sont documentés de façon exacte et
exécutable. Aucune référence opérationnelle obsolète à `master`. Les deux
points relevés sont des suggestions d'amélioration cosmétiques, non
bloquantes.
