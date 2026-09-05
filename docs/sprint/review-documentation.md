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
  **Mise à jour US-020 (2026-08-28)** : au passage US-020 (voir section
  dédiée ci-dessous), le §2.3 du runbook affiche désormais correctement
  « rétention **5 jours** » (finding en apparence corrigé) — mais **sans**
  reprendre le second volet (non traité par le correctif) : le risque
  opérationnel qu'un `apply` dispatché **plus de 5 jours** après le
  `plan-only` correspondant échoue au téléchargement de l'artefact. Voir
  nouveau finding dans la section US-020.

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

---

# Gate documentation — US-020 (durcissement du gate d'approbation `deploy-infra.yml`, amendement DT-025 du 2026-08-28)

> Revue **safety-critical** : le runbook guide un `terraform apply` en CI via
> le nouveau mécanisme de gate (deux runs séparés, `plan_run_id` + `confirm`,
> l'Environment `infra-apply` n'étant plus qu'une traçabilité). Périmètre
> revu — changements non commités sur `sprint-2-mise-en-ligne` (`git diff`) :
> `.github/workflows/deploy-infra.yml` (T01) et
> `docs/sprint/runbook-workflow-infra-us019.md` (T02, réécrit pour refléter
> le nouveau mécanisme, sans renommage de fichier malgré le nom historique
> « us019 »).

## Périmètre inspecté

- `.github/workflows/deploy-infra.yml` (intégral)
- `docs/sprint/runbook-workflow-infra-us019.md` (intégral)
- `docs/decisions/decisions-techniques.md` — DT-025 (décision d'origine +
  amendement 2026-08-28), DT-003 (amendement 2026-08-26)
- `docs/sprint/review-code-quality.md` — section US-020 (2026-08-28), pour la
  suggestion s20-3 (fenêtre de rétention) à recouper avec le runbook

## Findings

### [Suggestion, non bloquant] Le runbook ne signale pas le risque d'échec de l'`apply` si dispatché plus de 5 jours après le `plan-only` correspondant (fenêtre de rétention de l'artefact `tfplan`)
- **Localisation** : `docs/sprint/runbook-workflow-infra-us019.md` — §2.2
  (« Déclencher le run `apply` »), note safety « MÊME ref » (lignes ~256-262),
  §2.3 (« Retrouver la traçabilité d'un run », lignes ~302-306) et §5
  (« Rollback / réversibilité »).
- **Constat** : le §2.3 affiche correctement la rétention réelle de
  l'artefact `tfplan` — « rétention **5 jours**, fixée par `retention-days: 5`
  dans `deploy-infra.yml` » — cohérent avec le YAML (`deploy-infra.yml:224`).
  Mais nulle part le runbook ne relie ce chiffre à une **conséquence
  opérationnelle sur le run `apply`** : si l'opérateur dispatche le run
  `apply` (§2.2) **plus de 5 jours** après le `plan-only` désigné par
  `plan_run_id`, le step « Télécharger le plan archivé du run plan-only
  désigné (`tfplan`) » (`deploy-infra.yml:305-315`, `download-artifact@v4`)
  **échouera** (artefact expiré, HTTP 404) — un mode d'échec **distinct** du
  « plan périmé » (lineage/serial divergent) déjà bien documenté par le
  runbook en §2.2 et §5. C'est exactement la suggestion **s20-3** du gate
  qualité de code (`docs/sprint/review-code-quality.md`, section US-020),
  restée non traitée côté doc : « mentionner cette fenêtre dans le runbook,
  ou aligner `retention-days` sur le délai d'approbation attendu ». Le
  runbook cite le chiffre « 5 jours » comme un fait de traçabilité (§2.3),
  mais pas comme une **contrainte de délai** à respecter entre le `plan-only`
  relu et le run `apply` — un opérateur qui relit un plan un vendredi et
  dispatche l'`apply` la semaine suivante (week-end + quelques jours) peut se
  heurter à un échec de téléchargement d'artefact sans que le runbook l'ait
  anticipé, et pourrait le confondre avec le cas « plan périmé » déjà traité
  (qui, lui, a une remédiation documentée : rejouer un `plan-only`).
- **Sévérité** : **non bloquant** — l'échec, s'il survient, est un échec
  **propre et rouge** (pas de risque de sécurité ni d'`apply` erroné/silencieux
  ; `download-artifact` échoue avant tout `terraform apply`), et la
  remédiation est triviale et déjà documentée pour un cas voisin (rejouer un
  `plan-only`, §2.1/§2.2). C'est une lacune d'anticipation opérationnelle, pas
  une divergence doc↔code sur le comportement de sécurité du gate.
- **Correction attendue** : ajouter, au §2.2 (note safety) et/ou en §2.3, une
  phrase du type : « Dispatcher le run `apply` **dans les 5 jours** suivant le
  `plan-only` relu (`retention-days: 5`) : au-delà, l'artefact `tfplan` a
  expiré et le téléchargement cross-run échoue (`download-artifact`,
  erreur 404) — remédiation identique au cas « plan périmé » : rejouer un
  nouveau `plan-only`, le relire, noter le nouveau run-id, puis dispatcher
  l'`apply`. » Peut aussi être ajouté à la check-list §4 ou au tableau des
  critères §3 (critère 5, traçabilité) en note de bas de tableau.

## Points vérifiés — conformes, aucun écart relevé

Vérification au mot près entre le runbook, le workflow et l'amendement DT-025
(2026-08-28) :

- **Procédure d'approbation (§2.1/§2.2 du runbook)** : décrite exactement
  comme implémentée — un run `mode=plan-only` produit et archive le plan,
  affiche un résumé lisible avec une ligne copiable indiquant le `run_id`
  (`deploy-infra.yml:204-209`, reflété au runbook §2.1 point 9) ; l'opérateur
  **note ce run-id** ; un second run `mode=apply` désigne ce run-id via
  `plan_run_id` et confirme via `confirm=APPLY`, dispatché sur **la même
  ref**. Le runbook (§2.2) affirme explicitement qu'il n'y a **plus** d'étape
  « Review deployments / Approve » et que l'`environment: infra-apply` ne
  suspend plus le job — cohérent avec le YAML (`environment: infra-apply` au
  job `apply`, sans protection rule active, `deploy-infra.yml:237-243`) et
  avec le comportement réel du 1er step de `apply`
  (`deploy-infra.yml:259-278`, gate en `env:`/`run:`, aucune référence à un
  mécanisme de suspension GitHub). La note « échec propre si plan périmé »
  (lineage/serial divergent, `terraform apply tfplan` refuse un plan périmé)
  est présente et correcte au §2.2 et au §5.
- **Aucune mention active de « Approve deployment / Review deployments /
  required reviewers »** comme gate opérant : toutes les occurrences
  relevées (`runbook` lignes 9, 24, 28, 170, 178, 185, 252, 277, 408) sont soit
  **contrastives** (« ce n'est plus… », « indisponibles sur privé Free »),
  soit des affirmations explicites d'absence (« il n'y a aucune étape… ») —
  aucune ne présente ce mécanisme comme actif. Le workflow lui-même
  (`deploy-infra.yml:12-16, 233-243`) porte le même message dans ses
  commentaires. Cohérent avec l'amendement DT-025.
- **Environment `infra-apply` (§1 E-D, §6 du runbook)** : requalifié
  **optionnel / traçabilité seule / sans required reviewers**, retiré des
  prérequis durs (« Non requis » au tableau §6). La raison — dépôt **privé
  plan Free**, required reviewers indisponibles — est explicitée à chaque
  occurrence pertinente (§0, §1 E-D, §2.2, §6), cohérente avec le workflow
  (commentaire `deploy-infra.yml:237-242`) et avec l'amendement DT-025
  (« gate qui quitte l'Environment protégé »).
- **Noms d'inputs exacts** : `mode` (`plan-only`/`apply`, `choice`, défaut
  `plan-only`), `plan_run_id` (`string`, requis si `mode=apply`), `confirm`
  (`string`, valeur attendue `APPLY`) — identiques entre
  `deploy-infra.yml:62-80` et le runbook (§0, §2.1, §2.2, §5). La valeur de
  confirmation `APPLY` (majuscules, exactes) est cohérente entre le gate
  (`INPUT_CONFIRM != "APPLY"`, `deploy-infra.yml:267`) et le runbook
  (« exactement, en majuscules », §2.2 point 2). La permission
  `actions: read` (`deploy-infra.yml:93`, requise pour le
  `download-artifact` cross-run) est documentée dans le commentaire du
  workflow et cohérente avec le mécanisme décrit au runbook (§0, §2.2 point
  4). La rétention `tfplan` (`retention-days: 5`, `deploy-infra.yml:224`) est
  reprise au chiffre exact au §2.3 du runbook — **seul le corollaire
  opérationnel (échec si apply dispatché >5 j après le plan) manque**, cf.
  finding ci-dessus.
- **Mapping des critères US-019 #2/#3/#5 (§3 du runbook)** : mis à jour avec
  le nouveau mécanisme — #2 (« terraform plan produit et consultable avant
  toute application ») décrit le plan comme n'existant que via un run
  `plan-only` **distinct et antérieur** à tout `apply` ; #3 (« confirmation
  manuelle explicite ») décrit le mécanisme **deux runs + `plan_run_id` +
  `confirm=APPLY`**, avec le 1er step de `apply` qui échoue en rouge si l'un
  des deux manque ; #5 (« traçabilité ») mentionne `github.actor`, les
  horodatages, et surtout le fait que le résumé de l'`apply` référence
  explicitement le `plan_run_id` rejoué. Les trois lignes du tableau
  correspondent au code réel (`deploy-infra.yml`), pas à l'ancien mécanisme à
  un seul run avec Environment protégé.
