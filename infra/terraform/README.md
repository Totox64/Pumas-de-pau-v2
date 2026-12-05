# infra/terraform — IaC Cloudflare

> Déclare les **ressources d'infra Cloudflare**
> du projet en Terraform (provider `cloudflare/cloudflare` ~> 5.0).

## Rôle & frontière (DT-003)

Terraform déclare **uniquement les ressources d'infra déclaratives** :

| Ressource                        | Fichier      | Nom (par env, `-var-file=<env>.tfvars`) |
| -------------------------------- | ------------ | --------------------------------------- |
| Base **D1** (`weur`, UE — DT-006)| `d1.tf`      | `pumas-db-<env>`                        |
| **KV** sessions                  | `kv.tf`      | `pumas-kv-sessions-<env>`               |
| **KV** cache/config              | `kv.tf`      | `pumas-kv-cache-<env>`                  |
| Bucket **R2** (`weur`, UE)       | `r2.tf`      | `pumas-media-<env>`                     |
| Projet **Pages** vitrine (`web`) | `pages.tf`   | `pumas-web-<env>`                       |
| Projet **Pages** espace club (`club`) | `pages.tf` | `pumas-club-<env>`                    |
| Custom domain **vitrine** same-origin (E-C/E-D) | `pages.tf` | `cloudflare_pages_domain.web` sur `site_hostname` (gated) |
| Custom domain **club** same-origin (E-C/E-D) | `pages.tf` | `cloudflare_pages_domain.club` sur `club_hostname` (gated) |
| Record DNS **par hôte** (CNAME proxied → Pages) | `pages.tf` | `cloudflare_dns_record.site_pages` / `.club_pages` (gated) |
| Route **API/Worker** par hôte `${site_hostname}/api/*` et `${club_hostname}/api/*` (E-C/E-D) | `worker.tf` | `cloudflare_workers_route.api_site` / `.api_club` → `pumas-api-<env>` (gated) |
| **Garde de zone** (data source, aucune ressource) | `zone.tf` | `data.cloudflare_zone.target` : plan en échec si la zone de `zone_id` n'a pas le nom `zone_name` ou un autre compte |
| Record DNS **de redirection** (AAAA `100::` proxied) | `redirect.tf` | `cloudflare_dns_record.redirect` sur `redirect_hostname` (prod : `www.pumasdepau.com`, gated) |
| Règle de **redirection 301** vers `https://<site_hostname>` | `redirect.tf` | `cloudflare_ruleset.redirect` (`pumas-redirect-<env>`, phase `http_request_dynamic_redirect`, gated) |

> **Note D1 — `read_replication` (DT-006)** : `d1.tf` fixe **explicitement**
> `read_replication = { mode = "disabled" }` (pas de réplica de lecture hors UE,
> DT-006). Ce n'est pas cosmétique : le provider Cloudflare v5 enverrait
> `read_replication = null` à l'UPDATE si on l'omettait, et **l'API D1 rejette**
> ce `null` (code 7400). Ne pas retirer ce bloc en croyant simplifier.

Noms conformes au contrat [`../naming.md`](../naming.md). **Environnements
`dev`, `staging` et `prod`** (DT-008) — les noms sont construits depuis
`var.environment` (fourni par `-var-file=<env>.tfvars`). `dev` et `staging`
vivent sur le compte Cloudflare de test (zone `totoshomelab.com`), `prod` sur
son propre compte (zone `pumasdepau.com`) ; ouverture de la prod :
[`docs/team/mise-en-production.md`](../../docs/team/mise-en-production.md).

**HORS périmètre Terraform (DT-003, strict)** :

- Le **déploiement du code** du Worker (`pumas-api-<env>`) → **wrangler/CI**.
- Les **migrations de schéma D1** (dossier `migrations/`) → **wrangler/CI**.
- L'**upload des artefacts** Pages buildés → **wrangler/CI**.

### Note sur la ressource « Worker » — same-origin (DT-021/DT-024)

Le provider Cloudflare **ne permet pas** de déclarer un Worker sans son code
(`cloudflare_workers_script` exige le contenu). Déployer le code via Terraform
violerait DT-003. Donc : le **script/service** du Worker appartient à
**wrangler** ; l'empreinte Terraform du Worker se limite à son **routage**.

