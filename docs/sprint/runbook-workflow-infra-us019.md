# Runbook — Workflow manuel de déploiement de l'infrastructure (US-019)

> Runbook opérationnel du workflow GitHub Actions **`deploy-infra.yml`**
> (`workflow_dispatch`, gate d'approbation = **deux runs séparés** : plan-only
> relu → apply qui rejoue ce plan). Story US-019 (durcissement US-020), cohérent
> avec [`decisions-techniques.md`](../decisions/decisions-techniques.md) —
> **DT-003 amendée** (assouplissement délimité de la frontière Terraform ↔ CI),
> **DT-019** (backend d'état R2 verrouillé) et **DT-025 amendée le 2026-08-28**
> (le gate quitte le GitHub Environment protégé — *required reviewers*
> indisponibles sur dépôt **privé Free** — pour un checkpoint au niveau du
> workflow : plan-only séparé + rejeu par run-id + `confirm=APPLY`). Doc
> **safety-critical** : une étape mal suivie peut faire recréer l'infra ou
> impacter le site/tunnel existants — suivre l'ordre à la lettre.

> **État (2026-08-28, US-020)** : ce runbook reflète le workflow
> `.github/workflows/deploy-infra.yml` **tel que durci par US-020** (gate deux
> runs). En cas de divergence sur un point dur (nom des jobs, nom d'un input —
> `mode`/`plan_run_id`/`confirm` —, secrets requis), se référer au fichier réel
> et signaler l'écart en review.

## 0. Résumé de la topologie (rappel DT-025, **amendée le 2026-08-28**)

> **Changement de gate (DT-025 amendée 2026-08-28)** : le dépôt est **privé sur
> plan Free** → les *required reviewers* d'un GitHub Environment y sont
> **indisponibles**. Le gate d'approbation passe donc au **niveau du workflow** :
> **deux runs séparés** (plan-only, puis apply qui **rejoue** le plan d'un run
> antérieur désigné par son **run-id** + une **confirmation tapée**). Ce n'est
> plus « un run suspendu que GitHub fait approuver », mais « relire le plan du
> run 1, PUIS dispatcher délibérément le run 2 qui rejoue ce plan précis ».

```
RUN 1 — workflow_dispatch (inputs.mode = plan-only)   [à relire]
   │
   ├─ job guard  : les secrets requis sont-ils présents ? (output has_secrets)
   └─ job plan   : needs guard · if has_secrets == 'true' && mode == 'plan-only'
          terraform init (backend R2) → fmt -check → validate → plan -out=tfplan
          → résumé dans $GITHUB_STEP_SUMMARY (avec la ligne copiable indiquant
            le run-id à reporter) + artefact `tfplan` uploadé
          → garde-fou : échoue si le backend n'est pas R2 (encore `local`)
   ⇒ NOTER le run-id de CE run (github.run_id, affiché dans le résumé)

RUN 2 — workflow_dispatch (inputs.mode = apply,           [rejeu délibéré]
                           plan_run_id = <run-id du RUN 1>,
                           confirm = APPLY)   ← MÊME ref que le RUN 1
   │
   ├─ job guard  : (idem)
   └─ job apply  : needs guard SEUL · if has_secrets && mode == 'apply'
          1er step = GATE : échoue en ROUGE si confirm != APPLY OU plan_run_id vide
          environment: infra-apply   ← traçabilité SEULE (Deployment history) —
                                        PAS le gate (protection rules indispo Free)
          terraform init (backend R2) + garde-fou backend != local
          download-artifact `tfplan` du RUN 1 (cross-run via run-id + github.token)
          → `terraform apply tfplan` (rejoue EXACTEMENT le plan relu — pas de
            re-plan ; un plan périmé est REFUSÉ → échec propre)
```

**Garde-fous durs, non négociables** (DT-003 amendée / DT-025 amendée) :
déclenchement `workflow_dispatch` **seul** (le vrai contrôle d'accès = seul le
mainteneur dispatche) ; plan **archivé et lisible avant** apply ; apply
**rejoue** le plan d'un run antérieur désigné (jamais de re-plan implicite ;
plan périmé refusé) ; **confirmation humaine explicite** = **deux runs séparés +
`plan_run_id` + `confirm=APPLY`** (le 1er step de `apply` échoue en rouge si
manquants) ; **pas de `terraform destroy`** exposé ; **backend R2 obligatoire**
(garde-fou anti state-vide) ; secrets **jamais loggés** ; **`concurrency`** = un
seul run infra à la fois. L'`environment: infra-apply` est **conservé pour la
seule traçabilité** — **il n'est plus le gate**.