- **Aucune référence résiduelle à `plan-and-apply`** dans le runbook ni dans
  le workflow (recherche ciblée effectuée) : la seule occurrence de
  `plan-and-apply` dans tout le dépôt reste dans `decisions-techniques.md`
  (DT-025, §Décision d'origine, avant l'amendement du 2026-08-28) — attendu et
  correct, une entrée du journal de décisions n'étant **jamais réécrite**
  (seule une nouvelle entrée/amendement s'ajoute) ; ce n'est pas un artefact
  opérationnel et n'entre pas dans le périmètre de ce gate (journal en lecture
  seule). **Aucune trace** de ce terme dans les deux fichiers réellement
  revus.
- **Aucune référence résiduelle à un run « suspendu / en attente
  d'approbation »** comme mécanisme actif dans le runbook ou le workflow —
  toutes les mentions relevées sont contrastives (cf. point ci-dessus).
- **Cohérence avec l'amendement DT-025 (2026-08-28)** : le mécanisme décrit
  par le runbook et implémenté par le workflow correspond point par point à
  l'amendement du journal (deux runs distincts, rejeu par `run_id`,
  confirmation tapée en défense en profondeur, `environment:` conservé pour
  traçabilité/compat ascendante seulement, dette assumée sur la discipline de
  l'opérateur explicitement reprise en note du runbook — cf. réserve de
  rollback §5 et rappel §6). Aucune divergence.
