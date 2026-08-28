# Review Architecture — US-019 « Workflow manuel de déploiement de l'infrastructure (`terraform apply` via `workflow_dispatch`) »

- **Reviewer** : gate architecture (bloquant), désigné exec-plan §US19.4.
- **Date** : 2026-08-28.
- **Périmètre** : changements **non commités** de la branche `sprint-2-mise-en-ligne`
  (US019-T01 bascule backend R2 : `infra/terraform/versions.tf` + `README.md` +
  `terraform.tfvars.example` ; US019-T02 workflow `.github/workflows/deploy-infra.yml` ;
  US019-T03 `docs/sprint/runbook-workflow-infra-us019.md`). Prend en compte le **correctif
  post-gate-documentation** (fourniture de `AWS_ENDPOINT_URL_S3` dérivé de
  `CLOUDFLARE_ACCOUNT_ID` aux jobs plan/apply + runbook aligné).
- **Base de conformité** : DT-003 (amendée 2026-08-26), DT-019 (ACTÉE 2026-08-26),
  DT-025, DT-024/021/018 (+ DT-002/006/008/020), backlog US-019 (7 critères), exec-plan §US19.

---

## Synthèse

US-019 **industrialise l'`apply` infra** dans un workflow manuel tracé et **bascule le
backend d'état `local`→R2**, **sans ajouter aucune ressource Cloudflare** (grep : les
seules ressources restent D1/KV/R2-média/Pages/route/domaine héritées d'US-018 ; le bucket
d'état `pumas-tfstate-sandbox` n'est **volontairement pas** un `cloudflare_r2_bucket`).
La conception est **fidèle à DT-025 et à l'amendement DT-003** : `workflow_dispatch`
strict, `concurrency` (un seul run, `cancel-in-progress:false`), plan **archivé** puis
apply qui **rejoue** le plan (`terraform apply tfplan`, aucun re-plan), gate d'approbation
**GitHub Environment `infra-apply`**, **garde-fou anti state-vide** (échec si backend
résolu = `local`), **pas de `destroy`** exposé, secrets lus en `env:` de step (jamais
échoés). La **frontière DT-003 est préservée** : `deploy-infra.yml` est le **seul** workflow
touchant l'infra ; `ci.yml`/`cd.yml` restent inchangés et cantonnés au build/test + code +
migrations wrangler. La **non-destruction de l'existant** (tunnel/site hors state, création
pure, `app_hostname` distinct) est correctement conçue et documentée.

**Aucun finding bloquant.** Une **suggestion à conséquence de journal** : la **déviation
`endpoints`** de T01 (endpoint R2 fourni par `AWS_ENDPOINT_URL_S3` plutôt que gravé dans
le bloc `backend "s3"`) est **architecturalement plus saine** que le texte actuel de
DT-019 (qui grave encore `endpoints` dans le bloc) — d'où une **recommandation explicite
au TechLead de réconcilier DT-019**. Deux observations mineures. **Aucune décision
structurante nouvelle prise en douce** : DT-003 assouplie, DT-019 actée et DT-025 ont
toutes été **arbitrées par l'humain** (2026-08-26) ; ce lot n'en est que la mise en œuvre.

---

## Findings (plus sévères d'abord)

### F-US019-1 — SUGGESTION (cohérence / anti-dérive) · Déviation `endpoints` : le code omet `endpoints` du bloc `backend "s3"`, DT-019 le grave encore → réconcilier DT-019
- **Localisation** : `infra/terraform/versions.tf` L33-48 (bloc `backend "s3"` **sans**
  `endpoints`) ; `.github/workflows/deploy-infra.yml` L120-123 & L208-209
  (`AWS_ENDPOINT_URL_S3: https://${{ secrets.CLOUDFLARE_ACCOUNT_ID }}.r2.cloudflarestorage.com`) ;
  `infra/terraform/README.md §Endpoint R2 fourni HORS dépôt` ; `terraform.tfvars.example` L21 ;
  runbook §1 (migration) L104-116. À comparer au texte gravé de **DT-019**
  (`decisions-techniques.md` L434-436 : `endpoints = { s3 = "https://<ACCOUNT_ID>...." }`
  **dans** le bloc backend).