---

## 1. Prérequis humains (opérationnels, escalades E-A..E-F de l'exec-plan)

Ces étapes sont **à jouer une seule fois** (sauf E-A/E-C si les credentials/
access keys sont renouvelés), **avant** le premier run réel `apply` du workflow
(hormis **E-D**, devenue **optionnelle** — voir ci-dessous). Tant qu'elles ne
sont pas toutes faites, le workflow doit rester utilisable **uniquement en
`plan-only`** (le job `guard`/le garde-fou backend protège contre un `apply`
prématuré, mais ne remplace pas la vigilance opérationnelle décrite ici).

### E-A — Token Cloudflare + secrets provider

- Générer/vérifier un **token API Cloudflare** avec les **scopes granulaires**
  (source de vérité : `infra/terraform/README.md` §« Ce que l'humain doit
  fournir ») — un token à catégories floues fait **échouer l'`apply`** sur la
  route ou le bucket média :
  - Account → **Cloudflare Pages**: Edit
  - Account → **Workers Scripts**: Edit
  - Account → **Workers KV Storage**: Edit
  - Account → **D1**: Edit
  - Account → **Workers R2 Storage**: Edit  ← bucket média (ligne séparée, pas incluse dans « Workers »)
  - Zone → **DNS**: Edit  ← record `cloudflare_dns_record` du sous-domaine (DT-024)
  - Zone → **Workers Routes**: Edit  ← route `${app_hostname}/api/*` (ligne séparée, pas incluse dans « Workers »)

  puis noter l'**account id**.
- Poser en **secrets du dépôt** GitHub (Settings → Secrets and variables →
  Actions → Repository secrets) :
  - `CLOUDFLARE_API_TOKEN`
  - `CLOUDFLARE_ACCOUNT_ID`

> Ce sont les **mêmes secrets** que ceux consommés par `cd.yml` (DT-020) — pas
> de duplication de nom, un seul jeu de credentials provider pour tout le repo.

### E-B — Bootstrap du bucket d'état R2 (chicken-and-egg, DT-019)

Le bucket qui héberge le state Terraform doit **préexister**, créé **hors** de
ce state (sinon un `apply` qui le créerait lui-même serait paradoxal — et le
supprimerait au `destroy`, si un jour il existait) :

1. Créer le bucket dédié `pumas-tfstate-sandbox` (résidence UE : `weur`/`eeur`,
   DT-006), **distinct** du bucket média `pumas-media-sandbox` (DT-004) —
   via le dashboard Cloudflare **ou** `wrangler r2 bucket create pumas-tfstate-sandbox`.
2. Vérifier que ce bucket **n'est jamais** référencé comme ressource
   `cloudflare_r2_bucket` dans `infra/terraform/*.tf` (il est hors state par
   construction — c'est le rôle du backend, pas une ressource applicative).

### E-C — R2 Access Keys (secrets du backend, distincts du token provider)

1. Générer une paire de **R2 Access Keys** (Access Key ID + Secret Access Key)
   dans le dashboard Cloudflare (R2 → Manage R2 API Tokens), avec les droits
   d'écriture sur `pumas-tfstate-sandbox` uniquement (principe du moindre
   privilège).
2. Poser en **secrets du dépôt** :
   - `AWS_ACCESS_KEY_ID`
   - `AWS_SECRET_ACCESS_KEY`

> **Ne pas confondre** avec `CLOUDFLARE_API_TOKEN` (E-A) : le backend d'état
> (compatible S3) s'authentifie avec ces R2 Access Keys, **pas** avec le token
> provider Cloudflare (DT-019, amendement 2026-08-26). Deux jeux de secrets
> distincts, tous deux **secrets de dépôt**, jamais commités, jamais loggés.

### Migration du state `local` → R2 (`terraform init -migrate-state`)

**À faire une seule fois**, en local, par l'humain, **avant** le premier run
du workflow (le workflow ne fait **jamais** cette migration lui-même) :

