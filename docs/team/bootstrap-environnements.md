# Mise en place des environnements dev & staging — actions manuelles

> Ce que **toi (humain)** dois faire à la main. Le code/CI gère le reste.
> Ordre à respecter. Chaque bloc est indépendant par environnement (`dev`, puis `staging`).

## 0. Une seule fois — état Terraform
1. Créer le bucket R2 d'état **`pumas-tfstate`** (résidence UE — weur/eeur) :
   `wrangler r2 bucket create pumas-tfstate`
2. Ne PAS migrer d'état Terraform existant : dev/staging repartent à neuf.
   L'environnement précédent est décommissionné à la fin (étape 6).

## 1. Une seule fois — secrets & variables GitHub (Settings → Secrets and variables → Actions)
Secrets :
- `CLOUDFLARE_API_TOKEN` (scopes dans `infra/terraform/README.md`)
- `CLOUDFLARE_ACCOUNT_ID`
- `AWS_ACCESS_KEY_ID` (= R2 Access Key ID, pour l'état Terraform)
- `AWS_SECRET_ACCESS_KEY` (= R2 Secret Access Key)
Variables :
- `TF_ZONE_ID` (zone Cloudflare de `totoshomelab.com`)
- `TF_ENABLE_CUSTOM_DOMAINS` = `true`

## 2. Par environnement — premier provisioning (dev, puis staging)
> À faire pour `dev`, puis refaire à l'identique pour `staging`.
1. Onglet **Actions → "Deploy Infra (manuel — bootstrap/one-off)" → Run workflow** :
   - `env` = `dev`
   - `mode` = `plan-only` → relis le plan affiché.
2. Relance **Run workflow** avec `env=dev`, `mode=apply` → crée D1/KV/R2/Pages
   (le domaine sera rattaché à l'étape 4).
3. Récupère les identifiants créés (console Cloudflare ou sortie du run) :
   `database_id` D1, `id` des 2 KV (sessions, cache).
4. Reporte-les dans `apps/api/wrangler.toml`, blocs `[env.dev]`
   (remplace les `REMPLIR_APRES_APPLY_DEV`). Commit + push sur une branche + merge.

## 3. Par environnement — secret de session
Pose le secret de signature des cookies pour chaque env :
```
cd apps/api
pnpm exec wrangler secret put SESSION_SECRET --env dev
pnpm exec wrangler secret put SESSION_SECRET --env staging
```
(valeur longue et aléatoire, différente par env — ne jamais la committer.)

## 4. Par environnement — premier déploiement du code + domaine
1. **staging** : merge sur `main` → le workflow **CD** déploie automatiquement
   (infra + migrations + Worker + front) sur `staging.pumasdepau.totoshomelab.com`.
2. **dev** : onglet **Actions → "Deploy PR to dev" → Run workflow**, saisis le
   **numéro de PR** à tester → déploie sur `dev.pumasdepau.totoshomelab.com`.
3. Le domaine custom (`enable_custom_domains=true`) est appliqué au 1er apply qui
   suit l'existence du service Worker. Si la route/domaine n'est pas encore là,
   relance un apply (`Deploy Infra`, `mode=apply`) pour l'env concerné.

## 5. Vérifier le DNS
Pour `dev.` et `staging.`, confirme qu'un enregistrement CNAME **proxied**
(orange cloud) pointe vers `<projet-pages>.pages.dev` (il prime sur le wildcard
`*.totoshomelab.com` du tunnel). Créé par Terraform ; à vérifier une fois.

## 6. Nettoyage — décommissionner l'ancien `sandbox`
Une fois dev & staging OK, supprime les ressources `-sandbox` devenues inutiles
(D1/KV/R2/Pages/Worker `pumas-*-sandbox` + bucket `pumas-tfstate-sandbox`) depuis
la console Cloudflare, pour arrêter toute facturation/quota résiduel.

## Au quotidien (rien à faire d'infra)
- **Merge sur `main`** → staging à jour automatiquement.
- **Tester une PR** → Actions → "Deploy PR to dev" → numéro de PR.