- **Constat** : T01 a **retiré `endpoints`** du bloc backend (bloc statique, non
  interpolable) et fait fournir l'endpoint R2 **hors dépôt** via la variable standard du
  SDK AWS `AWS_ENDPOINT_URL_S3` (avec fallback documenté `-backend-config=backend.hcl`).
  Motif : l'endpoint contient l'`ACCOUNT_ID`, qu'on **ne veut pas committer**. Le correctif
  post-gate-doc fournit cet endpoint aux jobs plan/apply en le **dérivant du secret
  `CLOUDFLARE_ACCOUNT_ID`** — déjà garanti présent par le job `guard` → **aucun secret
  supplémentaire**, et le bloc backend reste **générique/réutilisable** (aucune donnée de
  compte committée).
- **Jugement architectural** : **sain, et préférable au texte gravé de DT-019.** (a) Un
  bloc backend Terraform est **statique** — y graver l'`ACCOUNT_ID` en dur imposerait de
  committer une valeur identifiant le compte, ce que cette solution évite proprement.
  (b) `AWS_ENDPOINT_URL_S3` est la variable d'endpoint **native du SDK AWS v2** que le
  backend S3 de Terraform (≥ 1.6, ici borné `>= 1.10.0`) honore → mécanisme standard, pas
  un hack. (c) La cohérence est **verrouillée** : l'endpoint dérive du même
  `CLOUDFLARE_ACCOUNT_ID` gardé par `guard`, donc « secrets présents » ⇒ « endpoint
  constructible » — pas de chemin où l'un existe sans l'autre. (d) Bien documenté en **3
  endroits** (README, tfvars.example, runbook) + fallback `backend.hcl`.
- **Impact archi** : nul sur les frontières/couplage. Le **seul** risque est une **dérive
  de journal** : DT-019 (source durable) décrit un bloc backend **différent** du code livré.
  Laissé tel quel, un futur lecteur de DT-019 rétablirait `endpoints` en dur (régression) ou
  douterait de la source de vérité.
- **Recommandation** : **le TechLead réconcilie DT-019** — acter que l'endpoint R2 est
  fourni **hors bloc** via `AWS_ENDPOINT_URL_S3` (défaut) ou `-backend-config` (fallback),
  et que le bloc `backend "s3"` **n'embarque pas** `endpoints`. Entrée de journal (droit
  TechLead), **pas une escalade humaine** (le fond — backend R2 — est déjà arbitré ;
  seule la *forme* d'injection de l'endpoint évolue). **Point de validation empirique à la
  bascule** (à consigner, non bloquant) : confirmer au **premier `init` R2** que
  `AWS_ENDPOINT_URL_S3` est bien pris en compte par le backend (sinon `init` viserait AWS
  S3) — à grouper avec la réserve de lock `use_lockfile` déjà prévue (DT-019 / runbook §1).

### F-US019-2 — SUGGESTION (robustesse) · Garde-fou anti state-vide : dépend d'un `init` réussi — bon, mais préciser le cas d'échec d'`init`
- **Localisation** : `.github/workflows/deploy-infra.yml` L139-154 (job `plan`) & L223-234
  (job `apply`).