Depuis **DT-024**, ce routage est une **route de chemin same-origin** et **non
plus** un domaine custom séparé (`cloudflare_workers_custom_domain`, modèle
cross-origin abandonné). Chaque front (Pages) porte son **sous-domaine dédié**
— `site_hostname` (vitrine, projet `pumas-web-<env>`) et `club_hostname`
(espace club, projet `pumas-club-<env>`) — via `cloudflare_pages_domain` ;
l'API est montée sous **chacune de ces origines** par une
`cloudflare_workers_route` de pattern **`${site_hostname}/api/*`**
(`api_site`) et **`${club_hostname}/api/*`** (`api_club`) (`worker.tf`), qui
référencent le service `pumas-api-<env>` par son nom. Ainsi `apiBaseUrl='/api'`
reste relatif sur les deux hôtes, le cookie de session reste host-only
`SameSite=Lax` et il n'y a **aucun CORS** (DT-021).

**Un `cloudflare_dns_record` spécifique PAR HÔTE est déclaré**
(`site_pages` et `club_pages` dans `pages.tf`, gated par
`enable_custom_domains`) — **DT-024**. Raison : la zone porte un **wildcard
préexistant** `*.totoshomelab.com` → **Cloudflare Tunnel** ; sans record **plus
spécifique**, `<hôte>/` serait capté par le wildcard (→ 404). Chaque record
(CNAME `proxied` → `<pages-project>.pages.dev`) l'emporte sur le wildcard, les
routes Worker `<hôte>/api/*` restant prioritaires à l'edge pour l'API. Ils
**n'écrasent ni le wildcard ni le Tunnel** (ils ajoutent des records plus
spécifiques) — same-origin et non-régression préservés (DT-021/DT-024).

Le renommage des ressources de l'hôte historique en ressources `site` est
porté par des blocs `moved` (`cloudflare_dns_record.app_pages` →
`site_pages`, `cloudflare_workers_route.api` → `api_site`) : le plan ne
détruit ni ne remplace aucune ressource existante (projet Pages `web`, D1, KV,
R2), il ajoute seulement le projet `club`, son domaine, son record et sa route.

## Terraform crée → wrangler référence

Les `outputs` (`outputs.tf`) exposent les identifiants consommés par
`apps/api/wrangler.toml` : `d1_database_id`, `kv_sessions_namespace_id`,
`kv_cache_namespace_id`, `r2_bucket_name`, `pages_project_name` (vitrine),
`pages_club_project_name`, `worker_service_name` ; ainsi que, pour le suivi
opérationnel, `site_url`, `club_url` et `api_route_patterns` (nuls tant que les
domaines sont désactivés).

Les ids **variables** (D1 `database_id`, KV `id`) ne sont **pas commités** : les
blocs `[env.*]` de `wrangler.toml` portent un token distinct par binding
(`REMPLIR_<BINDING>_<ENV>`) que la CI remplace **dans le job**, avant
`wrangler d1 migrations apply` / `deploy`, à partir de ces outputs Terraform
(via `apps/api/tools/inject-wrangler-ids.mjs`, appelé par `cd.yml`/`deploy-pr.yml`
— DT-003/DT-025). L'`apply` Terraform expose ces ids en `outputs` de
`_terraform.yml`. Les noms fixes (`r2_bucket_name`, `pages_project_name`,
`pages_club_project_name`, `worker_service_name`) restent, eux, écrits en clair dans `wrangler.toml`/CI.

## Ce que l'humain doit fournir avant l'`apply` (escalade E4)

Aucun credential n'est committé. Avant tout `apply` réel :

1. **Account id Cloudflare** → `cloudflare_account_id`.
2. **Token API Cloudflare** — **scopes granulaires** (source de vérité pour
   tout le dépôt ; les autres docs renvoient ici) :
   1. Account → **Cloudflare Pages**: Edit — projets Pages (vitrine et club).
   2. Account → **Workers Scripts**: Edit — service Worker référencé par la route.
   3. Account → **Workers KV Storage**: Edit — namespaces KV.
   4. Account → **D1**: Edit — base D1.
   5. Account → **Workers R2 Storage**: Edit — bucket média (**et** activation R2).
   6. Zone → **DNS**: Edit — records `cloudflare_dns_record` des deux sous-domaines (DT-024).
   7. Zone → **Workers Routes**: Edit — routes `${site_hostname}/api/*` et `${club_hostname}/api/*` (DT-024).
   8. Zone → **Zone**: Read — garde de zone (`zone.tf`), dans tous les environnements.
   9. Zone → **Single Redirect**: Edit — redirection `www` (`redirect.tf`), token de prod seulement.
   Ressources : le compte de l'environnement et sa zone seulement (le token de
   prod ne voit que le compte de prod et `pumasdepau.com`).
   À exporter, **jamais en clair dans le dépôt** :
   ```bash
   export TF_VAR_cloudflare_api_token="..."      # bash
   $env:TF_VAR_cloudflare_api_token="..."         # PowerShell
   ```
   La variable est déclarée **`ephemeral`** (Terraform ≥ 1.10) : le token n'est
   pas écrit dans un plan enregistré (`-out=tfplan`), alors
   qu'une variable seulement `sensitive` y figure en clair. Un
   `terraform apply tfplan` exige donc de le fournir à nouveau
   (`TF_VAR_cloudflare_api_token`, `terraform.tfvars` ou `-var`) ; la CI le
   refournit par l'`env:` du job qui enchaîne plan et apply.
