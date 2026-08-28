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

---

# Gate documentation — US-019 (workflow manuel `terraform apply` via `workflow_dispatch`)

> Revue de la documentation livrée pour US-019 (T01/T02/T03), sur les
> changements non commités de `sprint-2-mise-en-ligne`. Le runbook
> (`docs/sprint/runbook-workflow-infra-us019.md`, T03) a été rédigé **avant**
> l'atterrissage de T01/T02 (hypothèses H1/H2 explicitement déclarées dans son
> en-tête). Cette revue vérifie qu'il colle bien aux fichiers réellement
> livrés (`infra/terraform/versions.tf`, `.github/workflows/deploy-infra.yml`).
>
> **Mise à jour (2026-08-28)** — re-run du gate suite à un correctif ciblé sur
> les deux findings bloquants du run précédent (même cause racine :
> `AWS_ENDPOINT_URL_S3` absent). Voir « Re-vérification (2026-08-28) » en fin
> de section pour le nouveau verdict ; les findings d'origine sont conservés
> ci-dessous, annotés **RÉSOLU**, pour l'historique.

## Périmètre inspecté

- `docs/sprint/runbook-workflow-infra-us019.md` (T03)
- `infra/terraform/README.md` §Backend d'état (T01)
- `infra/terraform/versions.tf` (T01)
- `.github/workflows/deploy-infra.yml` (T02)
- `infra/terraform/terraform.tfvars.example`
- `docs/decisions/decisions-techniques.md` (DT-003 amendée, DT-019 actée, DT-025)
- `docs/sprint/exec-plan.md` (§US19.1 à US19.7 — 7 critères d'acceptation US-019)

## Findings

### [Bloquant → **RÉSOLU (2026-08-28)**] Le backend R2 n'est jamais atteignable en CI — `AWS_ENDPOINT_URL_S3` n'est référencé nulle part dans `deploy-infra.yml`, alors que le HCL en dépend structurellement
- **Localisation** : `.github/workflows/deploy-infra.yml` (jobs `guard`, `plan`,
  `apply`) vs `infra/terraform/versions.tf` (bloc `backend "s3"`) et
  `infra/terraform/README.md` §Backend d'état / §Endpoint R2 fourni HORS dépôt.
- **Constat d'origine** : `versions.tf` omet délibérément `endpoints.s3` du bloc
  `backend "s3"` (choix documenté : la valeur contient l'`ACCOUNT_ID`, donc elle
  n'est **pas committée** et doit être fournie au moment de l'`init`, via
  `AWS_ENDPOINT_URL_S3` ou `-backend-config=backend.hcl`). Le README documente
  correctement ce mécanisme — **mais uniquement pour un `terraform init` joué
  à la main par un humain** (§Bootstrap, §Migration `local`→R2, §Dry-run
  local). Aucun des deux jobs `plan`/`apply` de `deploy-infra.yml` ne définit
  `AWS_ENDPOINT_URL_S3` avant `terraform init -input=false`, ce qui aurait fait
  échouer le premier run réel du job `plan` en CI.
- **Vérification de la résolution** : relecture du `deploy-infra.yml` actuel —
  le job `plan` (bloc `env:`, lignes ~109-123) et le job `apply` (bloc `env:`,
  lignes ~203-209) définissent désormais tous deux
  ```yaml
  AWS_ENDPOINT_URL_S3: https://${{ secrets.CLOUDFLARE_ACCOUNT_ID }}.r2.cloudflarestorage.com
  ```
  dérivé du secret `CLOUDFLARE_ACCOUNT_ID` déjà présent et déjà vérifié par le
  job `guard` — **aucun nouveau secret introduit**, cohérent avec l'option (a)
  suggérée par le finding d'origine. Le commentaire en tête de fichier
  (§SECRETS) n'a volontairement pas été étendu à un 5e secret puisqu'il n'y en
  a pas de nouveau — cohérent. Le mécanisme correspond exactement à ce que le
  README documente pour l'usage local (`export AWS_ENDPOINT_URL_S3=...`),
  transposé en CI par dérivation d'un secret déjà gardé. **Finding levé.**

### [Bloquant → **RÉSOLU (2026-08-28)**] Le runbook (T03) omet l'export `AWS_ENDPOINT_URL_S3` dans sa propre procédure de migration `local` → R2, alors que le README (T01) en liste explicitement trois
- **Localisation** : `docs/sprint/runbook-workflow-infra-us019.md`, §1
  « Migration du state `local` → R2 », étape 2 — comparé à
  `infra/terraform/README.md` §Migration `local` → R2 (« Procédure, une fois
  le bucket bootstrapé et les 3 exports en place »), qui liste bien
  `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` **et** `AWS_ENDPOINT_URL_S3`.
- **Constat d'origine** : le runbook ne mentionnait que 2 exports
  (`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`), omettant
  `AWS_ENDPOINT_URL_S3`, pourtant indispensable pour que
  `terraform init -migrate-state` atteigne effectivement le bucket R2.
- **Vérification de la résolution** : le runbook actuel (§1, sous-section
  « Migration du state `local` → R2 », étape 1 puis étape 2) liste désormais
  les **trois** exports :
  ```bash
  export AWS_ACCESS_KEY_ID="<R2 Access Key ID>"
  export AWS_SECRET_ACCESS_KEY="<R2 Secret Access Key>"
  export AWS_ENDPOINT_URL_S3="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"
  ```
  avec la phrase d'avertissement associée (« Sans `AWS_ENDPOINT_URL_S3`,
  `terraform init` viserait AWS S3 (et non R2) et échouerait ») et une note
  complémentaire précisant que « le workflow CI dérive cet endpoint du secret
  `CLOUDFLARE_ACCOUNT_ID` » — cohérent avec le correctif du `deploy-infra.yml`
  vérifié ci-dessus. L'étape 1 (avant les exports) précise en outre
  explicitement que le bloc `backend` « n'embarque pas `endpoints.s3` »,
  cohérence renforcée avec `versions.tf`/README. Le runbook liste maintenant
  bien les « 3 exports », aligné avec le README. **Finding levé.**

