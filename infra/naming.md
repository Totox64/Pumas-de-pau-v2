# Contrat de nommage des ressources Cloudflare

> Produit par **SOCLE-T01**. **Consommé par SOCLE-T03** (`apps/api/wrangler.toml`,
> bindings du Worker) et **SOCLE-T04** (`infra/terraform`, déclaration des
> ressources). Toute ressource Cloudflare du projet **doit** suivre ce contrat
> pour que le Worker, l'IaC et la CI restent cohérents (frontière DT-003).

## Références de décision

- **DT-002** free tier Cloudflare · **DT-003** frontière Terraform ↔ wrangler/CI
- **DT-004** D1 (relationnel) + KV (sessions/cache) + R2 (médias)
- **DT-006** données en **UE** (D1 `location hint = Europe`)
- **DT-008** **un seul environnement : `sandbox`** (prod différée)
- **DT-011** **Worker Hono unique** (`apps/api`)

## Convention générale

```
pumas-<ressource>[-<qualifieur>]-<env>
```

- **`pumas`** : préfixe projet (club Pumas de Pau), invariant.
- **`<ressource>`** : type logique (`web`, `api`, `db`, `kv`, `media`…).
- **`<qualifieur>`** _(optionnel)_ : distingue plusieurs instances d'un même type
  (ex. `sessions` vs `cache` pour KV).
- **`<env>`** : environnement de déploiement. **`sandbox`** est le seul
  environnement à ce stade (DT-008). Un futur `prod` réutilisera le même schéma.

Caractères : minuscules, chiffres et tirets (`-`) uniquement (compatible DNS /
noms de ressources Cloudflare).

## Ressources & noms retenus (env `sandbox`)

| Ressource Cloudflare        | Nom                         | Notes                                       |
| --------------------------- | --------------------------- | ------------------------------------------- |
| Pages project (front `web`) | `pumas-web-sandbox`         | SPA Angular servie en statique (DT-002/007) |
| Worker (`api`, Hono unique) | `pumas-api-sandbox`         | DT-011 ; déployé par wrangler/CI (DT-003)   |
| D1 database                 | `pumas-db-sandbox`          | `location_hint = weur` (UE, DT-006)         |
| KV namespace — sessions     | `pumas-kv-sessions-sandbox` | Sessions cookie signé + KV (DT-005)         |
| KV namespace — cache/config | `pumas-kv-cache-sandbox`    | Cache / configuration (DT-004)              |
| R2 bucket — médias          | `pumas-media-sandbox`       | Images vitrine & assets lourds (DT-004)     |
| Domaine custom              | _(fourni par le bureau)_    | Escalade **E4** (credentials/domaine)       |

## Noms de bindings dans le Worker (stables, indépendants de l'env)

Ces identifiants sont **référencés dans le code** (`c.env.*`) et déclarés dans
`wrangler.toml` (T03). Ils ne portent **pas** le suffixe d'environnement : c'est
la ressource pointée qui change selon l'env, pas le nom du binding.

| Binding (code) | Type | Ressource sandbox pointée   |
| -------------- | ---- | --------------------------- |
| `DB`           | D1   | `pumas-db-sandbox`          |
| `SESSIONS`     | KV   | `pumas-kv-sessions-sandbox` |
| `CACHE`        | KV   | `pumas-kv-cache-sandbox`    |
| `MEDIA`        | R2   | `pumas-media-sandbox`       |

## Règles de cohérence (à respecter par T03 & T04)

1. **Terraform déclare** Pages, Worker, D1, KV, R2, domaine avec les noms
   ci-dessus ; il **ne déploie pas** le code ni les migrations (DT-003).
2. **wrangler/CI** déploie le code du Worker et **joue les migrations D1**
   (dossier `migrations/`), en pointant les bindings ci-dessus (DT-003).
3. **D1 en UE obligatoire** (`location_hint = weur`) — DT-006.
4. **Free tier only** : tout besoin dépassant le free tier est **escaladé
   (E2) avant provisioning** — DT-002.
5. Un futur environnement `prod` **réutilise ce schéma** en substituant le
   suffixe `-sandbox` par `-prod` (à instruire hors sprint — DT-008).