3. **Activer R2** sur le compte (action gratuite, prérequis à la création du
   bucket).
4. **`zone_id`** (toujours) et **`enable_custom_domains=true`** (quand les
   domaines s'allument), `site_hostname`, `club_hostname`, `zone_name` et
   `redirect_hostname` étant déjà dans `<env>.tfvars`.
   **`enable_custom_domains` et `zone_id` ne vivent PAS dans `<env>.tfvars`**
   (un `-var-file` écraserait ces knobs et casserait le bootstrap « domaines
   off » — DT-024) : les fournir via
   `TF_VAR_enable_custom_domains` / `TF_VAR_zone_id`, ou en CI via les
   **variables de l'environnement GitHub** `TF_ENABLE_CUSTOM_DOMAINS` /
   `TF_ZONE_ID`. `zone_id` est requis même domaines éteints : la garde de zone
   (`zone.tf`) le lit et fait échouer le plan si le token ne lit pas cette zone,
   si son nom n'est pas `zone_name` ou si elle appartient à un autre compte
   (repli de GitHub sur une valeur de dépôt, identifiant du mauvais compte).
   **Same-origin (DT-021/DT-024)** : deux hôtes par env, chacun portant son
   front (`/*`) ET l'API (`/api/*`) — `site_hostname` (vitrine, ex. dev :
   `dev.pumasdepau.totoshomelab.com`, prod : `pumasdepau.com`) et
   `club_hostname` (espace club, ex. dev :
   `dev.club.pumasdepau.totoshomelab.com`, prod : `club.pumasdepau.com`).
   Chaque record CNAME vise le sous-domaine `pages.dev` réel du projet
   (attribut `subdomain`), qu'un compte neuf peut suffixer.
   **⚠️ Contrainte dure (DT-024)** : `site_hostname` et `club_hostname` **DOIVENT
   être distincts** entre eux et du FQDN servi par le Cloudflare Tunnel existant
   et du site existant (voir l'avertissement collision ci-dessous). De plus,
   `club_hostname` **DOIT** valoir `site_hostname` avec `club` inséré avant le
   label `pumasdepau` (règle `clubUrlFor` de la vitrine, DT-021) : une
   précondition de `pages.tf` fait échouer le plan sinon.

5. **Secrets applicatifs du Worker** (hors Terraform, DT-003) :
   `SESSION_SECRET` et `VAPID_PRIVATE_KEY` (requis), `META_PAGE_ACCESS_TOKEN`,
   `HELLOASSO_CLIENT_ID` et `HELLOASSO_CLIENT_SECRET` (facultatifs). Ce sont des
   **secrets de l'environnement GitHub** (`dev`, `staging`, `prod`) : la
   séquence de déploiement (`_deploy.yml`) les pousse sur le Worker à chaque
   déploiement par `wrangler deploy --secrets-file` (fichier hors dépôt,
   additif : un secret absent n'est ni posé ni supprimé). Un requis absent
   fait échouer le déploiement ; un facultatif absent laisse sa fonction
   répondre 503 « non
   configuré ». Jamais dans `[env.*.vars]` (une var en clair écraserait le
   secret à chaque déploiement). **Paire VAPID** : une par env, générée avec
   `node apps/api/tools/generate-vapid-keys.mjs` ; clé privée dans
   l'environnement GitHub, clé publique (non secrète) dans `VAPID_PUBLIC_KEY`
   du bloc `[env.<env>.vars]` de `apps/api/wrangler.toml` (commitée). Une
   rotation de la paire invalide les abonnements existants de l'env : les
   vider aussitôt avec `pnpm exec wrangler d1 execute pumas-db-<env> --env
   <env> --remote --config apps/api/wrangler.toml --command "DELETE FROM
   push_subscriptions"`, après injection locale non commitée des ids de l'env
   (§Ordre d'apply, étape 2) ; le `403` qui suit une rotation n'est jamais
   purgé automatiquement. Génération du jeton Meta :
   [`docs/features/reseaux-sociaux.md`](../../docs/features/reseaux-sociaux.md) ;
   identifiants HelloAsso :
   [`docs/features/inscription.md`](../../docs/features/inscription.md).

Copier le gabarit : `cp terraform.tfvars.example terraform.tfvars` puis
renseigner (le `.tfvars` est git-ignoré).

## Lancer l'`apply` (par l'humain, avec credentials)

```bash
# Prérequis backend R2 (voir §Backend d'état) : bucket bootstrapé + exports
#   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_ENDPOINT_URL_S3
# Sélection de l'env : clé de state (backend) + var-file (ressources), ex. dev :
terraform init -backend-config="key=dev/terraform.tfstate"  # backend R2 distant, state de l'env dev
terraform validate                                          # config valide
terraform plan -var-file=dev.tfvars                         # revue du plan pour dev
terraform apply -var-file=dev.tfvars                        # crée les ressources de dev (après revue)
# Pour staging : -backend-config="key=staging/terraform.tfstate" + -var-file=staging.tfvars
# Pour prod (compte de prod, son propre bucket d'état) : key=prod/terraform.tfstate + -var-file=prod.tfvars
```

**Ordre d'apply same-origin (DT-024)** : cette séquence s'applique **par
environnement** (`dev`, `staging`, `prod`, chacun avec sa clé de state et son
`-var-file`) ; en CI, le pipeline enchaîne les étapes 1 à 4 et l'étape 5 se
déclenche en passant `TF_ENABLE_CUSTOM_DOMAINS` à `true` dans l'environnement
GitHub (prod :
[`docs/team/mise-en-production.md`](../../docs/team/mise-en-production.md)).
Pour un env donné, le service Worker `pumas-api-<env>` doit exister (déployé
une première fois par wrangler) **avant** d'appliquer la route
`cloudflare_workers_route`. Séquence recommandée au bootstrap d'un env :

1. `apply` **socle** (domaines off) — D1/KV/R2 + projets Pages (vitrine et
   club), pour cet env.
2. injection **locale et non commitée** des ids D1/KV dans `wrangler.toml`
   (`D1_ID=… KV_SESSIONS_ID=… KV_CACHE_ID=… node apps/api/tools/inject-wrangler-ids.mjs <e>`,
   ids repris des outputs Terraform — même mécanisme qu'en CI, ne pas committer)
   + clé publique VAPID de l'env dans `[env.<e>.vars]` de `wrangler.toml`
   (cf. prérequis 5).
3. **premier `wrangler deploy --env <e> --secrets-file <fichier hors dépôt>`**
   (JSON des secrets du Worker, cf. prérequis 5 ;
   `apps/api/tools/write-worker-secrets.mjs` l'écrit depuis l'environnement)
   → crée le service `pumas-api-<env>` avec ses secrets.
4. `nx build club` / `nx build web` + `wrangler pages deploy` → fronts sur
   Pages (`pumas-club-<env>` et `pumas-web-<env>`), pour cet env.
5. `apply` avec **`enable_custom_domains=true`** (via `TF_VAR_*` ou la variable
   `TF_ENABLE_CUSTOM_DOMAINS` de l'environnement GitHub, **pas** dans
   `<env>.tfvars`) → crée les custom domains Pages (`site_hostname` et
   `club_hostname`, `/*`), leurs records DNS **et** les routes Worker
   (`${site_hostname}/api/*` et `${club_hostname}/api/*`), plus, en prod, le
   record et la règle de redirection `www`.

**Réversibilité** : `enable_custom_domains=false` puis `apply` retire les deux
routes, les deux custom domains et les records DNS (que Terraform supprime),
sans effet de bord DNS sur l'existant. Ce plan contient des `delete` : le
garde-fou de plan (`scripts/tf-plan-guard.mjs`) le refuse dans la séquence
automatique (`_deploy.yml`). Il s'applique uniquement via `deploy-infra.yml`
lancé avec `mode=apply` et `allow_destroy=true`, pour l'env concerné : tant que
ce n'est pas fait, la variable repassée à `false` fait échouer le pipeline
automatique de cet env.

### ⚠️ AVERTISSEMENT — collision avec le tunnel / le site existant (DT-024)

Ce Terraform **ne déclare aucune ressource tunnel** (`cloudflare_tunnel` /
`cloudflare_zero_trust_tunnel_cloudflared`). Il déclare **un record DNS par hôte**,
`cloudflare_dns_record.site_pages` et `cloudflare_dns_record.club_pages` (chaque
sous-domaine dédié → son projet Pages, gated — DT-024), qui **coexistent** avec
le wildcard sans le remplacer. Le state R2 démarre
**vide** (DT-019) → **création pure, aucun import
de l'existant** : le tunnel et le site existants ne sont **jamais** dans ce state,
donc **jamais écrasés ni supprimés** par l'`apply`.

Le **seul** risque résiduel est une **collision de nom DNS**. **Contrainte
dure** : `site_hostname` et `club_hostname` **DOIVENT être distincts** du FQDN
servi par le tunnel existant et du site existant. Les records
`cloudflare_dns_record.site_pages` / `.club_pages` créent l'enregistrement DNS
de chaque sous-domaine dédié ; s'ils réutilisaient un FQDN déjà servi par le tunnel/site,
la mise en ligne entrerait en conflit avec l'existant. Vérifier ce point (E-C/E-D)
**avant** d'activer les domaines.

## Backend d'état

Backend **R2 distant verrouillé** (`versions.tf`, `backend "s3"` compatible R2 —
**DT-019 ACTÉE**). L'état est stocké dans un **bucket R2 dédié**
`pumas-tfstate` (≠ `pumas-media-<env>`) **par compte Cloudflare**, **une clé par
environnement** — `dev/terraform.tfstate` et `staging/terraform.tfstate` dans
le bucket du compte de test, `prod/terraform.tfstate` dans celui du compte de
prod —, fournie au moment de
l'`init` via `-backend-config="key=<env>/terraform.tfstate"` (le bloc
`backend "s3"` de `versions.tf` est partiel : bucket/région/`use_lockfile`/
`skip_*` sont committés, la clé et l'endpoint ne le sont pas). Verrouillage
natif par `use_lockfile` (Terraform ≥ 1.10, **sans DynamoDB**). Tout-Cloudflare
(DT-002/004), résidence UE (DT-006).

### Deux jeux de secrets DISTINCTS

| Usage | Variables | Nature |
| --- | --- | --- |
| **Backend d'état** (R2 S3) | `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | **R2 Access Keys** (Access Key ID + Secret) générées côté R2 |
| **Provider Cloudflare** (ressources) | `TF_VAR_cloudflare_api_token` (+ `cloudflare_account_id`) | Token API Cloudflare |

Ne **jamais** confondre les deux, ni les committer. Les R2 Access Keys
authentifient **uniquement** l'accès au bucket d'état ; le token Cloudflare
crée/modifie les ressources.

### Endpoint R2 fourni HORS dépôt

Le bloc `backend "s3"` est **statique** (aucune interpolation de variable). Le
bucket, la clé, `region="auto"`, `use_lockfile` et les `skip_*` sont committés
(non sensibles). L'**endpoint** contient l'`ACCOUNT_ID` et n'est **pas**
committé — fourni au moment de l'`init` par (au choix) :

```bash
# Recommandé — variable d'env standard du SDK AWS :
export AWS_ENDPOINT_URL_S3="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"

# Alternative — fichier de backend-config git-ignoré :
#   backend.hcl  ->  endpoints = { s3 = "https://<ACCOUNT_ID>.r2.cloudflarestorage.com" }
#   terraform init -backend-config=backend.hcl
```

### Bootstrap du bucket d'état (E-B — chicken-and-egg)

Le bucket d'état **doit préexister** avant le premier `init` R2, et il est créé
**HORS de ce state**. **Choix délibéré** : on **ne déclare aucune ressource
`cloudflare_r2_bucket` pour `pumas-tfstate`** dans ce Terraform. Un bucket
d'état qui se gérerait lui-même serait un cycle (le state contiendrait la
ressource qui l'héberge) et un `destroy`/drift pourrait **supprimer le bucket
qui porte l'état** — inacceptable. Il est donc bootstrapé à la main, **une
seule fois par compte** (le bucket du compte de test héberge les clés `dev/` et
`staging/`, celui du compte de prod la clé `prod/`) :

```bash
# Dashboard Cloudflare > R2 > Create bucket, OU :
wrangler r2 bucket create pumas-tfstate    # résidence UE (weur/eeur — DT-006)
```

Puis générer des **R2 Access Keys** (R2 > Manage R2 API Tokens) et les exporter
comme secrets du backend :

```bash
export AWS_ACCESS_KEY_ID="<R2_ACCESS_KEY_ID>"
export AWS_SECRET_ACCESS_KEY="<R2_SECRET_ACCESS_KEY>"
```

### Migration `local` → R2 (`terraform init -migrate-state`)

> **⚠️ SAFETY-CRITICAL** : ne migrer **qu'un state SAIN**. Si un `apply` local a
> déjà créé des ressources, l'état local **décrit l'infra existante** — migrer
> **CE** state vers R2 pour que Terraform **continue de gérer** ces ressources.
> Migrer un state **vide/absent** alors que l'infra existe ferait **recréer**
> (ou entrer en conflit avec) l'existant au prochain `apply`. À l'inverse, si
> aucun `apply` local n'a eu lieu, le state R2 démarre **vide** (création pure,
> aucun import — cohérent avec DT-024 : le tunnel/site existants ne sont jamais
> dans ce state).

Procédure, une fois le bucket bootstrapé et les 3 exports en place :

```bash
export AWS_ACCESS_KEY_ID="..." AWS_SECRET_ACCESS_KEY="..."   # R2 Access Keys
export AWS_ENDPOINT_URL_S3="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"

# -backend-config="key=<env>/terraform.tfstate" cible la clé de l'env migré :
terraform init -migrate-state -backend-config="key=dev/terraform.tfstate"
# Terraform demande confirmation ("yes") avant de copier terraform.tfstate vers R2.
terraform validate
terraform plan -var-file=dev.tfvars -var 'cloudflare_account_id=...' -var 'cloudflare_api_token=...'
# ATTENDU sur un state sain : "No changes" (ou seulement le diff voulu),
# JAMAIS une recréation massive de l'existant. Sinon : STOP, on a migré le
# mauvais state — ne pas apply.
```

Après migration réussie, le `terraform.tfstate` local devient obsolète (ne plus
l'utiliser ; il reste git-ignoré). Les runs suivants (poste ou CI) opèrent sur
l'état R2 partagé.

### Réserve sur le verrouillage (lock natif S3 ↔ R2 — DT-019)

`use_lockfile` pose un objet `<key>.tflock` via les **écritures conditionnelles
S3** (`If-None-Match`). R2 supporte les écritures conditionnelles mais son API
S3 n'est **pas 100 % identique** à AWS (d'où les `skip_*`). **À valider par
l'humain à la bascule** : tester qu'un **second run concurrent est bien bloqué**
(pose du lock effective). En contexte solo, `workflow_dispatch` strict +
`concurrency` GitHub (un seul run infra à la fois — DT-025) couvrent le risque
résiduel si le lock natif s'avérait imparfait (dette assumée, réévaluable).

## Free tier (DT-002)

La configuration **n'engage aucun quota payant** : D1, KV, Pages, Workers et R2
restent sur leurs free tiers, très largement dimensionnés pour la volumétrie
cible (~10 connexions/jour, DT-005). **Aucune escalade E2 déclenchée.** Point de
vigilance non bloquant : R2 doit être **activé** (gratuit) et son free tier
plafonne stockage/opérations — sans risque au volume du club.

## Tests hors ligne — `terraform test`, sans credentials

Le plan réel lit la zone (garde de zone) : il exige le token de
l'environnement. Les tests de `tests/*.tftest.hcl` rejouent le plan et l'apply
avec un **provider Cloudflare simulé** (`mock_provider`) : aucun compte, aucune
ressource créée, état en mémoire. Ils couvrent la garde de zone (nom, compte,
`zone_id` vide), les hôtes et la cible `pages.dev` des records, et la
redirection `www`. La CI les lance dans le job requis `Terraform fmt -check` de
`ci.yml` :

```bash
terraform init -backend=false     # pas de backend : état en mémoire
terraform validate
terraform fmt -check -recursive
terraform test -var-file=staging.tfvars -filter=tests/staging.tftest.hcl
terraform test -var-file=prod.tfvars -filter=tests/prod.tftest.hcl
```

> **Note poste local** : si un outil d'inspection TLS local casse le mTLS
> boucle-locale entre Terraform et le plugin (erreur `GetProviderSchema … tls:
> failed to verify certificate` sur `127.0.0.1`), lancer le provider en mode
> `-debug` et exporter le `TF_REATTACH_PROVIDERS` affiché (communication
> plaintext). N'affecte ni la config ni la CI standard.