### [Suggestion — toujours ouverte] Retenue de l'artefact `tfplan` — le runbook indique « 90 jours » par défaut alors que le workflow fixe explicitement `retention-days: 5`
- **Localisation** : `docs/sprint/runbook-workflow-infra-us019.md` §2.3
  (« artefact `tfplan` (conservé selon la rétention par défaut des artefacts
  GitHub Actions, 90 jours sauf configuration différente) ») vs
  `.github/workflows/deploy-infra.yml`, step « Archiver le plan » —
  `retention-days: 5`.
- **Constat** : inchangé par le correctif — ni le runbook ni le YAML n'ont été
  touchés sur ce point précis. La formulation du runbook reste techniquement
  couverte par la clause « sauf configuration différente », donc pas fausse au
  sens strict, mais elle induit en erreur un lecteur pressé sur un point qui
  touche le critère d'acceptation 5 (traçabilité) : l'artefact `tfplan` d'un
  run donné ne sera en réalité disponible que **5 jours**, pas 90.
- **Correction attendue (inchangée)** : remplacer par « conservé 5 jours
  (`retention-days: 5`, configuré explicitement dans `deploy-infra.yml`) ».
  Non bloquante — n'invalide pas le mapping du critère 5 lui-même.

### [Suggestion — toujours ouverte, hors périmètre d'écriture] DT-019 (journal de décisions) présente un exemple de bloc `backend "s3"` avec `endpoints` inline (placeholder `<ACCOUNT_ID>`), alors que le HCL réellement livré omet ce bloc
- **Localisation** : `docs/decisions/decisions-techniques.md`, entrée
  [DT-019], amendement du 2026-08-26 (bloc de code cité) — comparé à
  `infra/terraform/versions.tf` réel, qui n'a pas de sous-bloc `endpoints`.
- **Constat** : inchangé par le correctif (le journal de décisions n'a pas été
  modifié sur ce point). Toujours une divergence entre l'exemple de code cité
  dans le journal et le code effectivement livré — pas un défaut de la doc
  opérationnelle (README/runbook, corrects), signalé pour information. Journal
  en lecture seule pour ce gate ; à la discrétion du TechLead.
