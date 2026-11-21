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

> **Note D1 — `read_replication` (DT-006)** : `d1.tf` fixe **explicitement**
> `read_replication = { mode = "disabled" }` (pas de réplica de lecture hors UE,
> DT-006). Ce n'est pas cosmétique : le provider Cloudflare v5 enverrait
> `read_replication = null` à l'UPDATE si on l'omettait, et **l'API D1 rejette**
> ce `null` (code 7400). Ne pas retirer ce bloc en croyant simplifier.

Noms conformes au contrat [`../naming.md`](../naming.md). **Environnements
`dev` et `staging`** (DT-008) — les noms sont construits depuis `var.environment`
(fourni par `-var-file=<env>.tfvars`) pour que ce même schéma reste réutilisable
pour de futurs envs.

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
   À exporter, **jamais en clair dans le dépôt** :
   ```bash
   export TF_VAR_cloudflare_api_token="..."      # bash
   $env:TF_VAR_cloudflare_api_token="..."         # PowerShell
   ```
   La variable est déclarée **`ephemeral`** (Terraform ≥ 1.10) : le token n'est
   pas écrit dans un plan enregistré (`-out=tfplan`, archivé par la CI), alors
   qu'une variable seulement `sensitive` y figure en clair. Un
   `terraform apply tfplan` exige donc de le fournir à nouveau
   (`TF_VAR_cloudflare_api_token`, `terraform.tfvars` ou `-var`) ; la CI le
   refournit par l'`env:` du job qui enchaîne plan et apply.
3. **Activer R2** sur le compte (action gratuite, prérequis à la création du
   bucket).