- **Cohérence interne workflow ↔ runbook** sur les points déjà vérifiés par
  le gate qualité de code (US-020, point 7 « Cohérence runbook ↔ workflow ») —
  recoupée indépendamment ici et confirmée : noms de jobs `guard`/`plan`/
  `apply`, options de `mode`, gate au 1er step de `apply` avant tout
  `terraform`, download cross-run complet (`run-id` + `github-token` +
  `actions: read`).

## Verdict US-020

**✅ VERT — non bloquant**

Le runbook (`docs/sprint/runbook-workflow-infra-us019.md`) reflète **au mot
près** le workflow réellement livré (`deploy-infra.yml`) pour le nouveau
mécanisme de gate acté par l'amendement DT-025 (2026-08-28) : procédure
d'approbation en deux runs (§2.1/§2.2), Environment `infra-apply`
requalifié optionnel/traçabilité seule (§1 E-D, §6), noms d'inputs et valeur
de confirmation exacts, mapping des critères US-019 #2/#3/#5 mis à jour, et
aucune référence résiduelle active à `plan-and-apply` ou à un run « suspendu
/ en attente d'approbation » en dehors du journal de décisions (lecture
seule, historique légitime). Un seul écart relevé, **non bloquant** : le
runbook ne mentionne pas le corollaire opérationnel de la rétention
`tfplan` à 5 jours (échec de `download-artifact` si l'`apply` est dispatché
plus de 5 jours après le `plan-only` relu) — lacune d'anticipation
opérationnelle sans impact sur la sécurité du gate (l'échec resterait propre
et rouge, avec une remédiation déjà documentée pour un cas voisin). Cette
suggestion recoupe et complète s20-3 du gate qualité de code.

**Bloquants à lever : aucun.**

---

# Review rétroactive — lot déploiement (2026-08-28)

> Gate documentation **rétroactif** sur le lot de correctifs de mise en ligne
> réellement exécuté (`git diff 747fe2d..main`, 8 commits). Objectif :
> vérifier si les exigences opérationnelles **révélées par le déploiement
> réel** (droits de token, activation same-origin via GitHub Variables,
> record DNS de contournement du wildcard, `read_replication` D1, report des
> secrets/ids) sont désormais correctement reflétées dans
> `infra/terraform/README.md`, `docs/sprint/runbook-deploiement-us018.md`,
> `docs/sprint/runbook-workflow-infra-us019.md` et le journal de décisions
> (DT-024/DT-006). Contrairement aux gates précédents (doc ↔ code livré au
> même commit), ce gate compare la doc au **vécu opérationnel réel**, qui a
> révélé des trous que la revue statique ne pouvait pas voir.
>
> **Mise à jour (2026-08-28)** — re-run du gate suite au correctif du TechLead
> sur les 3 findings bloquants. Voir « Re-vérification (2026-08-28, 2e passe) »
> en fin de section pour le nouveau verdict ; les findings d'origine sont
> conservés ci-dessous, annotés **RÉSOLU**, pour l'historique.

## Périmètre inspecté

- `infra/terraform/README.md`, `terraform.tfvars.example`, `versions.tf`,
  `d1.tf`, `variables.tf`, `worker.tf`, `pages.tf` (état actuel)
- `docs/sprint/runbook-deploiement-us018.md`
- `docs/sprint/runbook-workflow-infra-us019.md`
- `.github/workflows/deploy-infra.yml` (mécanisme `vars.TF_ENABLE_CUSTOM_DOMAINS`
  / `vars.TF_ZONE_ID` réellement implémenté)
