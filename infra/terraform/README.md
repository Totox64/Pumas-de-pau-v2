# infra/terraform — IaC Cloudflare

> Contenu livré par **SOCLE-T04**. Déclare les **ressources d'infra Cloudflare**
> du projet en Terraform (provider `cloudflare/cloudflare` ~> 5.0).

## Rôle & frontière (DT-003)

Terraform déclare **uniquement les ressources d'infra déclaratives** :

| Ressource                        | Fichier      | Nom (env `sandbox`)                     |
| -------------------------------- | ------------ | --------------------------------------- |
| Base **D1** (`weur`, UE — DT-006)| `d1.tf`      | `pumas-db-sandbox`                      |
| **KV** sessions                  | `kv.tf`      | `pumas-kv-sessions-sandbox`             |
| **KV** cache/config              | `kv.tf`      | `pumas-kv-cache-sandbox`                |
| Bucket **R2** (`weur`, UE)       | `r2.tf`      | `pumas-media-sandbox`                   |
| Projet **Pages** (front)         | `pages.tf`   | `pumas-web-sandbox`                     |
| Custom domain **front** same-origin (E-C/E-D) | `pages.tf`   | `cloudflare_pages_domain` sur `app_hostname` (gated) |
| Route **API/Worker** `${app_hostname}/api/*` (E-C/E-D) | `worker.tf` | `cloudflare_workers_route` → `pumas-api-sandbox` (gated) |

Noms conformes au contrat [`../naming.md`](../naming.md). **Environnement
`sandbox` unique** (DT-008) — les noms sont construits depuis `var.environment`
pour qu'un futur `prod` réutilise le même schéma.

**HORS périmètre Terraform (DT-003, strict)** :

- Le **déploiement du code** du Worker (`pumas-api-sandbox`) → **wrangler/CI**.
- Les **migrations de schéma D1** (dossier `migrations/`) → **wrangler/CI**.
- L'**upload des artefacts** Pages buildés → **wrangler/CI**.

### Note sur la ressource « Worker » — same-origin (DT-021/DT-024)

Le provider Cloudflare **ne permet pas** de déclarer un Worker sans son code
(`cloudflare_workers_script` exige le contenu). Déployer le code via Terraform
violerait DT-003. Donc : le **script/service** du Worker appartient à
**wrangler** ; l'empreinte Terraform du Worker se limite à son **routage**.

Depuis **DT-024**, ce routage est une **route de chemin same-origin** et **non
plus** un domaine custom séparé (`cloudflare_workers_custom_domain`, modèle
cross-origin abandonné). Le front (Pages) porte le **sous-domaine dédié**
`app_hostname` via `cloudflare_pages_domain` ; l'API est montée sous la **même
origine** par `cloudflare_workers_route` de pattern **`${app_hostname}/api/*`**
(`worker.tf`), qui référence le service `pumas-api-sandbox` par son nom. Ainsi
`API_BASE_URL='/api'` reste relatif, le cookie de session reste `SameSite=Lax`
et il n'y a **aucun CORS** (DT-021).

**Aucun `cloudflare_record` autonome n'est déclaré** : le custom domain Pages
crée l'enregistrement DNS du sous-domaine dédié, et la route se greffe dessus.
Un record explicite serait inutile et augmenterait la surface de collision DNS
avec le tunnel/site existants (DT-024).

## Terraform crée → wrangler référence

Les `outputs` (`outputs.tf`) exposent les identifiants à reporter dans
`apps/api/wrangler.toml` (T03) : `d1_database_id`, `kv_sessions_namespace_id`,
`kv_cache_namespace_id`, `r2_bucket_name`, `pages_project_name`,
`worker_service_name`.

## Ce que l'humain doit fournir avant l'`apply` (escalade E4)

Aucun credential n'est committé. Avant tout `apply` réel :

1. **Account id Cloudflare** → `cloudflare_account_id`.
2. **Token API Cloudflare** avec permissions Pages, Workers, D1, KV, R2 et
   (si domaines) DNS/Zone. À exporter, **jamais en clair dans le dépôt** :
   ```bash
   export TF_VAR_cloudflare_api_token="..."      # bash
   $env:TF_VAR_cloudflare_api_token="..."         # PowerShell
   ```
3. **Activer R2** sur le compte (action gratuite, prérequis à la création du
   bucket).
4. **(Optionnel, quand le sous-domaine dédié est confirmé)**
   `enable_custom_domains=true` + `zone_id` + `app_hostname` (le DNS de la zone
   est déjà géré chez Cloudflare — DT-002, pas de migration DNS). **Same-origin
   (DT-021/DT-024)** : un seul `app_hostname` porte le front (`/*`) ET l'API
   (`/api/*`) — plus de `web_hostname`/`api_hostname` séparés.
   **⚠️ Contrainte dure (DT-024)** : `app_hostname` **DOIT être distinct** du FQDN
   servi par le Cloudflare Tunnel existant et du site existant (voir l'avertissement
   collision ci-dessous).