1. S'assurer que le bloc `backend "s3" { ... }` (bucket `pumas-tfstate-sandbox`,
   `region = "auto"`, `use_lockfile = true`, `skip_*` R2 — cf.
   `infra/terraform/README.md §Backend d'état` livré par US019-T01) a bien
   remplacé `backend "local" {}` dans `infra/terraform/versions.tf`.
   **Note** : le bloc `backend` **n'embarque pas** `endpoints.s3` (bloc statique,
   account id jamais committé) — l'endpoint R2 est fourni **par l'environnement**
   (`AWS_ENDPOINT_URL_S3`, cf. étape 2).
2. Exporter en local les trois variables d'environnement du backend R2 (E-C) :
   ```bash
   export AWS_ACCESS_KEY_ID="<R2 Access Key ID>"
   export AWS_SECRET_ACCESS_KEY="<R2 Secret Access Key>"
   export AWS_ENDPOINT_URL_S3="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"
   ```
   Sans `AWS_ENDPOINT_URL_S3`, `terraform init` viserait AWS S3 (et non R2) et
   échouerait. Le workflow CI dérive cet endpoint du secret `CLOUDFLARE_ACCOUNT_ID`.
3. Depuis `infra/terraform/`, lancer :
   ```bash
   terraform init -migrate-state
   ```
   Terraform détecte le changement de backend et propose de **copier** le
   state existant (`terraform.tfstate` local) vers le nouveau backend R2.
   **Répondre « yes »**.
4. **Avertissement dur (safety-critical)** : ne migrer **qu'un state sain**.
   - Si un `apply` local a **déjà eu lieu** (des ressources Cloudflare
     existent réellement — D1/KV/R2/Pages/route), il est **impératif** de
     migrer **CE state existant**, pas de repartir d'un state vide. Un state
     vide + un futur `apply` **recréerait** ces ressources (au mieux échec sur
     nom déjà pris côté Cloudflare, au pire duplication/erreur).
   - Vérifier après migration que `terraform state list` (contre le backend
     R2) retourne bien les ressources attendues, **avant** de considérer la
     bascule terminée.
5. Une fois la migration confirmée, le fichier `terraform.tfstate` local
   devient obsolète (il reste `.gitignore`-é, ne jamais le recommiter) ; le
   state de référence est désormais **exclusivement** celui du bucket R2.

> **Réserve sur le verrouillage** (DT-019) : au **premier** `apply` réel via
> R2, valider que `use_lockfile` fonctionne réellement (ex. lancer
> volontairement un second run concurrent et constater qu'il est bloqué/en
> attente). En contexte solo, `workflow_dispatch` strict + `concurrency` du
> workflow couvrent déjà le risque résiduel si le lock natif S3↔R2 s'avérait
> imparfait — dette assumée, réévaluable.

### E-D — GitHub Environment `infra-apply` (OPTIONNEL — traçabilité seule)

> **DT-025 amendée (2026-08-28) — l'Environment n'est PLUS le gate.** Sur dépôt
> **privé plan Free**, les **required reviewers** d'un Environment sont
> **indisponibles** (réservés aux dépôts publics ou aux plans payants). Le gate
> d'approbation est donc assuré au **niveau du workflow** (deux runs séparés +
> `plan_run_id` + `confirm=APPLY`, cf. §0 et §2.2). **La création de cet
> Environment n'est plus un prérequis dur** du premier `apply`.