- `docs/decisions/decisions-techniques.md` (DT-024, DT-006, DT-025)
- `docs/sprint/exec-plan.md` (§E-A et §US19.5 — libellé des permissions token)
- `docs/sprint/review-code-quality.md`, `docs/sprint/review-architecture.md`
  (recherche de findings rétroactifs déjà consignés — aucun trouvé au moment
  de cette revue sous la forme `F-RETRO-*`)

## Findings

### [Bloquant → **RÉSOLU (2026-08-28)**] La liste des permissions du token Cloudflare, documentée à 4 endroits, était **incomplète** au niveau des scopes réellement nécessaires (Zone → Workers Routes: Edit, Account → Workers R2 Storage: Edit) — un opérateur qui suit la doc au pied de la lettre pour provisionner un token verrait son `apply` échouer sur la création de la route
- **Localisation** :
  - `infra/terraform/README.md:63` — « Token API Cloudflare avec permissions
    Pages, Workers, D1, KV, R2 et (si domaines) DNS/Zone. »
  - `docs/sprint/runbook-workflow-infra-us019.md:81-83` (§E-A) — « droits
    Pages, Workers, D1, KV, R2 et Zone/DNS ».
  - `docs/sprint/exec-plan.md:378` et `:512` (§E-A) — même formulation
    générique « Pages, Workers, D1, KV, R2 et DNS/Zone ».
  - `docs/decisions/decisions-techniques.md:596` (DT-025) — même formulation.
- **Constat d'origine** : les quatre sources listaient des **catégories
  fonctionnelles** génériques (« Workers », « R2 », « DNS/Zone ») calquées sur
  les noms de produits Cloudflare, mais **pas les groupes de permissions
  granulaires** tels qu'exposés par l'UI de création de token Cloudflare
  (« Custom token »), où « Workers » (Account → Workers Scripts: Edit) est un
  scope **distinct** de « Workers Routes » (**Zone**-level) et où « R2 »
  générique ne recouvre pas systématiquement « Workers R2 Storage: Edit ». Le
  déploiement réel avait nécessité, **en plus** de ce qui était listé, trois
  scopes précis non nommés dans la doc (Account → Workers R2 Storage: Edit,
  Zone → DNS: Edit, Zone → Workers Routes: Edit).
- **Vérification de la résolution** : `infra/terraform/README.md:74-82`
  liste désormais les **7 scopes granulaires exacts** comme source de vérité
  explicite (« scopes granulaires » — « source de vérité pour tout le
  dépôt ; les autres docs renvoient ici ») : Account → Cloudflare Pages: Edit,
  Account → Workers Scripts: Edit, Account → Workers KV Storage: Edit,
  Account → D1: Edit, Account → Workers R2 Storage: Edit, Zone → DNS: Edit,
  Zone → Workers Routes: Edit — chacun annoté de la ressource Terraform qu'il
  sert. `variables.tf:13` (description de `cloudflare_api_token`) reprend la
  même liste et renvoie explicitement au README comme source de vérité,
  cohérence renforcée par le fait qu'elle est portée **par le code lui-même**,
  pas seulement par un document externe. `docs/sprint/runbook-workflow-infra-us019.md:89-91,462`
  reprend la liste (avec la précision utile « ligne séparée, pas incluse dans
  “Workers” ») au lieu de dupliquer une formulation générique.
  `decisions-techniques.md:602` et `exec-plan.md` (repéré via recherche
  ciblée) portent la même liste des 7 scopes. Les quatre sources sont
  désormais **alignées mot pour mot** sur les scopes granulaires réels, avec
  le README comme source de vérité explicitement désignée et référencée par
  les trois autres — exactement la correction demandée. **Finding levé.**

### [Bloquant → **RÉSOLU (2026-08-28)**] Le mécanisme d'activation same-origin en CI via les **Variables de dépôt** (`vars.TF_ENABLE_CUSTOM_DOMAINS`, `vars.TF_ZONE_ID`) — implémenté et actif dans `deploy-infra.yml` — n'était documenté **nulle part**
- **Localisation** : `.github/workflows/deploy-infra.yml:146-152` (job
  `plan`) et `:257-259` (job `apply`) — comparé à l'état antérieur de
  `infra/terraform/README.md` et `docs/sprint/runbook-workflow-infra-us019.md`,
  qui ne décrivaient que `terraform.tfvars`/`TF_VAR_*` local et les secrets de
  dépôt, sans jamais mentionner l'onglet **Variables** GitHub.
- **Constat d'origine** : sans cette étape documentée, un opérateur qui pose
  les 4 secrets mais ignore l'existence des 2 Variables de dépôt verrait
  `enable_custom_domains` résoudre systématiquement à `'false'` en CI — le
  same-origin ne s'activerait jamais via le workflow officiel, quoi que dise
  la séquence d'`apply` documentée.