- **Constat** : le garde-fou lit le backend **résolu** (`.terraform/terraform.tfstate` →
  `.backend.type`) **après** `terraform init`, et **échoue si `local`** (ou si le cache est
  absent). Logique **correcte et bien pensée** : elle protège contre une régression de
  `versions.tf` vers `backend "local"` (state vide → recréation de toute l'infra, DT-019).
  Le double placement (plan **et** apply) est une bonne défense en profondeur.
- **Impact archi** : faible. Nuance : si `init` **échoue** (R2 injoignable / endpoint
  manquant), la step `init` casse **avant** le garde-fou — comportement **sûr** (aucun
  apply), mais le message d'erreur sera celui d'`init`, moins explicite que le garde-fou.
  Acceptable.
- **Recommandation** : rien de bloquant. Éventuellement un commentaire (ou une step) notant
  que « `init` doit réussir sur R2 avant le garde-fou » pour lisibilité opérationnelle.
  Relève surtout du gate **code-quality**.

### F-US019-3 — OBSERVATION (mineure, hors archi) · `terraform.tfvars.example` porte un `app_hostname` concret
- **Localisation** : `infra/terraform/terraform.tfvars.example` L47
  (`app_hostname = "pumasdepau.totoshomelab.com"`).
- **Constat** : le gabarit d'exemple embarque un **FQDN concret** plutôt qu'un placeholder,
  alors que le choix du sous-domaine est une **escalade humaine** (E-C/E-E, adressage
  produit) et que la **contrainte dure** est qu'il soit distinct du tunnel/site existant.
  `enable_custom_domains=false` par défaut → **aucun effet** tant que non activé ; la vraie
  valeur va dans `terraform.tfvars` (git-ignoré). Sans conséquence de frontière ni de
  couplage.
- **Impact archi** : nul. Simple point d'hygiène : un `.example` gagnerait à porter un
  placeholder (`REMPLACER_PAR_...`) pour ne pas être pris pour la valeur actée.
- **Recommandation** : à l'appréciation du gate **code-quality** / du PO (choix d'adressage).
  Non bloquant.

---

## Conformité aux décisions (vérifications clés)

- **DT-003 amendée — assouplissement délimité** — OK. `deploy-infra.yml` est le **seul**
  workflow touchant l'infra (`glob .github/workflows/` : `ci.yml`, `cd.yml`, `deploy-infra.yml` ;
  `ci.yml`/`cd.yml` **absents du diff**, inchangés). Le workflow ne joue **que** du Terraform
  (aucun `wrangler deploy`, aucune migration D1) ; sa bannière de tête et le runbook §4
  (check-list) posent explicitement la séparation infra vs code/migrations. Frontière **infra
  ↔ applicatif préservée**.
