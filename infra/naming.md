# Contrat de nommage des ressources Cloudflare

> Consommé par `apps/api/wrangler.toml` (bindings du Worker) et
> `infra/terraform` (déclaration des ressources). Toute ressource Cloudflare du
> projet **doit** suivre ce contrat
> pour que le Worker, l'IaC et la CI restent cohérents (frontière DT-003).

## Références de décision

- **DT-002** free tier Cloudflare · **DT-003** frontière Terraform ↔ wrangler/CI
- **DT-004** D1 (relationnel) + KV (sessions/cache) + R2 (médias)
- **DT-006** données en **UE** (D1 `location hint = Europe`)
- **DT-008** environnements `dev` et `staging` ; schéma réutilisable pour les
  futurs envs (`prod` différée)
- **DT-011** **Worker Hono unique** (`apps/api`)

## Convention générale

```
pumas-<ressource>[-<qualifieur>]-<env>
```

- **`pumas`** : préfixe projet (club Pumas de Pau), invariant.
- **`<ressource>`** : type logique (`web`, `api`, `db`, `kv`, `media`…).
- **`<qualifieur>`** _(optionnel)_ : distingue plusieurs instances d'un même type
  (ex. `sessions` vs `cache` pour KV).
- **`<env>`** : environnement de déploiement. Environnements `dev` et
  `staging` ; schéma réutilisable pour les futurs envs (DT-008).

Caractères : minuscules, chiffres et tirets (`-`) uniquement (compatible DNS /
noms de ressources Cloudflare).

## Ressources & noms retenus (par environnement)

| Ressource Cloudflare        | `dev`                    | `staging`                    |
| --------------------------- | ------------------------ | ----------------------------- |
| Pages project (vitrine `web`) | `pumas-web-dev`        | `pumas-web-staging`          |
| Pages project (club)        | `pumas-club-dev`         | `pumas-club-staging`         |
| Worker (`api`, Hono unique) | `pumas-api-dev`          | `pumas-api-staging`          |
| D1 database                 | `pumas-db-dev`           | `pumas-db-staging`           |
| KV namespace — sessions     | `pumas-kv-sessions-dev`  | `pumas-kv-sessions-staging`  |
| KV namespace — cache/config | `pumas-kv-cache-dev`     | `pumas-kv-cache-staging`     |
| R2 bucket — médias          | `pumas-media-dev`        | `pumas-media-staging`        |
| Hôte vitrine (`site_hostname`) | `dev.pumasdepau.totoshomelab.com` | `staging.pumasdepau.totoshomelab.com` |
| Hôte espace club (`club_hostname`) | `dev.club.pumasdepau.totoshomelab.com` | `staging.club.pumasdepau.totoshomelab.com` |

## Noms de bindings dans le Worker (stables, indépendants de l'env)

Ces identifiants sont **référencés dans le code** (`c.env.*`) et déclarés dans
`wrangler.toml` (T03). Ils ne portent **pas** le suffixe d'environnement : c'est
la ressource pointée qui change selon l'env, pas le nom du binding.

| Binding (code) | Type | Ressource pointée                          |
| -------------- | ---- | ------------------------------------------- |
| `DB`           | D1   | selon `--env` : `pumas-db-<env>`           |
| `SESSIONS`     | KV   | selon `--env` : `pumas-kv-sessions-<env>`  |
| `CACHE`        | KV   | selon `--env` : `pumas-kv-cache-<env>`     |
| `MEDIA`        | R2   | selon `--env` : `pumas-media-<env>`        |

## Règles de cohérence (à respecter par T03 & T04)

1. **Terraform déclare** Pages, Worker, D1, KV, R2, domaine avec les noms
   ci-dessus ; il **ne déploie pas** le code ni les migrations (DT-003).
2. **wrangler/CI** déploie le code du Worker et **joue les migrations D1**
   (dossier `migrations/`), en pointant les bindings ci-dessus (DT-003).
3. **D1 en UE obligatoire** (`location_hint = weur`) — DT-006.
4. **Free tier only** : tout besoin dépassant le free tier est **escaladé
   (E2) avant provisioning** — DT-002.
5. Chaque environnement **substitue `<env>`** dans le schéma ci-dessus
   (`dev`, `staging` ; un futur `prod` réutiliserait la même convention — DT-008).