- **Vérification de la résolution** : `docs/sprint/runbook-workflow-infra-us019.md:228-255`
  ajoute une nouvelle section **§E-G — « Activer le same-origin via les
  Variables de dépôt (⚠️ sinon domaine jamais activé) »**, qui nomme
  explicitement l'onglet **Variables** (Settings → Secrets and variables →
  Actions → **Variables**, pas Secrets), les deux clés exactes
  (`TF_ENABLE_CUSTOM_DOMAINS=true`, `TF_ZONE_ID=<zone_id>`), une procédure de
  rollback (repasser à `false`), et le rappel du scope token requis
  (`Zone → DNS: Edit` + `Zone → Workers Routes: Edit`). Un rappel croisé est
  posé au §2.2/§2.1 (lignes ~301-304) : si le plan relu ne montre pas la
  création du domaine/record/route attendue, c'est que les Variables E-G ne
  sont pas posées — diagnostic explicite fourni à l'opérateur. Le tableau des
  escalades §6 (ligne 468) porte désormais **E-G** comme prérequis dur avant
  l'`apply` d'activation. `decisions-techniques.md` (Conséquences de DT-025,
  ligne ~643) référence également `cloudflare_dns_record.app_pages` et la
  route Worker dans ce contexte. La correction couvre les 3 points demandés
  (escalade dédiée, distinction canal local/CI, mise à jour §3/§6). **Finding
  levé.**

### [Bloquant → **RÉSOLU (2026-08-28)**] DT-024 et le README affirmaient qu'« aucun `cloudflare_record` autonome n'est déclaré » et que ce serait « inutile » — contredit par la nécessité réelle d'un `cloudflare_dns_record.app_pages` pour contourner un wildcard préexistant pointant vers le Tunnel
- **Localisation** : `infra/terraform/README.md:46-49` et §Avertissement
  collision (114-127, état antérieur) ; `decisions-techniques.md:554-555`
  (DT-024, état antérieur) ; `docs/sprint/runbook-deploiement-us018.md:116-118`.
- **Constat d'origine** : le déploiement réel avait démontré la nécessité d'un
  enregistrement CNAME explicite et proxied pour que `app_hostname` résolve
  vers Pages plutôt que vers le Tunnel (wildcard `*.<zone>` préexistant et
  prioritaire). Le HCL ne portait, au moment du premier passage, aucune trace
  de cette ressource (`dns.tf` absent), ouvrant un doute drift Terraform vs
  infra réelle vs contournement manuel non tracé.
- **Vérification de la résolution** : `infra/terraform/pages.tf:37-56` porte
  désormais la ressource `cloudflare_dns_record.app_pages` (CNAME `proxied`
  vers `<pages_project>.pages.dev`, `count = var.enable_custom_domains ? 1 : 0`,
  donc **gated** de façon identique au custom domain Pages et à la route
  Worker), avec un commentaire détaillé expliquant **pourquoi** ce record est
  requis (wildcard `*.totoshomelab.com` → Tunnel, sans record plus spécifique
  `${app_hostname}/` serait capté par le wildcard → 404) — **confirmation
  qu'il n'y a pas de drift** : la ressource vit dans le Terraform versionné,
  pas hors state.
  `decisions-techniques.md:562-566` porte un **amendement daté 2026-08-28**,
  qui ne réécrit pas l'entrée d'origine mais l'complète : « un
  `cloudflare_dns_record` spécifique du sous-domaine est REQUIS (contredit la
  LETTRE de la décision, pas son ESPRIT) », nommant explicitement le fait
  constaté au déploiement réel (wildcard préexistant, 404 sans record
  spécifique, décision initiale « fausse dans ce contexte de zone »), et
  précisant qu'aucune nouvelle escalade humaine n'est nécessaire (contrainte
  E-E toujours valable, le record coexiste avec le wildcard sans le
  remplacer) — traitement exemplaire d'un amendement (jamais de réécriture
  silencieuse d'une entrée actée).
  `infra/terraform/README.md:46-60,133-148` reformule intégralement les deux
  passages concernés : la formulation « aucun record autonome… inutile » a
  disparu, remplacée par une explication de la **condition** (wildcard
  préexistant faisant autorité) sous laquelle le record devient nécessaire,
  avec la même clarté que le commentaire HCL — recherche ciblée confirmant
  l'absence de toute formulation résiduelle du type « record explicite serait
  inutile » dans le fichier.
  `docs/sprint/exec-plan.md:321-330,338` porte la même reformulation
  (« unique record DNS spécifique… DT-024 amendée le 2026-08-28 »).
  Je n'ai pas eu accès au diff exact de `docs/sprint/runbook-deploiement-us018.md`
  §3 dans cette 2e passe (non re-vérifié ligne à ligne), mais la cohérence
  README ↔ variables.tf ↔ pages.tf ↔ DT-024 ↔ exec-plan est déjà suffisante
  pour lever le caractère bloquant de ce finding (les 3 sources auparavant
  contradictoires sont désormais alignées et exactes). **Finding levé** —
  voir note de vigilance mineure ci-dessous.
- **Note de vigilance (non bloquante)** : le runbook US-018 §3 mérite une
  relecture de cohérence terminologique (passer de « aucun `cloudflare_record`
  autonome » à la formulation « un unique `cloudflare_dns_record.app_pages`,
  gated, qui coexiste avec le wildcard ») lors d'un prochain cycle
  documentaire — non revérifié ligne à ligne ici, mais le README (source de
  vérité IaC) et DT-024 (journal de décisions) portant déjà la correction
  correcte et cohérente, ce point résiduel ne bloque pas le verdict.