Cet Environment devient **optionnel** et ne sert plus qu'à la **traçabilité**
(Deployment history : qui/quand par apply — critère US-019 #5) et à la **compat
ascendante** (si le dépôt passe public/payant, réactiver *required reviewers*
redevient un simple réglage — le job `apply` référence déjà `environment:
infra-apply`). Si créé :

1. Repo → **Settings → Environments → New environment** → nom **`infra-apply`**
   (le nom doit correspondre **exactement** à celui référencé par le job
   `apply` de `deploy-infra.yml`).
2. **Sans required reviewers** (indisponibles sur privé Free ; le gate réel est
   au niveau du workflow). Les activer ultérieurement **si** le dépôt devient
   public/payant, pour un gate natif en défense supplémentaire.
3. Ne **pas** ajouter de secrets propres à cet Environment (les secrets restent
   des secrets de **repo**, cf. DT-020 nuance).

> Ne pas créer cet Environment est **sans conséquence** : le job `apply`
> démarre alors sans suspension, et le gate (deux runs + confirm) reste
> pleinement effectif.

### E-E — Vérification `app_hostname` distinct du tunnel/site existant

Avant tout `apply` avec `enable_custom_domains=true` (première mise en ligne
ou tout run qui touche le domaine/route) : confirmer que `app_hostname` (et
`web_hostname` s'il existe encore comme variable) est **strictement distinct**
du FQDN servi par le **Cloudflare Tunnel existant** et du **site existant**
(rappel DT-021/DT-024). C'est la **seule** situation où une collision DNS
serait possible. Le Terraform de ce dépôt ne déclare **aucune ressource
tunnel** ; il déclare **un seul** record DNS — `cloudflare_dns_record.app_pages`
(sous-domaine dédié → Pages, gated, DT-024 amendée 2026-08-28) — qui **coexiste**
avec le wildcard `*.totoshomelab.com` → Tunnel **sans le remplacer** (record plus
spécifique).

### E-F — Free tier (DT-002)

Au `plan` comme à l'`apply`, vérifier dans le résumé (`$GITHUB_STEP_SUMMARY`
ou logs) qu'aucune ressource ne dépasse le free tier (D1/KV/R2/Pages/Workers/
route/domaine). Le bucket d'état R2 lui-même reste largement dans le free
tier (volumétrie triviale d'un fichier state). **Tout dépassement détecté
doit être escaladé et validé AVANT engagement** (règle dure DT-002) — ne
jamais approuver un `apply` qui franchirait un seuil payant sans validation
préalable du stakeholder.

### E-G — Activer le same-origin via les **Variables de dépôt** (⚠️ sinon domaine jamais activé)

Le workflow `deploy-infra.yml` pilote l'activation du rattachement same-origin
(custom domain Pages + `cloudflare_dns_record.app_pages` + route Worker
`${app_hostname}/api/*`) par **deux Variables de dépôt** (onglet **Variables**,
**PAS Secrets**) lues ainsi :

```yaml
TF_VAR_enable_custom_domains: ${{ vars.TF_ENABLE_CUSTOM_DOMAINS || 'false' }}
TF_VAR_zone_id: ${{ vars.TF_ZONE_ID }}
```

Par défaut (`|| 'false'`), **ces ressources restent gated OFF** : un `apply` ne
crée **ni** le domaine custom, **ni** le record DNS, **ni** la route — le
sous-domaine ne s'active **jamais**. Pour l'activer :

1. Repo → **Settings → Secrets and variables → Actions → onglet _Variables_**
   (bien **Variables**, jamais _Secrets_ : ce ne sont pas des données sensibles ;
   `zone_id` n'est pas un secret).
2. Ajouter **`TF_ENABLE_CUSTOM_DOMAINS` = `true`** et **`TF_ZONE_ID` = `<zone_id>`**.
3. Rejouer `plan-only` (§2.1) : le plan doit alors **montrer la création** de
   `cloudflare_pages_domain`, `cloudflare_dns_record.app_pages` et
   `cloudflare_workers_route` — relire, puis `apply` (§2.2).
4. **Rollback** : repasser `TF_ENABLE_CUSTOM_DOMAINS` à `false` (ou la retirer)
   puis `plan-only`/`apply` → le plan retire ces trois ressources (§5).

> Prérequis à cette activation : **E-E** (`app_hostname` distinct du tunnel/site)
> et un **token à scope `Zone → DNS: Edit` + `Zone → Workers Routes: Edit`**
> (E-A). Sans les Variables, le workflow tourne en socle (data-only) sans jamais
> toucher au DNS.

---

## 2. Procédure d'utilisation du workflow, pas à pas

### 2.1 Premier réflexe : toujours commencer par `plan-only`

1. Aller dans l'onglet **Actions** du repo GitHub.
2. Sélectionner le workflow **`deploy-infra`** dans la liste de gauche.
3. Cliquer **Run workflow** (bouton en haut à droite du panneau).
4. Choisir la branche (`main`, sauf cas de test explicite documenté) et
   renseigner l'input **`mode` = `plan-only`**.
5. Lancer (**Run workflow**).
6. Le run exécute les jobs `guard` puis `plan` :
   - si les secrets (E-A/E-C) ne sont pas tous présents, `plan` se **dégrade
     en `skipped`** (pattern DT-020) — le run reste **vert**, pas d'échec.
   - sinon, `plan` exécute `init`/`validate`/`fmt -check`/`plan -out=tfplan`.
7. **Lire le plan** avant d'aller plus loin :
   - Le **résumé** est affiché dans l'onglet du run (`$GITHUB_STEP_SUMMARY`) —
     lecture rapide de ce qui serait créé/modifié/détruit.
   - L'**artefact `tfplan`** est téléchargeable depuis la page du run (section
     Artifacts) pour une inspection plus fine si besoin
     (`terraform show tfplan` en local, avec le même provider/version).
8. **Vérifier explicitement** dans le plan :
   - qu'**aucune destruction** de ressource inattendue n'apparaît (`0 to
     destroy` attendu en usage normal, ou une destruction **volontaire et
     comprise**, ex. rollback §4) ;
   - que les seules ressources touchées sont bien celles du périmètre attendu
     (D1/KV/R2/Pages/Worker/route/**record `app_pages`**/domaine de **ce** dépôt)
     — jamais de ressource **tunnel**, ni d'autre `cloudflare_dns_record` que le
     seul `app_pages` déclaré dans le code (DT-024 amendée).
9. **Noter le `run-id` de CE run plan-only** : il est affiché dans le résumé du
   run (`$GITHUB_STEP_SUMMARY`, ligne copiable « Pour APPLIQUER ce plan… ») et
   dans l'URL du run. C'est **cet identifiant** qui sera passé en `plan_run_id`
   au run `apply` (§2.2) pour rejouer **exactement** ce plan.

### 2.2 Déclencher le run `apply` (rejeu du plan relu)

> **Gate d'approbation (DT-025 amendée)** : il n'y a **plus** d'étape « Review
> deployments / Approve » (les required reviewers sont indisponibles sur privé
> Free). L'approbation, c'est **votre dispatch délibéré** d'un **second run**
> qui désigne le plan à rejouer (`plan_run_id`) et le confirme (`confirm=APPLY`).

> **Activer le same-origin (rappel E-G)** : si le plan relu **ne montre pas** la
> création du domaine/record/route attendue, c'est que les **Variables de dépôt**
> `TF_ENABLE_CUSTOM_DOMAINS`/`TF_ZONE_ID` ne sont pas posées (onglet _Variables_,
> pas Secrets) → le workflow reste en socle data-only. Poser les Variables (E-G)
> puis rejouer un `plan-only`.

> ⚠️ **Note safety — MÊME ref.** Dispatcher le run `apply` sur **exactement la
> même ref** (branche/commit) que le run `plan-only` relu. `terraform apply
> tfplan` **refuse un plan périmé** : si le code ou l'état a bougé entre les
> deux runs, l'apply **échoue proprement** (c'est voulu) plutôt que d'appliquer
> autre chose que ce qui a été relu. Si l'apply échoue pour plan périmé,
> **rejouer un `plan-only`** (§2.1), relire, **noter le nouveau run-id**, puis
> refaire l'apply.