- **Correction attendue** : aucune action de ma part ; recommandation
  inchangée au TechLead.

## Points vérifiés — conformes, aucun écart relevé

- **Noms des jobs** (`guard`/`plan`/`apply`), **input `mode`**
  (`plan-only`/`plan-and-apply`, défaut `plan-only`), **Environment
  `infra-apply`** (job `apply`), **`concurrency`**
  (`cancel-in-progress: false`) : tous conformes entre le runbook et
  `deploy-infra.yml` réel.
- **Noms des secrets** : `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` — identiques entre le runbook
  (§E-A/E-C), le README, `terraform.tfvars.example` et le YAML réel. Le job
  `guard` continue de ne vérifier que ces 4 secrets — cohérent avec le choix
  confirmé de ne **pas** introduire de 5e secret pour l'endpoint (dérivé de
  `CLOUDFLARE_ACCOUNT_ID`, déjà couvert par `guard`).
- **Garde-fou anti state-vide** (échec si `backend.type == local`) : décrit
  fidèlement dans le runbook (§0, §3 critère 6) et présent identiquement dans
  les deux jobs `plan`/`apply` du YAML réel.
- **Pas de `terraform destroy` exposé**, **`apply` rejoue le plan archivé**
  (`terraform apply tfplan`, pas de re-plan), **secrets lus en `env:` de
  step** (jamais interpolés dans un `run:`/`if:`) : conformes au YAML réel.
  L'ajout de `AWS_ENDPOINT_URL_S3` respecte la même règle (lu en `env:` de
  job, jamais `echo`é ; sa valeur dérive d'un secret mais n'est pas un secret
  au sens strict — c'est une URL prévisible connaissant l'account id — le
  workflow ne la traite pas différemment des autres `env:` non sensibles, pas
  d'incohérence relevée).
- **Procédure `terraform init -migrate-state`** (README §Migration `local` →
  R2) : cohérente avec l'avertissement « ne migrer qu'un state sain », le
  contrôle post-migration (`terraform state list`), et le caractère
  strictement humain/hors-workflow de cette opération — bien répercuté dans
  le runbook, **désormais avec les 3 exports alignés** (cf. finding levé
  ci-dessus).
- **Mapping des 7 critères d'acceptation US-019** (runbook §3) : complet,
  chaque critère associé à un mécanisme réel du YAML/HCL et à une procédure de
  vérification concrète. Vérification croisée avec le YAML réel : les
  mécanismes cités (déclenchement `workflow_dispatch` seul, `plan -out=tfplan`
  + résumé + artefact, `environment: infra-apply`, state R2 vide/no-import,
  `github.actor`/horodatages, garde-fou backend≠local, secrets non loggés)
  correspondent tous à du code effectivement présent — à l'exception du point
  de détail sur la rétention d'artefact (suggestion toujours ouverte, ne remet
  pas en cause le mapping du critère 5 lui-même). Le critère 6 (state R2
  partagé, garde-fou anti-vide) est désormais **effectivement atteignable**
  puisque le `init` peut aboutir en CI (résolution du finding 1).
- **DT-003 amendée** : la description de l'« exception unique et cadrée »
  (workflow_dispatch strict, plan avant apply, Environment protégé, no-destroy,
  backend R2 obligatoire, secrets non loggés) est reprise à l'identique dans
  le runbook (§0) et dans les commentaires en tête de `deploy-infra.yml` —
  aucune divergence.