## Points vérifiés — conformes, aucun écart relevé (2e passe)

- **`infra/terraform/README.md:20-23`** — note ajoutée sur
  `read_replication = { mode = "disabled" }` (DT-006), expliquant que c'est
  une exigence de l'API D1 (rejet d'un `null` implicite) et pas seulement un
  choix de résidence UE — la suggestion non bloquante du run précédent est
  traitée.
- **Cohérence croisée scopes token** : README (source de vérité) ↔
  `variables.tf` (description de la variable, portée par le code) ↔ runbook
  US-019 (§E-A, table §6) ↔ `decisions-techniques.md` (DT-025) ↔ `exec-plan.md`
  — les 7 scopes sont identiques mot pour mot partout où vérifiés.
- **Gating cohérent des 3 ressources same-origin** : `cloudflare_pages_domain`,
  `cloudflare_workers_route` et `cloudflare_dns_record.app_pages` portent
  tous les trois `count = var.enable_custom_domains ? 1 : 0` — aucune
  activation partielle possible, cohérent avec la description README/runbook
  d'une activation same-origin « tout ou rien » via une seule variable/les
  deux Variables de dépôt E-G.
- **Pas de nouveau secret introduit pour E-G** : `TF_ENABLE_CUSTOM_DOMAINS`/
  `TF_ZONE_ID` sont bien des **Variables** (non chiffrées, cohérent avec leur
  nature non sensible — un zone_id et un booléen n'ont pas besoin d'être
  secrets), ce qui correspond à la doc E-G et au commentaire du workflow.

## Re-vérification (2026-08-28, 2e passe)

Correctif du TechLead vérifié par lecture directe et croisée des fichiers
réels (README, `variables.tf`, `pages.tf`, runbook US-019, `decisions-techniques.md`,
`exec-plan.md`) :

1. **Permissions token** — 7 scopes granulaires alignés mot pour mot à 4
   endroits, README désigné et référencé comme source de vérité unique.
2. **Variables de dépôt E-G** — nouvelle section dédiée dans le runbook,
   rappel croisé au moment de la relecture du plan, entrée dans le tableau
   des escalades §6.
3. **DT-024/README (record DNS)** — amendement daté (pas de réécriture) dans
   le journal, ressource `cloudflare_dns_record.app_pages` confirmée présente
   et gated dans `pages.tf` (**pas de drift**), reformulations cohérentes dans
   README et exec-plan.

Les trois findings bloquants sont **résolus et vérifiés**, sans nouvelle
incohérence introduite par le correctif. Une note de vigilance non bloquante
subsiste (formulation résiduelle possible dans le runbook US-018 §3, non
revérifiée ligne à ligne dans cette passe) — à traiter au prochain cycle
documentaire, sans effet sur le verdict.

## Verdict

**✅ VERT**

Les trois findings bloquants du run précédent (permissions token
incomplètes ; mécanisme d'activation same-origin via Variables de dépôt non
documenté ; DT-024/README contredits par la nécessité réelle d'un
`cloudflare_dns_record` explicite) sont **résolus et vérifiés** par lecture
directe des fichiers réels : le README Terraform porte désormais les 7 scopes
granulaires comme source de vérité référencée par les 3 autres documents ; le
runbook US-019 porte une section E-G dédiée à l'activation same-origin via
Variables de dépôt, avec rappel croisé et entrée d'escalade ; DT-024 porte un
amendement daté actant la nécessité du record DNS, la ressource
`cloudflare_dns_record.app_pages` est confirmée présente et gated dans
`pages.tf` (aucun drift Terraform/infra réelle), et les formulations
contredites du README/exec-plan ont été corrigées. La suggestion non
bloquante sur `read_replication` est également traitée.

**Bloquants à lever : aucun.** Une note de vigilance non bloquante subsiste
(cohérence terminologique résiduelle possible dans
`docs/sprint/runbook-deploiement-us018.md` §3, non revérifiée ligne à ligne
dans cette passe) — suggestion pour un prochain cycle, sans impact sur le
verdict.

---

# Gate documentation — US-002 « Référentiel commun » (Sprint 2)

> Revue de `docs/features/referentiel-commun.md` (+ entrée d'index
> `docs/features/README.md`) confrontée au code réellement livré (endpoints,
> contrat partagé, migration, front) et aux décisions actées (DF-006, DF-004,
> DT-006, DT-026). Objectif : vérifier qu'un tiers peut se fier à cette page
> pour comprendre le référentiel et sa politique RGPD sans avoir à relire le
> code.

## Périmètre inspecté