- **DT-019 — bascule `local`→R2 saine** — OK. `versions.tf` → `backend "s3"` compatible R2
  (bucket dédié `pumas-tfstate-sandbox`, `key`, `region="auto"`, `use_lockfile=true`, tous
  les `skip_*`), `required_version >= 1.10.0` (aligné `use_lockfile`). **Garde-fou anti
  state-vide** présent (échec si backend résolu = `local`). **Bucket d'état hors state
  (anti-cycle)** : justesse confirmée — le README §Bootstrap **refuse délibérément** de
  déclarer `cloudflare_r2_bucket` pour `pumas-tfstate-sandbox` (le state ne contient pas la
  ressource qui l'héberge ; un `destroy`/drift ne peut pas supprimer le bucket porteur). La
  **migration `local`→R2** est **safety-critical** et correctement laissée **à l'humain**
  (runbook §1 + README §Migration : avertissement « ne migrer qu'un state SAIN », contrôle
  `terraform state list`/`plan` attendu « No changes ») — jamais jouée par le workflow.
- **Endpoints R2** — voir **F-US019-1** : déviation **saine**, à réconcilier dans DT-019.
- **DT-025 — topologie plan→apply** — OK, sans faille : `workflow_dispatch` seul ;
  `inputs.mode` (`plan-only` défaut / `plan-and-apply`) ; `concurrency` `cancel-in-progress:false` ;
  job `plan` = `init`→garde-fou→`fmt -check`→`validate`→`plan -out=tfplan`→résumé
  `$GITHUB_STEP_SUMMARY`→**upload artefact `tfplan`** ; job `apply` (`needs:[guard,plan]`,
  `if mode==plan-and-apply && has_secrets`, `environment: infra-apply`) →
  **`terraform apply tfplan`** (rejoue le plan archivé, **aucun re-plan**, aucun
  `-auto-approve` d'un plan neuf) ; **pas de `destroy`**. Point de robustesse **positif** :
  un `apply tfplan` sur plan devenu périmé (drift entre plan et approbation) **échoue** au
  lieu d'appliquer autre chose — comportement sûr. Le runbook §2.2 est **honnête** sur le
  fait qu'un run `plan-and-apply` reproduit son **propre** plan (à relire avant d'approuver),
  ≠ le run `plan-only` antérieur — pas de fausse garantie.
- **Secrets — jamais exposés** — OK. Lus en `env:` de step (jamais `echo`és) ; `guard`
  teste la **non-vacuité** (jamais la valeur) ; l'`ACCOUNT_ID` inséré dans
  `AWS_ENDPOINT_URL_S3` est masqué par GitHub (valeur de secret) ; `terraform show`/`plan`
  masquent les `sensitive`. `permissions: contents:read` (moindre privilège).
- **Non-destruction de l'existant** — OK. State R2 démarre **vide** (DT-019) → création
  pure, **aucun import** ; **aucun** `cloudflare_record` autonome, **aucune** ressource
  `cloudflare_tunnel`/`zero_trust_tunnel` (grep `*.tf` confirmé) ; `app_hostname` **contraint
  distinct** du FQDN tunnel/site (README §avertissement, tfvars.example, runbook §1 E-E,
  check-list §4) ; **pas de `destroy`**. US-019 **n'ajoute aucune ressource** → surface de
  changement infra inchangée vs US-018.
- **DT-002 Free tier** — OK. Bucket d'état R2 = volumétrie triviale ; aucune ressource hors
  free tier ajoutée. Contrôle E-F renvoyé en ops (runbook §1/§4).
- **Cohérence temporelle** — OK. Aucune « troisième façon » introduite : le pattern
  `guard`/`skipped` (secrets → step → output booléen) **réutilise** celui de `cd.yml`
  (DT-020) ; le nuance DT-020 (Environment = gate d'approbation, pas multi-env) est
  respectée.

---

## Décisions à escalader

**Aucune escalade humaine nouvelle.** Toutes les décisions structurantes du périmètre
(assouplissement DT-003, backend R2 DT-019 acté, gate plan→apply DT-025) ont **déjà été
arbitrées par l'humain le 2026-08-26** ; ce lot n'en est que la mise en œuvre fidèle. Les
points renvoyés à l'humain sont **opérationnels** et **déjà tracés** (exec-plan §US19.5,
runbook §1) :

- **E-B — bootstrap bucket R2 + migration `local`→R2** : opération **safety-critical** sur
  l'état, à jouer par l'humain **avant** tout `apply` partagé/CI (migrer un state **sain**).
  Correctement hors code.
- **E-D — création du GitHub Environment `infra-apply`** (required reviewers) : config
  GitHub, prérequis du gate d'approbation. Hors code.
- **E-E — `app_hostname` distinct** du FQDN tunnel/site : garde-fou à vérifier avant
  `apply` domaines. Hors code.

**À consigner par le TechLead (journal DT, pas une escalade humaine)** : **réconcilier
DT-019** sur la fourniture de l'endpoint R2 hors bloc `backend "s3"` via
`AWS_ENDPOINT_URL_S3` (défaut) / `-backend-config` (fallback) — le bloc n'embarque pas
`endpoints` (**F-US019-1**). À valider empiriquement au premier `init` R2, avec la réserve
de lock `use_lockfile`.

---

## Verdict

**✅ VERT** — merge d'US-019 autorisé du point de vue architecture. **Aucun finding
bloquant.** L'assouplissement de DT-003 est **correctement délimité** (workflow d'infra
unique, `ci.yml`/`cd.yml` intacts, frontière infra/applicatif préservée) ; la bascule
backend R2 est **saine** (garde-fou anti state-vide, bucket d'état hors state anti-cycle,
migration safety-critical laissée à l'humain) ; la topologie plan→apply (plan archivé,
apply rejoue le plan, gate `infra-apply`, no-destroy, `concurrency=1`) est **cohérente et
sans faille** ; la non-destruction de l'existant est préservée. La **déviation `endpoints`
est architecturalement plus saine** que le texte gravé de DT-019 : **non bloquante**, mais
le TechLead **doit réconcilier DT-019** (F-US019-1) pour éviter une dérive de journal. Les
deux autres findings (robustesse garde-fou, hygiène `.example`) sont mineurs et non
bloquants. Rappel : l'exécution réelle reste conditionnée aux **ops humaines E-A..E-F**
(dont bootstrap R2 + migration `local`→R2 et création de l'Environment `infra-apply`), hors
périmètre de ce gate de code.

---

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