- **DT-019 actée** (hors l'exemple de code relevé en suggestion) : le choix
  backend R2/S3-compatible, `use_lockfile` (Terraform ≥ 1.10, sans DynamoDB),
  les deux jeux de secrets distincts, le bootstrap hors state du bucket
  `pumas-tfstate-sandbox`, et la réserve sur le verrouillage natif S3↔R2 sont
  tous fidèlement repris dans le runbook (§1 E-B/E-C, réserve en fin de §1) et
  dans le README.
- **DT-025** : la topologie exacte du workflow (deux jobs séquentiels `plan`
  puis `apply`, gate d'approbation par Environment, `mode` de dispatch,
  secrets requis, traçabilité, périmètre sans `destroy`) correspond point par
  point à ce qui est décrit dans le runbook §0 et au YAML livré.
- **Aucun `cloudflare_record`/`cloudflare_tunnel`/
  `cloudflare_workers_custom_domain`** dans le HCL livré (vérifié par
  recherche dans `infra/terraform/`) : cohérent avec l'affirmation du runbook
  et du README sur la non-destruction de l'existant (critère 4).
- **`terraform.tfvars.example`** : rappelle correctement que le backend R2 se
  configure hors `*.tfvars` (variables d'environnement), avec les 3 exports
  listés correctement, désormais **cohérent avec le runbook** (les deux
  documents listent identiquement les 3 exports).
- **README ↔ YAML ↔ runbook sur le mécanisme d'endpoint** (point de contrôle
  spécifique à ce re-run) : les trois documents décrivent la **même** logique
  — endpoint non committé car il contient l'`ACCOUNT_ID`, fourni via
  `AWS_ENDPOINT_URL_S3` ; le README documente l'usage humain/local (export
  manuel), le runbook documente les deux (export manuel pour la migration,
  dérivation automatique en CI), le YAML implémente la dérivation en CI depuis
  `secrets.CLOUDFLARE_ACCOUNT_ID`, `versions.tf` documente en commentaire
  pourquoi le bloc `backend` reste statique. Aucune contradiction entre les
  quatre sources.

## Re-vérification (2026-08-28)

Correctif appliqué et vérifié par lecture directe des fichiers réels :

1. `.github/workflows/deploy-infra.yml` — `AWS_ENDPOINT_URL_S3` posé dans
   l'`env:` des jobs `plan` **et** `apply`, dérivé de
   `secrets.CLOUDFLARE_ACCOUNT_ID` (déjà gardé par `guard`), avec un
   commentaire explicite justifiant le choix. Aucun nouveau secret requis.
2. `docs/sprint/runbook-workflow-infra-us019.md` — §1 « Migration du state
   `local` → R2 » liste désormais les 3 exports (`AWS_ACCESS_KEY_ID`,
   `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`), avec avertissement sur les
   conséquences de son omission et précision que le bloc `backend` n'embarque
   pas `endpoints` — aligné mot pour mot avec le README.

Les deux findings bloquants du run précédent portaient sur une seule et même
cause racine (endpoint R2 manquant) et sont tous deux **levés**. Aucune
nouvelle incohérence doc↔code n'a été introduite par le correctif : le
mécanisme de dérivation de l'endpoint est décrit de façon cohérente entre
`versions.tf`, `README.md`, le runbook et `deploy-infra.yml`. Les deux
suggestions non bloquantes du run précédent (rétention 90j vs 5j ; exemple
`endpoints` inline dans DT-019) restent ouvertes mais n'ont jamais été
qualifiantes pour le verdict.

## Verdict

**✅ VERT**

Les deux findings bloquants du run précédent (cause racine unique : absence de
`AWS_ENDPOINT_URL_S3` en CI et dans la procédure de migration manuelle du
runbook) sont **résolus et vérifiés** : le workflow `deploy-infra.yml` fournit
désormais l'endpoint R2 aux jobs `plan` et `apply` par dérivation du secret
`CLOUDFLARE_ACCOUNT_ID` déjà présent, et le runbook aligne sa procédure de
migration sur les « 3 exports » déjà documentés par le README. Le mapping des
7 critères d'acceptation US-019, DT-003 (amendée), DT-019 et DT-025 restent
fidèlement reflétés, et la cohérence croisée README/runbook/YAML/`versions.tf`
sur le mécanisme d'endpoint a été spécifiquement recontrôlée sans écart.
Il subsiste deux suggestions non bloquantes (rétention d'artefact affichée à
90 jours au lieu de 5 ; exemple de code `endpoints` inline dans DT-019
divergent du HCL livré) — cosmétiques, à la discrétion du TechLead, ne
remettant pas en cause le verdict.