5. **Secret applicatif du Worker `SESSION_SECRET`** (hors Terraform, DT-003) : à
   poser via `wrangler secret put SESSION_SECRET` au moment du premier déploiement
   du Worker (cf. §Ordre d'apply, étape 2). Rappelé ici car c'est un prérequis de
   fait au bon fonctionnement du login en ligne, même s'il ne relève pas de l'`apply`.

Copier le gabarit : `cp terraform.tfvars.example terraform.tfvars` puis
renseigner (le `.tfvars` est git-ignoré).

## Lancer l'`apply` (par l'humain, avec credentials)

```bash
terraform init          # télécharge le provider, initialise le backend local
terraform validate      # config valide
terraform plan          # revue du plan
terraform apply         # crée les ressources (après revue)
```

**Ordre d'apply same-origin (DT-024)** : le service Worker `pumas-api-sandbox`
doit exister (déployé une première fois par wrangler) **avant** d'appliquer la
route `cloudflare_workers_route`. Séquence recommandée :

1. `apply` **socle** (domaines off) — D1/KV/R2 + projet Pages.
2. report des outputs D1/KV dans `apps/api/wrangler.toml` + `wrangler secret put SESSION_SECRET`.
3. **premier `wrangler deploy`** → crée le service `pumas-api-sandbox`.
4. `nx build web` + `wrangler pages deploy` → front sur Pages.
5. `apply` avec **`enable_custom_domains=true`** + `zone_id` + `app_hostname`
   → crée le custom domain Pages (`app_hostname`, `/*`) **et** la route Worker
   (`${app_hostname}/api/*`).

**Réversibilité** : `enable_custom_domains=false` puis `apply` retire route +
custom domain sans effet de bord DNS sur l'existant.

### ⚠️ AVERTISSEMENT — collision avec le tunnel / le site existant (DT-024)

Ce Terraform **ne déclare aucune ressource tunnel** (`cloudflare_tunnel` /
`cloudflare_zero_trust_tunnel_cloudflared`) **ni aucun `cloudflare_record`
autonome**. Le state R2 démarre **vide** (DT-019) → **création pure, aucun import
de l'existant** : le tunnel et le site existants ne sont **jamais** dans ce state,
donc **jamais écrasés ni supprimés** par l'`apply`.

Le **seul** risque résiduel est une **collision de nom DNS**. **Contrainte
dure** : `app_hostname` **DOIT être distinct** du FQDN servi par le tunnel
existant et du site existant. Le custom domain Pages crée l'enregistrement DNS
du sous-domaine dédié ; s'il réutilisait un FQDN déjà servi par le tunnel/site,
la mise en ligne entrerait en conflit avec l'existant. Vérifier ce point (E-C/E-D)
**avant** d'activer les domaines.

## Backend d'état

Backend **local** à ce stade (`versions.tf`) : `terraform.tfstate` reste sur le
poste, **non versionné** (`.gitignore` racine : `*.tfstate*`).

> **Décision structurante différée (à trancher avec l'humain avant apply
> partagé / CI)** : adopter un **backend distant avec verrouillage** (candidat
> tout-Cloudflare : backend `r2`). Non gravé ici — laissé au TechLead/humain.

## Free tier (DT-002)

La configuration **n'engage aucun quota payant** : D1, KV, Pages, Workers et R2
restent sur leurs free tiers, très largement dimensionnés pour la volumétrie
cible (~10 connexions/jour, DT-005). **Aucune escalade E2 déclenchée.** Point de
vigilance non bloquant : R2 doit être **activé** (gratuit) et son free tier
plafonne stockage/opérations — sans risque au volume du club.

## Dry-run local — reproduire `validate`/`plan` sans credentials

`init` + `validate` + `fmt` + `plan` (variables factices) passent **sans** compte
Cloudflare (le provider v5 ne contacte pas l'API au `plan` pour des créations
pures) :

```bash
terraform init
terraform validate
terraform fmt -check
terraform plan \
  -var 'cloudflare_account_id=0123456789abcdef0123456789abcdef' \
  -var 'cloudflare_api_token=abcdefghijklmnopqrstuvwxyz0123456789ABCD'
```

> **Note poste local** : si un outil d'inspection TLS local casse le mTLS
> boucle-locale entre Terraform et le plugin (erreur `GetProviderSchema … tls:
> failed to verify certificate` sur `127.0.0.1`), lancer le provider en mode
> `-debug` et exporter le `TF_REATTACH_PROVIDERS` affiché (communication
> plaintext). N'affecte ni la config ni la CI standard.