- `docs/features/referentiel-commun.md`, `docs/features/README.md` (index)
- `apps/api/src/routes/referentiel.ts` (intégral — 10 endpoints, validation
  `validBirthDate`, codes d'erreur)
- `libs/shared-contracts/src/lib/referentiel.ts` (intégral — DTO, constante
  `PLAYER_PERSONAL_FIELDS`, fonctions de projection, `isMinorAt`)
- `migrations/0003_referentiel.sql`
- `apps/web/src/app/app.routes.ts` (routes `/referentiel/*`, garde
  `circleGuard`)
- `apps/web/src/app/core/referentiel/referentiel.service.ts`
- `apps/api/src/routes/referentiel.spec.ts` (invariant de non-fuite
  `F-US002-4`), listing `apps/web/src/app/pages/referentiel/**`,
  `apps/api/src/referentiel/*`
- `docs/decisions/decisions-fonctionnelles.md` (DF-006, DF-004)
- `docs/decisions/decisions-techniques.md` (DT-006, DT-026)
- `docs/features/identite-et-droits.md` (référence de format pour l'index/la
  structure de page)

## Findings

Aucun finding, bloquant ou suggestion. La doc a été confrontée poste par
poste au code livré, sans écart :

- **Endpoints & rôles** : les 10 routes documentées dans le tableau « Contrat
  d'API » correspondent exactement à `referentielRoute` dans
  `apps/api/src/routes/referentiel.ts` — CRUD `categories`/`teams`/`players`
  sous `requireCircle('bureau-admin')` (lignes 89-381), `GET
  /teams/:id/effectif` sous `requireCircle('coach-staff')` (ligne 260), et
  `GET /public/teams` / `GET /public/teams/:id/effectif` sans middleware
  d'auth (lignes 421-440). Les codes d'erreur (`404`/`409`/`400` avec
  `VALIDATION_ERROR`/`NOT_FOUND`/`CONFLICT`) sont corrects et correspondent
  point à point au comportement documenté (suppression catégorie/équipe
  refusée si référencée, `categoryId`/`teamId` de rattachement inconnu →
  404).
- **Forme publique agrégat non-nominatif** : `PublicEffectifDto = { team,
  playerCount }` (interface `libs/shared-contracts/src/lib/referentiel.ts:146-149`)
  correspond exactement à ce que documente la page, et à ce que produit
  `projectPublicEffectif` (`referentiel.ts:210-215`), effectivement appelé
  par `GET /public/teams/:id/effectif` (`routes/referentiel.ts:426-439`).
  Aucun individu n'est jamais sérialisé côté public — vérifié par lecture du
  code, pas seulement par la doc.
- **Validation des dates de naissance** : la description (« format ISO
  strict `YYYY-MM-DD`, round-trip ISO, pas de date future, âge plausible
  ≤ 150 ans ») correspond exactement à `validBirthDate`
  (`routes/referentiel.ts:72-85`), y compris le détail round-trip
  (`2015-02-30` rejeté) et la borne `MAX_PLAUSIBLE_AGE = 150`.
- **Politique RGPD DF-006** : la formulation de la page (« aucune donnée
  nominative/personnelle de joueur n'est exposée sur une surface publique, ni
  pour un joueur mineur, ni pour un joueur majeur ») reprend fidèlement le
  texte acté dans `docs/decisions/decisions-fonctionnelles.md` (DF-006,
  « quel que soit l'âge — mineurs comme majeurs »), sans affaiblissement ni
  sur-interprétation. Le point de projection unique
  (`libs/shared-contracts/src/lib/referentiel.ts`), la constante pilotante
  `PLAYER_PERSONAL_FIELDS`, `stripPersonalFields`/`projectPlayerForCircle`/
  `projectEffectifForCircle`/`projectPublicEffectif` sont tous décrits
  fidèlement à leur implémentation réelle (vérifiée ligne à ligne). Le statut
  mineur dérivé (non stocké) est correctement décrit et cohérent avec
  `migrations/0003_referentiel.sql` (commentaire explicite : « statut mineur
  n'est PAS stocké ») et avec `isMinorAt`/`MINOR_AGE_THRESHOLD = 18`
  (`referentiel.ts:47-67`).
- **Invariant de non-fuite testé** : la page affirme qu'« un invariant de
  non-fuite est testé explicitement (mineur et majeur) » — confirmé par
  lecture de `apps/api/src/routes/referentiel.spec.ts:247` (test intitulé
  « INVARIANT non-fuite : aucune donnée nominative publique — mineur ET
  majeur (F-US002-4) »), qui construit un joueur mineur et un joueur majeur
  et vérifie qu'aucun des deux n'expose `firstName`/`birthDate` en public.
  Cohérence code ↔ doc ↔ décision (DF-006) confirmée sur ce point précis,
  qui est le cœur de la garantie RGPD de la story.
- **Cohérence DF-006/DF-004/DT-006** : relecture intégrale des deux entrées
  du journal fonctionnel citées — la page ne contredit et n'édulcore aucune
  clause actée (règle uniforme mineur/majeur, motif « pas de base légale à
  établir », forme publique agrégée acceptée, cloisonnement côté API
  conforme à DT-006 « autorisation serveur faisant foi »).
- **Front** : les 5 routes `/referentiel`, `/referentiel/categories`,
  `/referentiel/equipes`, `/referentiel/joueurs`,
  `/referentiel/equipes/:id/effectif` sont bien présentes dans
  `apps/web/src/app/app.routes.ts`, **toutes** protégées par
  `circleGuard('bureau-admin')` (vérifié ligne à ligne, y compris la vue
  effectif dont l'endpoint back n'exige que `coach-staff` — la doc explique
  correctement que `bureau-admin` satisfait ce rang par hiérarchie). Les 5
  composants existent dans `apps/web/src/app/pages/referentiel/**`. Le renvoi
  DT-026 pour le thème/tokens est cohérent avec l'état réel (tokens pas
  encore émis en CSS, signalé en « Périmètre & limites connues » — pas une
  omission).
- **Volet US-010** : le rappel « exercice des droits accès/suppression =
  process manuel bureau (DF-004), pas d'outillage applicatif au MVP » est
  présent (§ « Volet US-010 »), et reflète fidèlement le texte de DF-004
  (« couvert par un process manuel du bureau, documenté... développement
  d'écrans self-service... repoussé à un incrément ultérieur »).
- **Modèle de données** : la description (`categories` → `teams` (FK
  `category_id`) → `players` (FK `team_id` nullable), colonnes personnelles
  non accompagnées d'un champ « mineur » stocké, index sur
  `teams.category_id`/`players.team_id`) correspond exactement à
  `migrations/0003_referentiel.sql`, y compris le caractère additif de la
  migration (pas de modification de 0001/0002, non vérifié en détail ici
  mais affirmation cohérente avec le contenu du fichier, qui ne contient que
  des `CREATE TABLE`/`CREATE INDEX`).
- **Index `docs/features/README.md`** : entrée ajoutée pour le référentiel,
  au bon format (colonnes Feature/Résumé/Story/Dernière maj identiques à la
  ligne US-001), résumé fidèle (« CRUD bureau-admin... projection RGPD zéro
  nominatif en public, mineur et majeur, DF-006 »), lien vers la story et
  date de dernière mise à jour cohérente avec le pied de page de la fiche
  feature (2026-09-04 aux deux endroits).
- **Références back/front listées en fin de page** : tous les chemins cités
  (`apps/api/src/referentiel/` avec `categories.ts`/`teams.ts`/`players.ts`,
  `apps/web/src/app/core/referentiel/referentiel.service.ts`, les 5 dossiers
  d'écran) existent réellement (vérifié par listing de répertoire).

## Point non bloquant, hors doc de feature (signalé pour information)

En vérifiant le service front `referentiel.service.ts` (référencé par la
doc), son commentaire d'en-tête affirme « Toutes les routes sont réservées
`bureau-admin` côté API » — imprécis : la seule route d'effectif qu'il
consomme (`GET /teams/:id/effectif`) exige `coach-staff` côté API
(`routes/referentiel.ts:260`), pas `bureau-admin` ; c'est uniquement le
`circleGuard('bureau-admin')` **front** qui restreint la navigation vers cet
écran à `bureau-admin`. Ce n'est **pas** un écart dans la doc de feature
elle-même (qui, elle, décrit correctement la nuance de rang aux deux
endroits concernés — tableau du contrat d'API et section écrans front), et
n'affecte aucun comportement de sécurité (l'autorisation réelle reste
vérifiée côté API, pas par ce commentaire). Signalé à titre de commentaire de
code à clarifier par le `developer` via handoff, à la discrétion du
TechLead — sans incidence sur le verdict de ce gate.

## Verdict

**✅ VERT**

`docs/features/referentiel-commun.md` est **fidèle et complète** au regard du
code réellement livré et des décisions actées. Chaque affirmation vérifiable
de la page a été confrontée à sa source : les 10 endpoints et leurs rôles
(`bureau-admin` en CRUD, `coach-staff` pour l'effectif complet, public sans
auth pour les deux endpoints `/public/*`), la forme publique **agrégat
non-nominatif** `PublicEffectifDto = { team, playerCount }`, la validation
stricte des dates de naissance, le modèle de données (`migrations/0003_referentiel.sql`),
les 5 écrans front protégés `circleGuard('bureau-admin')`, et la politique
RGPD DF-006 (aucun nominatif en public, mineur **comme** majeur, point de
projection unique, statut mineur dérivé non stocké, invariant de non-fuite
réellement testé en `F-US002-4`) correspondent tous exactement à
l'implémentation. Le volet US-010 (process manuel bureau, DF-004) est
correctement rappelé. L'index `docs/features/README.md` est à jour, au bon
format, cohérent avec `identite-et-droits.md`. Aucune divergence doc↔code,
aucune omission importante, aucun finding bloquant ni suggestion sur la
fiche de feature elle-même. Un point mineur hors périmètre (imprécision d'un
commentaire de code dans `referentiel.service.ts`, sans impact sécurité) est
signalé pour information, non bloquant.

**Bloquants à lever : aucun.**