Une fois le plan du run `plan-only` relu et jugé conforme (§2.1), et **son
run-id noté** :

1. Retourner dans **Actions → `deploy-infra` → Run workflow**.
2. Choisir **la même ref** que le run `plan-only` relu, puis renseigner :
   - **`mode` = `apply`**
   - **`plan_run_id` = `<run-id du run plan-only>`** (l'identifiant noté en §2.1)
   - **`confirm` = `APPLY`** (exactement, en majuscules)
3. Lancer (**Run workflow**). Le job `apply` (`needs: [guard]` seul) démarre :
   - **1er step — gate de confirmation** : si `confirm` ≠ `APPLY` **ou** si
     `plan_run_id` est vide, le job **échoue en rouge explicite** (message
     `::error::…`) **avant tout terraform** — anti-apply accidentel. Aucun
     skip silencieux.
   - Il n'y a **aucune** étape « Review deployments / Approve » : le job
     poursuit directement (l'`environment: infra-apply` sert de traçabilité,
     pas de suspension).
4. Le job `apply` fait `init` (backend R2) + garde-fou backend ≠ local, puis
   **télécharge l'artefact `tfplan` du run `plan_run_id`** (download cross-run)
   et exécute `terraform apply tfplan` — il **rejoue exactement** le plan relu,
   aucune re-planification silencieuse.
5. **Cas plan périmé** : si l'état/le code a divergé depuis le `plan-only`,
   `terraform apply tfplan` **échoue proprement** (lineage/serial divergents) —
   voir la note safety ci-dessus.
5 bis. **Cas artefact expiré (fenêtre de rétention)** : l'artefact `tfplan` est
   conservé **5 jours** (`retention-days: 5`). Si tu dispatches l'`apply` **plus
   de 5 jours** après le `plan-only` désigné, le step `download-artifact`
   **échoue en 404** (artefact purgé) — mode d'échec distinct du plan périmé.
   Remède : relancer un `plan-only`, relire, et rejouer avec son nouveau
   `run_id`.
6. Vérifier la sortie du job `apply` (logs + résumé) : `Apply complete!`,
   nombre de ressources ajoutées/modifiées/détruites conforme au plan relu, et
   le résumé mentionne le **`plan_run_id` rejoué** (traçabilité, §2.3).

### 2.3 Retrouver la traçabilité d'un run

Sur la page d'un run terminé (Actions → deploy-infra → sélectionner le run) :

- **Qui** : `Triggered via workflow_dispatch by <github.actor>` en haut de la
  page du run.
- **Quand** : horodatage de démarrage/fin du run. Si l'Environment
  `infra-apply` a été créé (optionnel, §E-D), l'apply apparaît aussi dans son
  **Deployment history** (onglet **Environments** du run ou **Settings →
  Environments → infra-apply → Deployment history**) — traçabilité seule, pas
  d'approbation.
- **Quoi** : résumé du `plan`/`apply` dans `$GITHUB_STEP_SUMMARY` + artefact
  `tfplan` (rétention **5 jours**, fixée par `retention-days: 5` dans
  `deploy-infra.yml`) + logs complets des jobs. Le résumé du run `apply`
  mentionne explicitement le **`plan_run_id` rejoué** (le run-id du run
  `plan-only` dont le `tfplan` a été appliqué) → lien direct apply → plan relu.

---

## 3. Mapping des 7 critères d'acceptation US-019

| # | Critère d'acceptation (backlog US-019) | Mécanisme dans le workflow | Comment le vérifier |
|---|------------------------------------------|------------------------------|----------------------|
| 1 | **Déclenchement manuel uniquement** — aucun trigger automatique sur `push`/`pull_request`/merge. | `on: workflow_dispatch` **seul** dans `deploy-infra.yml` (aucun `push:`/`pull_request:`/`schedule:`). | Ouvrir `.github/workflows/deploy-infra.yml` → section `on:` → confirmer qu'elle ne contient que `workflow_dispatch`. Constat empirique : un `push`/une PR sur le repo ne déclenche **jamais** ce workflow (vérifiable dans l'onglet Actions après un push quelconque). |
| 2 | **`terraform plan` produit et consultable avant** toute application. | Job `plan` (run `mode=plan-only`) exécute `terraform plan -out=tfplan`, publie un résumé dans `$GITHUB_STEP_SUMMARY` et **upload l'artefact `tfplan`**. Le run `apply` est un **run distinct, postérieur**, qui **rejoue** ce `tfplan` (désigné par `plan_run_id`) — il ne peut donc exister qu'après un `plan-only` relu. | Faire un run `plan-only`, ouvrir son onglet : le résumé du plan est visible et l'artefact `tfplan` téléchargeable **avant** tout apply. L'apply n'existe que comme **second run** explicite référençant ce run-id. |
| 3 | **Confirmation manuelle explicite** entre plan et apply. | **DT-025 amendée (privé Free)** : gate au niveau du workflow = **deux runs séparés** (un run `plan-only` relu, puis un run `apply` **délibérément dispatché**) + **`plan_run_id`** (désigne le plan à rejouer) + **`confirm=APPLY`**. Le **1er step** du job `apply` **échoue en rouge** si `confirm≠APPLY` ou `plan_run_id` vide (anti-apply accidentel). L'`environment: infra-apply` ne sert plus qu'à la traçabilité. | Lancer un run `mode=apply` **sans** `confirm=APPLY` (ou sans `plan_run_id`) : le job **échoue immédiatement** (message `::error::`) **avant** tout terraform. Un `apply` n'a lieu **que** via un second dispatch explicite désignant un plan relu + `confirm=APPLY`. |
| 4 | **Existant (site + tunnel) non détruit/écrasé**. | State R2 démarre **vide** (DT-019) → création pure, **aucun import** du site/tunnel existants. **Aucune** ressource `cloudflare_tunnel`/`cloudflare_zero_trust_tunnel_cloudflared` déclarée ; le **seul** `cloudflare_dns_record` déclaré est `app_pages` (sous-domaine dédié → Pages, gated, DT-024 amendée) qui **coexiste** avec le wildcard sans l'écraser. `app_hostname` contraint distinct (E-E). Pas de `terraform destroy` exposé. | Sur chaque plan, vérifier l'absence de toute ligne concernant une ressource hors périmètre (`d1`/`kv`/`r2`/`pages`/`worker`/`route`/`domain` de ce dépôt uniquement). Après un `apply`, contrôler manuellement (navigateur/`curl`) que le site existant et le tunnel répondent toujours normalement (cf. check-list §4). |
| 5 | **Traçabilité** : qui a déclenché, quand, ce qui a été appliqué. | `github.actor` du dispatch, horodatages du run, artefacts `plan`/sortie `apply` archivés. Le résumé du run `apply` mentionne le **`plan_run_id` rejoué** → lien explicite vers le run `plan-only` relu. Si l'Environment `infra-apply` existe (optionnel), son Deployment history complète la trace. | Voir procédure §2.3 : ouvrir un run terminé et retrouver acteur/horodatage/artefacts + le `plan_run_id` rejoué dans le résumé de l'apply. |
| 6 | **Opère sur l'état R2 partagé**, ne repart pas d'un state vide non confirmé. | Backend `s3`/R2 configuré dans `versions.tf` (DT-019) ; garde-fou explicite dans le job `plan` qui **échoue** si le backend n'est pas R2 (encore `local`). | Vérifier dans les logs du job `plan` la ligne d'`init` référençant le backend R2 (`Initializing the backend...` avec l'endpoint R2) et non un backend local. Test de non-régression : si `versions.tf` régresse vers `backend "local"`, le job `plan` doit échouer explicitement (pas un `plan` silencieux sur state vide). |
| 7 | **Secrets fournis via secrets de dépôt, jamais exposés dans les logs**. | `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` (provider) + `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` (R2 Access Keys, backend) posés en secrets de repo (E-A/E-C), lus dans une **step** en `env:` (jamais interpolés en clair dans un `run:`/`if:`). GitHub masque automatiquement les valeurs de secrets dans les logs. | Inspecter les logs d'un run terminé : les valeurs de secrets apparaissent masquées (`***`) partout où elles seraient sorties par erreur. Relire le YAML : aucun secret n'est concaténé dans une commande affichée telle quelle (`echo $SECRET`) ni exposé dans un `outputs` de job. |

---

## 4. Check-list de non-régression

À exécuter **après** chaque run `apply` (et en test de
non-régression avant tout merge d'une évolution de `deploy-infra.yml` ou de
`infra/terraform/`) :

- [ ] **`ci.yml` inchangé/fonctionnel** : les triggers `push`/`pull_request`
      de `ci.yml` (`nx affected`) n'ont pas été touchés par `deploy-infra.yml`
      (fichiers distincts, aucun déclencheur partagé).
- [ ] **`cd.yml` inchangé/fonctionnel** : la CD applicative (déploiement
      code Worker + Pages + migrations D1, `push main`) continue de
      fonctionner indépendamment — `deploy-infra.yml` ne modifie **jamais**
      de code applicatif ni ne joue de migration D1 (frontière DT-003
      préservée : infra vs code/migrations restent deux workflows distincts).
- [ ] **Site existant inchangé** : le site actuel (hors périmètre de ce
      dépôt) répond toujours normalement après l'`apply` (vérification
      manuelle navigateur/`curl` sur son URL habituelle).