4. **(Optionnel, quand le sous-domaine dédié est confirmé)**
   `enable_custom_domains=true` + `zone_id` (+ `site_hostname` et
   `club_hostname`, eux déjà dans `<env>.tfvars`). **`enable_custom_domains` et `zone_id` ne vivent PAS dans
   `<env>.tfvars`** (un `-var-file` écraserait ces knobs et casserait le bootstrap
   « domaines off » — DT-024) : les fournir via `TF_VAR_enable_custom_domains` /
   `TF_VAR_zone_id`, ou en CI via les **vars de dépôt** `TF_ENABLE_CUSTOM_DOMAINS`
   / `TF_ZONE_ID`. Activer les domaines **exige** `TF_ZONE_ID` (précondition
   `zone_id != ""`, sinon le plan échoue). Le DNS de la zone est déjà géré chez
   Cloudflare — DT-002, pas de migration DNS. **Same-origin
   (DT-021/DT-024)** : deux hôtes par env, chacun portant son front (`/*`) ET
   l'API (`/api/*`) — `site_hostname` (vitrine, ex. dev :
   `dev.pumasdepau.totoshomelab.com`) et `club_hostname` (espace club, ex. dev :
   `dev.club.pumasdepau.totoshomelab.com`). Pour une future prod, le schéma
   serait `pumasdepau.com` / `club.pumasdepau.com` sur une autre zone (à
   instruire avec PO-T3).
   **⚠️ Contrainte dure (DT-024)** : `site_hostname` et `club_hostname` **DOIVENT
   être distincts** entre eux et du FQDN servi par le Cloudflare Tunnel existant
   et du site existant (voir l'avertissement collision ci-dessous). De plus,
   `club_hostname` **DOIT** valoir `site_hostname` avec `club` inséré avant le
   label `pumasdepau` (règle `clubUrlFor` de la vitrine, DT-021) : une
   précondition de `pages.tf` fait échouer le plan sinon.

5. **Secrets applicatifs du Worker `SESSION_SECRET`, `VAPID_PRIVATE_KEY`, `META_PAGE_ACCESS_TOKEN` et les secrets HelloAsso**
   (hors Terraform, DT-003) — `SESSION_SECRET` : à poser **par env** via
   `wrangler secret put SESSION_SECRET --env <dev|staging>` au premier
   déploiement du Worker (cf. §Ordre d'apply, étape 2). Requis pour tout env
   déployé (le `[vars]` de `wrangler.toml` ne sert qu'au dev local).
   Rappelé ici car c'est un prérequis de fait au login en ligne, même s'il ne
   relève pas de l'`apply`.
   **Idem pour `VAPID_PRIVATE_KEY`** (socle Web Push) : générer **une paire par
   env** avec `node apps/api/tools/generer-cles-vapid.mjs`, poser la clé privée
   via `wrangler secret put VAPID_PRIVATE_KEY --env <dev|staging>` et reporter
   la clé publique (non secrète) dans `VAPID_PUBLIC_KEY` du bloc
   `[env.<dev|staging>.vars]` de `apps/api/wrangler.toml` (posée à la main et
   commitée : pas d'injection CI). Une rotation de la paire invalide les
   abonnements existants de l'env : les vider aussitôt avec
   `pnpm exec wrangler d1 execute pumas-db-<env> --env <env> --remote
   --config apps/api/wrangler.toml --command "DELETE FROM push_subscriptions"`,
   après injection locale non commitée des ids de l'env (§Ordre d'apply,
   étape 2) ; le `403` qui suit une rotation n'est jamais purgé
   automatiquement. Jamais la clé privée dans `[env.*.vars]`
   (une var en clair écraserait le secret à chaque déploiement).
   **Idem pour `META_PAGE_ACCESS_TOKEN`** (relais des réseaux sociaux,
   DT-049) : poser le jeton de Page Meta via
   `wrangler secret put META_PAGE_ACCESS_TOKEN --env <dev|staging>` ; sa
   génération est décrite dans
   [`docs/features/reseaux-sociaux.md`](../../docs/features/reseaux-sociaux.md).
   Sans lui, `GET /api/social/posts` répond 503 ; le reste de l'API n'en
   dépend pas.
   **Idem pour `HELLOASSO_CLIENT_ID` et `HELLOASSO_CLIENT_SECRET`** (relais
   HelloAsso de la page Inscription de la vitrine et de la page Boutique de
   l'espace club, DT-055 et DT-057) : poser les
   deux via `wrangler secret put HELLOASSO_CLIENT_ID --env <dev|staging>` et
   `wrangler secret put HELLOASSO_CLIENT_SECRET --env <dev|staging>`. Sans
   eux, `GET /api/public/registration` et `GET /api/shop` répondent
   503 ; le reste de l'API n'en dépend pas.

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
```

**Ordre d'apply same-origin (DT-024)** : cette séquence s'applique **par
environnement** (`dev` puis `staging`, chacun avec sa clé de state et son
`-var-file`). Pour un env donné, le service Worker `pumas-api-<env>` doit
exister (déployé une première fois par wrangler) **avant** d'appliquer la
route `cloudflare_workers_route`. Séquence recommandée au bootstrap d'un env :

1. `apply` **socle** (domaines off) — D1/KV/R2 + projets Pages (vitrine et
   club), pour cet env.
2. injection **locale et non commitée** des ids D1/KV dans `wrangler.toml`
   (`D1_ID=… KV_SESSIONS_ID=… KV_CACHE_ID=… node apps/api/tools/inject-wrangler-ids.mjs <e>`,
   ids repris des outputs Terraform — même mécanisme qu'en CI, ne pas committer)
   + `wrangler secret put SESSION_SECRET --env <e>`
   + paire VAPID de l'env (`node apps/api/tools/generer-cles-vapid.mjs`) :
   `wrangler secret put VAPID_PRIVATE_KEY --env <e>`, clé publique dans
   `[env.<e>.vars]` de `wrangler.toml` (cf. prérequis 5)
   + `wrangler secret put META_PAGE_ACCESS_TOKEN --env <e>` et les deux secrets
   `HELLOASSO_CLIENT_ID` / `HELLOASSO_CLIENT_SECRET` (cf. prérequis 5).
3. **premier `wrangler deploy --env <e>`** → crée le service `pumas-api-<env>`.
4. `nx build club` / `nx build web` + `wrangler pages deploy` → fronts sur
   Pages (`pumas-club-<env>` et `pumas-web-<env>`), pour cet env.
5. `apply` avec **`enable_custom_domains=true`** + `zone_id` (via `TF_VAR_*` ou
   vars de dépôt `TF_ENABLE_CUSTOM_DOMAINS`/`TF_ZONE_ID`, **pas** dans `<env>.tfvars`)
   → crée les custom domains Pages (`site_hostname` et `club_hostname`, `/*`),
   leurs records DNS **et** les routes Worker (`${site_hostname}/api/*` et
   `${club_hostname}/api/*`), pour cet env.

**Réversibilité** : `enable_custom_domains=false` puis `apply` retire les deux
routes, les deux custom domains et les deux records DNS (que Terraform supprime),
sans effet de bord DNS sur l'existant. Ce plan contient des `delete` : le
garde-fou de plan (`scripts/tf-plan-guard.mjs`) le refuse dans `cd.yml` et
`deploy-pr.yml`. Il s'applique uniquement via `deploy-infra.yml` lancé avec
`mode=apply` et `allow_destroy=true`, un env à la fois. `TF_ENABLE_CUSTOM_DOMAINS` étant une
variable de dépôt **globale**, la repasser à `false` fait échouer les deux pipelines
automatiques tant que `deploy-infra.yml` (`allow_destroy`) n'a pas été appliqué
à chaque env.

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
`pumas-tfstate` (≠ `pumas-media-<env>`), **une clé par environnement** —
`dev/terraform.tfstate`, `staging/terraform.tfstate` —, fournie au moment de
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
seule fois** (le même bucket héberge les clés `dev/` et `staging/`) :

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

## Dry-run local — reproduire `validate`/`plan` sans credentials

`validate` + `fmt` + `plan` (variables factices) passent **sans** compte
Cloudflare (le provider v5 ne contacte pas l'API au `plan` pour des créations
pures). Depuis la bascule R2, le backend requiert des credentials au `init` :
pour une revue de config **sans** accès R2, utiliser **`-backend=false`** (le
backend n'est alors pas initialisé, mais `validate`/`fmt`/`plan` restent
possibles) :

```bash
terraform init -backend=false     # config sans initialiser le backend R2
terraform validate
terraform fmt -check
terraform plan \
  -var 'cloudflare_account_id=0123456789abcdef0123456789abcdef' \
  -var 'cloudflare_api_token=abcdefghijklmnopqrstuvwxyz0123456789ABCD'
```

> Pour un dry-run **avec** backend R2 réel, exporter les 3 variables du
> §Backend d'état (R2 Access Keys + `AWS_ENDPOINT_URL_S3`) avant `terraform init`.

> **Note poste local** : si un outil d'inspection TLS local casse le mTLS
> boucle-locale entre Terraform et le plugin (erreur `GetProviderSchema … tls:
> failed to verify certificate` sur `127.0.0.1`), lancer le provider en mode
> `-debug` et exporter le `TF_REATTACH_PROVIDERS` affiché (communication
> plaintext). N'affecte ni la config ni la CI standard.