- [ ] **Tunnel Cloudflare existant inchangé** : le tunnel continue de
      fonctionner (aucune ressource tunnel n'est dans le state de ce dépôt —
      vérifier qu'aucune ligne `cloudflare_tunnel`/
      `cloudflare_zero_trust_tunnel_cloudflared` n'apparaît jamais dans un
      plan).
- [ ] **`app_hostname` toujours distinct** du FQDN du tunnel/site existant
      (E-E) — recontrôlé avant tout `apply` touchant le domaine/route.
- [ ] **Free tier respecté** (E-F) : pas de nouvelle ressource payante
      apparue dans le résumé du plan/apply.
- [ ] **`concurrency` effective** : un second `workflow_dispatch` lancé
      pendant qu'un run infra est actif se met bien en **file d'attente**
      (pas d'exécution concurrente — `cancel-in-progress: false`).
- [ ] **Aucun secret en clair** dans les logs du run (relecture visuelle des
      logs du job `plan` et du job `apply`).

## 5. Rollback / réversibilité

Rappel structurant : **`terraform destroy` n'est jamais exposé** par ce
workflow (DT-025) — un rollback ne passe **jamais** par une destruction
globale du state, mais par un **`apply` ciblé** qui retire/désactive
certaines ressources, comme n'importe quel changement normal d'infra.

**Cas principal — désactiver le domaine/route custom (`enable_custom_domains`)** :

1. Faire évoluer (PR normale, revue par les gates habituels) la variable
   `enable_custom_domains` à `false` dans la configuration Terraform
   (`terraform.tfvars`/`TF_VAR_enable_custom_domains` selon le mécanisme
   retenu par T01/T02 pour passer les variables non sensibles).
2. Merger, puis lancer le workflow en **`plan-only`** d'abord : le plan doit
   montrer la **suppression** de la ressource `cloudflare_pages_domain` et de
   la `cloudflare_workers_route` **uniquement** (aucune autre ressource
   D1/KV/R2/Pages *project*/Worker ne doit apparaître en destruction — sinon
   **ne pas lancer le run `apply`**, remonter au TechLead).
3. Relire ce plan avec la même vigilance qu'en §2.1, **noter son run-id**, puis
   lancer le run `apply` (`mode=apply`, `plan_run_id=<run-id>`, `confirm=APPLY`,
   **même ref**) — §2.2.
4. Conséquence attendue : le sous-domaine `app_hostname` cesse de répondre
   (front et route `/api/*`), **sans aucun effet** sur le site/tunnel
   existants (jamais dans le state de ce dépôt, cf. §3 critère 4) ni sur les
   ressources data (D1/KV/R2, projet Pages) qui restent déclarées et
   provisionnées, prêtes à être réactivées en repassant la variable à `true`.

**Cas d'urgence — doute avant l'apply** : **ne pas lancer le run `apply`** (ne
pas dispatcher `mode=apply`). Tant qu'aucun run `apply` n'est dispatché, **aucun
`terraform apply` n'a lieu** et le state n'est pas modifié. Si un run `apply`
vient d'être lancé et paraît suspect, l'**annuler** depuis l'interface du run
avant l'étape `terraform apply` (le 1er step est le gate de confirmation, les
étapes terraform suivent — annuler avant coupe l'apply).

**Cas d'urgence — `apply` déjà exécuté avec un résultat non désiré** : ne pas
tenter de correction manuelle du state R2 en direct. Revenir à une version
antérieure du code Terraform (revert de la PR fautive), puis rejouer la
procédure normale `plan-only` → relecture → **noter le run-id** → run `apply`
(`plan_run_id` + `confirm=APPLY`, même ref)
pour que Terraform calcule et applique le chemin de retour — c'est la même
procédure que n'importe quelle évolution normale de l'infra, **jamais** une
manipulation directe du fichier d'état.

---

## 6. Rappel des escalades (E-A..E-F)

| # | Escalade | Statut attendu avant premier run `apply` |
|---|----------|-------------------------------------------|
| E-A | Token Cloudflare — **scopes granulaires** (Account: Cloudflare Pages/Workers Scripts/Workers KV Storage/D1/Workers R2 Storage: Edit ; Zone: DNS: Edit + Workers Routes: Edit — cf. README) + secrets `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`. | Posés en secrets de repo. |
| E-B | Bootstrap du bucket d'état R2 `pumas-tfstate-sandbox` (hors state, résidence UE). | Bucket créé, distinct du bucket média. |
| E-C | R2 Access Keys → secrets `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`. | Posés en secrets de repo. |
| E-D | GitHub Environment `infra-apply` — **optionnel, traçabilité seule** (required reviewers indispo sur privé Free ; gate assuré au niveau du workflow — DT-025 amendée). | **Non requis** ; si créé, **sans** required reviewers. |
| E-E | `app_hostname` distinct du FQDN tunnel/site existant. | Vérifié avant tout `apply` domaine/route. |
| E-F | Free tier (DT-002) : aucun dépassement engagé. | Contrôlé à chaque `plan`/`apply`. |
| E-G | **Variables de dépôt** `TF_ENABLE_CUSTOM_DOMAINS=true` + `TF_ZONE_ID` (onglet _Variables_, pas Secrets) — sinon domaine/record/route restent gated OFF. | Définies avant l'`apply` d'activation same-origin. |

> Ces escalades sont détaillées dans `exec-plan.md` §US19.5 et actées dans
> `decisions-techniques.md` (DT-003 amendée, DT-019, DT-025). Ce runbook n'en
> est que la **procédure d'exécution** ; en cas de doute sur le fond d'une
> décision, se référer au journal DT, pas à ce document.
